# ADR-03 · AI 开发全流程编排 / 状态机 / 版本链落库 + 文本 diff

- 状态：**已采纳（架构 v1.1；老板 2026-12-20 定位澄清：业务应用不是平台的重点，出差申请单只是验收示例）**
- 主笔：曹操；相关：后羿（dev 模块 / api / worker）、小乔（线框 / 交互）、盾山（护栏与审计验收）、PM
- 落点：`docs/architecture/adr/ADR-03-version-chain-db-storage.md`；契约：C3 `docs/architecture/contracts/module-spec.md` / `design-plan.md`、C8 `docs/architecture/contracts/data-model.md`；架构 §8.1 / §6.6 / §4.1

## 1. 背景与约束

- PRD 要求 F17–F24 全流程可追溯：规约（ModuleSpec）→ 方案（DesignPlan）→ 代码（CodeVersion）→ 测试（TestRun / TestReport）→ 部署（Deployment）逐版本 hash 可追溯、不可原地修改、可导出；默认「DB 表 + 文本 diff 存进 CodeVersion，不依赖外部 Git 服务」。
- 平台单机 Compose（P1），无外部 Git / 对象存储依赖；安全要求：护栏不经 UI 也必须强制（越权 = 0、错误执行 = 0、生成代码越界 = 0）。
- 约束：产物规模小（≤200 文件、≤5MB、单文件 ≤512KB，需校验）；与事务 / 审计 / RLS 同库；模型调用 / 沙箱 / 容器操作不在数据库事务内。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **服务端状态机是唯一写入会话状态的地方** | `DevFlowStateMachine`（纯函数转移表 + `assertCan*` 守卫）驱动 `dev_sessions.state`（`DRAFT → SPEC_CONFIRMED → PLAN_GENERATED → PLAN_CONFIRMED → CODE_GENERATED → CODE_REVIEWED → TESTED → TEST_CONFIRMED → DEPLOYED → PUBLISHED → PORTAL_MATCHABLE`，可 `CANCELLED`）；不在转移表内 → 409 `invalid_transition` + 审计；瞬时执行状态（方案生成 / 测试 / 部署）落 `design_plans` / `test_runs` / `app_deployments` 各自状态，不新增会话状态 |
| D-2 | **版本链落库（DB 表 + 文件表）** | 版本链 `ModuleSpec → DesignPlan → CodeVersion → TestRun → TestReport → Deployment`；每个产物独立版本号 `UNIQUE(session_id, version)`，绑定上游版本号与 `content_hash`；会话 `current_*` 指针只前移或指向新版本；**不引入外部 Git / 对象存储**（`ArtifactStore` 接口预留 `readVersion / writeVersion` 退出路径） |
| D-3 | **代码制品 = `code_version_files` 表** | 每版本文件行 `path / content / sha256` + `parent_code_version_id` + `source ∈ generated \| edited \| regenerated` + 统一 diff 文本；沙箱与部署直接从 DB 物化；手改（F21）只支持整文件保存 + 统一 diff（无自动合并） |
| D-4 | **`content_hash` 规则（C3 §4 / §5）** | JSON 产物：`sha256_hex(UTF-8(canonicalJson(obj)))`（键名 UTF-8 字典序、无多余空白、数组保序）；代码产物：`file_hash = sha256_hex(file bytes)`，`code_hash = sha256_hex(join("\n", sorted("<path>\0<file_hash>")))`；`diff_hash = sha256_hex(diff_text)`（去 `\r`，首版与空文件比较）；`templateVersion = <semver>+sha256.<code_hash 前 12 hex>`（对 `templates/app-base/**` + `packages/app-sdk/**`）；`test_reports.content_hash = sha256_hex(report.json 原始字节)` |
| D-5 | **任何修改 = 新版本行，冻结不可变** | 已冻结产物（`confirmed` / `review_approved` / `review_rejected`）及文件行禁止 UPDATE / DELETE（服务层唯一写入口 + 可选 DB trigger 双保险）；修改 → 新版本 + 重新确认（`superseded` 保留）；原地改 → 409 `artifact_immutable`；回退 = 基于旧版本复制生成新版本，不修改历史 |
| D-6 | **hash 绑定** | 任何确认 / review / 报告 / 部署存 `artifact_id + version + content_hash`；门控前服务端从 DB 重算 / 重读 hash 比对，不一致 → 409 `hash_mismatch` 或 `stale_report` + 审计；代码改版后旧报告 / 旧确认失效；测试失败可重跑同 CodeVersion（新 TestRun），改代码必须新 CodeVersion 并重新 G3 |
| D-7 | **门控与护栏服务端强制** | `DevGuardService` 在 F20 / F21 / F22 / G4 / 部署入口从 DB 重载状态、版本、`content_hash`、权限校验；违例 409 / 403 + 审计 `dev.guard.violation`（详见 ADR-09）；五道确认门 G1–G5 + `dev_confirmations` / `code_reviews` 唯一约束 |
| D-8 | **异步步骤 = 业务表事实源 + pg-boss + outbox** | 方案生成（`dev.plan.generate`）、测试（`dev.test.run`）、部署（`app.deploy`）由 pg-boss 调度；业务表（`design_plans` / `test_runs` / `app_deployments`）状态为事实源；`outbox-dispatcher` 每 5s 扫描未入队 / 超时记录重投；队列 `retryLimit = 0`、`singletonKey` = 业务主键、任务先条件更新 `pending/queued → running` 再执行，保证幂等 |
| D-9 | **LLM 边界** | 仅三处：F17 规约抽取（60s）、F18 方案说明文本（60s，可选）、F4 门户候选内选（2s）；**F20 代码生成零 LLM**；LLM 输出经 Zod 严格校验；无模型有降级路径（手填规约 / 模板最小方案 / 词法 + 菜单） |
| D-10 | **审计与埋点** | 每次状态迁移、门控、护栏违例、异步步成败写审计（`dev.spec.confirmed`、`dev.plan.generated`、`dev.code.generated`、`dev.code.review.approved`、`dev.test.finished`、`dev.guard.violation` 等，C8 §5） |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 成本 | 风险 | 结论 |
|---|---|---|---|---|
| A. 外置 Git（Gitea 等）做版本与 diff | 中 | 高：新增服务 + 凭据 + 备份 + 与 DB 版本号对齐 | 单机多一个单点；RLS / 审计割裂 | 不采纳（P2 可经 `ArtifactStore` 引入） |
| **B. DB 表 + `code_version_files` + 统一 diff 文本（采纳）** | 高：逐版本 hash、不可变、可导出、与事务 / 审计 / RLS 同库 | 低：无外部依赖；物化即复现 | 无分支 / 合并 / 三方 diff；大二进制不适合（validator 禁二进制） | **采纳** |
| C. 对象存储存制品 + DB 元数据 | 中 | 中：新增对象存储 / 本地目录约定 | 无 Git 能力且增加运维面 | 退出路径预留（`ArtifactStore`），P1 不实现 |

## 4. 代价与风险

**代价**：无 Git 分支 / 合并 / 三方 diff 能力（P1 不需要）；手改只支持整文件保存 + 统一 diff，无自动合并；`content_hash` 规则与实现强耦合（需测试向量）。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 产物被原地篡改 | 冻结不可变（服务层唯一写入口 + 可选 trigger）+ 门控前从 DB 重算 hash 比对 → 409 `hash_mismatch` / `stale_report` |
| 状态机漏路径（退回 / 重做） | 转移表穷举（§8.1 表）+ 不在表内一律 409 `invalid_transition` + 审计；W3 / W4 门禁绕过 UI 直调 API 验证 |
| 旧报告用于新代码 | 部署时 `report.code_version_id ==` 部署 CodeVersion 且 hash 匹配；代码改版后旧报告失效 |
| 异步任务丢失 / 重复 | 业务表事实源 + outbox 5s 扫描 + `singletonKey` + 条件更新 + `retryLimit = 0` |
| 版本体量增长（P2 预览 / 多轮迭代） | 退出路径：`ArtifactStore` 换对象存储 / 轻量 Git，版本链元数据仍在 DB |

## 5. 落地与验收

- **契约**：C3（§1 ModuleSpec、§2 DesignPlan、§4 `content_hash` 与测试向量、§5 哈希绑定与冻结语义）、C8（`dev_sessions` / `module_specs` / `design_plans` / `code_versions` / `code_version_files` / `test_runs` / `test_reports` / `dev_confirmations` / `code_reviews`）。
- **实现 / issue**：W1-03（C3）、W1-08（C7）、W1-09（C8）、W1-14（pg-boss / outbox）、W1-20（generator-core）；W2 dev 模块与 worker。
- **验收**：
  - 转移表内合法转移成功、表外转移 409 `invalid_transition` 且留审计；
  - `content_hash` 3 组测试向量通过；冻结产物 UPDATE 被拒（409 `artifact_immutable`）；
  - 异步任务重投 / 重复投递只执行一次；`runner_crash` / 超时由对账收口；
  - 护栏 ③ 条绕过 UI 直调 API → 409 / 403 + 审计 `dev.guard.violation`（W4 门禁 ②）。

## 6. 复审条件

- P2 引入预览环境 / 多轮迭代导致版本体量显著增长 → 将制品存储换为对象存储 / 轻量 Git（`ArtifactStore`），版本链元数据仍在 DB；
- 需要分支 / 合并 / 多方协作编辑 → 另出 ADR（引入外部 Git 或 CRDT）；
- 需要任意历史版本回滚 UI / 破坏性迁移（expand-contract）→ 复审本 ADR 与 ADR-02。
