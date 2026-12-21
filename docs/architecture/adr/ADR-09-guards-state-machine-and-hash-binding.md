# ADR-09 · 服务端护栏（G1–G4）与不可变产物 / hash 绑定

- 状态：**已采纳（架构 v1.1；6 项跨草稿口径 2026-12-20 已定；定位澄清 2026-12-20：业务应用不是平台的重点）**
- 主笔：曹操；相关：后羿（dev 模块 / DevGuardService）、盾山（护栏绕过验收 / 审计）、小乔（确认门交互）、PM
- 落点：`docs/architecture/adr/ADR-09-guards-state-machine-and-hash-binding.md`；契约：C3 `docs/architecture/contracts/module-spec.md`（§4 / §5）、C8 `docs/architecture/contracts/data-model.md`（`dev_confirmations` / `code_reviews` / `dev_sessions`）、C7 `docs/architecture/contracts/errors.md`；架构 §8.1 / §6.6 / §10.2

## 1. 背景与约束

- PRD 三条确认护栏（不可妥协，三条护栏 0 违反）：① 未确认方案不得生成代码；② review 驳回不得进入测试 / 通过；③ 未通过测试报告人工确认不得部署。且任何确认 / review / 报告 / 部署必须绑定产物版本与 `content_hash`，旧报告不得用于新代码。
- 护栏不能只靠 UI 禁用态：绕过 UI 直调 API 也必须 409 / 403 并留审计；并发（重复确认、改派与确认竞争、审批与撤回并发）不能产生不一致；异步任务（方案生成 / 测试 / 部署）可能丢消息或重复投递。
- 约束：服务端从 DB 重新加载校验（不信客户端传参）；违例写审计 `dev.guard.violation`；LLM / 沙箱 / 容器操作不在数据库事务内；业务表是事实源。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **`DevFlowStateMachine` 是唯一写会话状态的地方** | 纯函数转移表 + `assertCan*` 守卫（`dev_sessions.state`，见 ADR-03）；不在转移表内 → 409 `invalid_transition` + 审计；五道确认门 G1–G5 的转移必须经守卫 |
| D-2 | **`DevGuardService` 在门控入口从 DB 重载校验** | 所有门控动作（F20 / F21 / F22 / G4 / 部署）先由 `DevGuardService` 从 DB 重载状态、版本、`content_hash`、权限，再执行；违例 409 / 403 + 审计 `dev.guard.violation` |
| D-3 | **护栏① 未确认方案不得生成代码** | F20 入口：`plan.status == confirmed` 且 `plan.content_hash ==` 确认记录 hash 且为当前 plan；违例 409 `guard_plan_not_confirmed` |
| D-4 | **护栏② review 驳回不得进入测试 / 通过** | F22 入口：当前 CodeVersion 有 approved review 且 `code_hash` / `diff_hash` 匹配；被驳回版本终态不可再审、不可改判通过；违例 409 `guard_code_not_reviewed`；有效 approved 唯一（`code_reviews` 部分唯一 `(code_version_id) WHERE decision='approved' AND superseded_at IS NULL`） |
| D-5 | **护栏③ 未通过人工确认不得部署** | 部署入口：`session.state ∈ {TEST_CONFIRMED, DEPLOYED, PUBLISHED, PORTAL_MATCHABLE}` + 当前 report 的 G4 确认记录 `code_version_id` 匹配 + TestRun `passed`；违例 409 `guard_test_not_confirmed`（API 直调；UI 禁用态） |
| D-6 | **不可变产物 + hash 绑定** | 任何确认 / review / 报告 / 部署存 `artifact_id + version + content_hash`；冻结产物（`confirmed` / `review_approved` / `review_rejected`）及其文件行禁止 UPDATE / DELETE（服务层唯一写入口 + 可选 DB trigger）；原地改 → 409 `artifact_immutable`；旧报告用于新代码 → 409 `stale_report`；hash 不一致 → 409 `hash_mismatch`；`dev_confirmations` 唯一 `(session_id, gate, artifact_id)`；`test_reports.content_hash = sha256(report.json 原始字节)`；生成物越界 → 422 `artifact_out_of_scope`（`artifact-validator`，ADR-04） |
| D-7 | **确认人与改派留痕** | 每个 gate 校验对应权限点（G1 `dev.spec.confirm`、G2 `dev.plan.confirm`、G3 `dev.code.review`、G4 `dev.test.confirm`、G5 `app.deploy`）；记录 `actor_role` / `acting_role`（兼岗留痕）；管理员改派待确认任务 `POST /api/v1/todos/:id/reassign`（`platform.todo.reassign`；`toUser` 须有对应权限）→ 更新 `dev_confirmations.confirmed_by` / `reassigned_from` + 审计 `todo.reassigned` / `dev.confirmation.reassigned` |
| D-8 | **业务表事实源 + pg-boss + outbox** | 方案生成 / 测试 / 部署由 pg-boss 调度（`retryLimit = 0`、`singletonKey` = 业务主键、过期 5 / 15 / 20 分钟）；业务表状态为事实源；`outbox-dispatcher` 每 5s 扫描未入队 / 超时未运行记录重投；任务进入先条件更新 `pending/queued → running` 保证幂等；`withSystemContext` 仅 `jobs/**` / `test/**` 白名单可用（ESLint 拦截业务 handler） |
| D-9 | **审计强制** | 每次门控通过 / 违例 / 状态迁移 / 驳回 / 改派写审计（`dev.guard.violation`、`dev.spec.confirmed`、`dev.plan.confirmed`、`dev.code.review.approved` / `rejected`、`dev.test.confirmed`、`dev.deploy.unlocked`、`dev.confirmation.reassigned` 等，C8 §5）；失败尝试也审计 |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 风险 | 结论 |
|---|---|---|---|
| ① 仅前端禁用态 / 按钮控制 | 低：绕过 UI 直调即失效 | 低 | 不采纳（违背「三条护栏 0 违反」） |
| ② 业务 handler 内散落 if 校验 | 中 | 重复 / 易漏；无统一审计 | 不采纳（统一 `DevGuardService`） |
| **③ 服务端状态机 + `DevGuardService` 从 DB 重载 + hash 绑定 + 审计（采纳）** | 高：护栏不依赖 UI；异步可靠可对账 | 每个门控多一次 DB 校验（可忽略）；状态机需覆盖退回 / 重做路径 | **采纳** |
| ④ DB 触发器 / 存储过程强制状态迁移 | 高（更强） | 高：逻辑难测 / 难演进 / 迁移复杂；与 Prisma 模型冲突 | 不采纳（可选 trigger 仅作冻结行防改的第二保险） |

## 4. 代价与风险

**代价**：每个门控多一次 DB 校验（可忽略）；状态机需覆盖退回 / 重做路径（§8.1 转移表）；`outbox-dispatcher` 常驻扫描；实现 / 测试面增加（护栏绕过用例进门禁）。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 绕过 UI 直调 API 通过门控 | 所有门控入口 `DevGuardService` 从 DB 重载校验 + 409 / 403 + 审计；W4 门禁 ② 绕过用例直调验证 |
| 旧报告 / 旧确认用于新 CodeVersion | 部署与门控校验 `content_hash` / `code_version_id`；代码改版后旧确认失效；`stale_report` / `hash_mismatch` |
| 并发确认 / 改派 / 驳回竞争 | 部分唯一索引（有效 approved 唯一、`dev_confirmations` 唯一 `(session_id, gate, artifact_id)`）+ 条件更新 / 乐观锁 + 事务 |
| 异步任务丢失 / 重复 | 业务表事实源 + outbox 5s 扫描重投 + `singletonKey` + `retryLimit = 0` + 条件更新进入 `running`；对账收口 `runner_crash` |
| 兼岗 / 改派越权或冒名 | 每 gate 校验权限点 + `acting_role` 留痕 + 改派校验 `toUser` 权限 + 审计 |
| 冻结产物被原地改 | 服务层唯一写入口 + 可选 DB trigger + 409 `artifact_immutable` |

## 5. 落地与验收

- **契约**：C3 §4 / §5（`content_hash` 与绑定 / 冻结语义）、C8（`dev_confirmations`、`code_reviews`、`code_versions`、`test_reports`、`app_deployments` 唯一约束与事件名）、C7（`guard_*` / `artifact_immutable` / `stale_report` / `hash_mismatch` / `invalid_transition` / `conflict`）。
- **实现 / issue**：W1-03（C3）、W1-08（C7）、W1-09（C8）、W1-14（pg-boss / outbox）、W1-20（generator-core / validator）；W2 dev 模块（`DevFlowStateMachine` / `DevGuardService` / outbox-dispatcher）。
- **验收**：
  - 三条护栏绕过 UI 直调 API → 409 / 403 且审计 `dev.guard.violation`（W4 门禁 ②）；
  - `guard_test_not_confirmed` 统一 409（Q8）；hash 不一致 → 409 `hash_mismatch` / `stale_report`；
  - 冻结产物 UPDATE 被拒 409 `artifact_immutable`；合法转移成功、非法转移 409 `invalid_transition`；
  - 重复投递只执行一次；`runner_crash` / 超时由对账收口；改派留痕通过。

## 6. 复审条件

- 若 W4 门禁发现护栏绕过用例存在漏网 → 立即复盘并补齐守卫（必要时引入 DB trigger / 约束加固）；
- P2 引入预览环境 / 多轮迭代（F38）→ 护栏与确认门覆盖范围另出 ADR 扩展；
- 确认门权限 / 改派规则变化（P2 收紧兼岗）→ 同步 C3 权限矩阵与本节。
