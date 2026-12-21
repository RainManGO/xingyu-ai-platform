# W1-10 契约评审记录（模板 + 大乔签字意见）

> 状态：**W2 草案（v0.2，2026-12-21；v0.2 更新：PM 裁定 L-02 采纳方案 B）**。本文两用：① W1-10 契约评审的**记录模板**（§0–§2、§6）；② 大乔对 `C1–C8`、`W1-04`、`ADR-10/11/12` 落库版的**逐项签字意见**（§3–§5）。
> 依据：落库版契约与 ADR（md5 前 8 位锁定于 §1，评审以该版本为准）、`docs/prd.md` v1.3、`docs/architecture.md` v1.0-draft.5、`docs/acceptance-trip-request.md` v0.3、`docs/demo-data.md` v0.3。本文只记录评审意见，**不改动契约正文**；修改由各 owner 落库。

## 0. 评审信息（模板）

| 项 | 填写 |
|---|---|
| 评审主题 | W1-10 契约评审（W1 冻结对象：C1–C8、W1-04、ADR-10/11/12） |
| 评审形式 | 提前书面评审（2026-12-22 起，不等周五）；如需会议：`<日期 / 时长>` |
| 主持 / 召集 | PM |
| 参与评审 | 曹操（架构 / 契约主笔）、后羿（后端）、鲁班（前端）、小乔（设计）、盾山（QA）、大乔（产品）、PM |
| 评审基线 | `docs/prd.md` v1.3（md5 `6f4bb47e…`）、`docs/architecture.md` v1.0-draft.5（md5 `f7ae470d…`） |
| 评审对象快照 | 见 §1（md5 前 8 位） |
| 结论记录人 | PM / 曹操 |
| 归档位置 | `docs/w1-10-review-record.md`（本文件）；会议纪要（如有）附 §7 |

## 1. 评审对象与版本快照

| 编号 | 对象 | 文件 | md5（前 8） | owner | 主评审 |
|---|---|---|---|---|---|
| C1 | 应用清单与能力清单 | `docs/architecture/contracts/app-manifest.md` | `b60ab188` | 曹操 + 后羿 | 大乔、小乔 |
| C2 | 网关上下文 / app-sdk / 内部 tool | `docs/architecture/contracts/gateway-app-sdk.md` | `227b3a04` | 曹操 + 后羿 | 盾山 |
| C3 | ModuleSpec | `docs/architecture/contracts/module-spec.md` | `a0665ab6` | 曹操 | **大乔**、小乔、后羿 |
| C3 | DesignPlan | `docs/architecture/contracts/design-plan.md` | `2084bf2a` | 曹操 | **大乔**、小乔、后羿 |
| C3 | 权限码与角色种子 | `docs/architecture/contracts/permissions-roles.md` | `67a66349` | 曹操 | **大乔**、小乔、后羿 |
| C4 | 迁移与 RLS | `docs/architecture/contracts/migrations-rls.md` | `feb0af19` | 曹操 + 后羿 | 盾山 |
| C5 | 队列 / 报告 / 镜像 / templateVersion | `docs/architecture/contracts/jobs-and-images.md` | `a30f5c3f` | 曹操 + 后羿 | 盾山 |
| C6 | 网关路由 | `docs/architecture/contracts/gateway.md` | `55fd78be` | 曹操 + 后羿 | 鲁班、盾山 |
| C7 | 错误格式 / 分页 / 幂等 | `docs/architecture/contracts/errors.md` | `a33b673d` | 后羿 + 曹操 | 大乔、鲁班、盾山 |
| C8 | 数据模型与枚举 | `docs/architecture/contracts/data-model.md` | `cab22ac9` | 曹操 + 后羿 | 盾山、大乔 |
| W1-04 | 线框 DSL | `docs/architecture/contracts/wireframe-dsl.md` | `65664af9` | 小乔 + 鲁班 + 曹操 | 大乔、鲁班 |
| ADR-10 | 每应用派生 HMAC 网关密钥 | `docs/architecture/adr/ADR-10-per-app-hmac-key.md` | `d4235978` | 曹操 | 后羿、盾山、PM |
| ADR-11 | 前端拆分为 web-dev + web-portal | `docs/architecture/adr/ADR-11-frontend-split.md` | `87af4bfe` | 曹操 | 鲁班、小乔、大乔、PM |
| ADR-12 | Electron 桌面端 | `docs/architecture/adr/ADR-12-desktop-electron.md` | `d54a36f9` | 曹操 | 张良、鲁班、小乔、盾山、后羿、大乔、PM |

> 若评审期间文件 md5 变化，以新 md5 重新登记一行并在 §6 变更记录注明。
>
> **修订后 md5（2026-12-21 曹操按 R-01..R-09 改完落库后登记；大乔已逐项核对 diff 与条款一致）**：app-manifest `97930e3d`、data-model `34567470`、design-plan `b5865962`、gateway-app-sdk `da4b81a4`、gateway `3bfb9cd5`、jobs-and-images `7df83757`、migrations-rls `230055d5`、wireframe-dsl `0f0d77f1`、ADR-11 `085aaf45`；C3 module-spec `a0665ab6`、C3 permissions-roles `67a66349`、C7 errors `a33b673d`、ADR-10 `d4235978`、ADR-12 `d54a36f9` 不变。

## 2. 评审结论汇总（签字矩阵，模板）

结论三选一：**通过** / **修改后通过**（附具体修改条款，改完即视为通过，无需二次会）/ **遗留**（附 owner + 截止日期，不阻断冻结但须登记跟踪）。

| 对象 | 曹操 | 后羿 | 鲁班 | 小乔 | 盾山 | 大乔 | PM | 汇总结论 | 未关闭项 |
|---|---|---|---|---|---|---|---|---|---|
| C1 | | | — | | | 修改后通过 → 已核改通过 | | | —（R-01 已关闭） |
| C2 | | | — | — | | 修改后通过 → 已核改通过 | | | —（R-02 已关闭） |
| C3 · module-spec | | | — | | — | **通过** | | | — |
| C3 · design-plan | | | — | | — | 修改后通过 → 已核改通过 | | | —（R-03 已关闭） |
| C3 · permissions-roles | | | — | | — | **通过** | | | — |
| C4 | | | — | — | | 修改后通过 → 已核改通过（L-02 已裁定 → 方案 B） | | | —（R-04 含 L-02 已关闭） |
| C5 | | | — | — | | 修改后通过 → 已核改通过 | | | L-03 |
| C6 | | | | — | | 修改后通过 → 已核改通过 | | | —（R-06 已关闭） |
| C7 | | | | — | | **通过** | | | — |
| C8 | | | — | — | | 修改后通过 → 已核改通过 | | | —（R-07 已关闭） |
| W1-04 | | — | | | — | 修改后通过 → 已核改通过 | | | —（R-08 已关闭） |
| ADR-10 | | | — | — | | **通过（建议采纳）** | | | — |
| ADR-11 | | — | | | — | 修改后通过 → 已核改通过 | | | —（R-09 已关闭） |
| ADR-12 | | | | | | **通过** | | | — |

> 填写说明：未参与的评审人填「—」；「汇总结论」由 PM / 曹操在全部意见回收后填写（通过 / 修改后通过 / 遗留 / 不通过）；每个「修改后通过」与「遗留」必须能对应到 §3 的编号（R-xx / L-xx）。
>
> **PM 2026-12-21 裁定与状态**：L-02 已裁定采纳**方案 B**（见 §4 / §5 #1）。R-01..R-09 的「修改后通过」项均为已裁定条款，**owner 曹操按 §3 条款改完契约即视为通过**，无需二次评审。**2026-12-21 核对：曹操已按 R-01..R-09 全部改完落库（md5 见 §1 修订后行），大乔逐项核对 diff 一致 → R-01..R-09 视为通过；C1/C2/C3 design-plan/C4/C5/C6/C8/W1-04/ADR-11 未关闭项清零。**

## 3. 大乔签字意见（逐项）

> 状态说明（PM 2026-12-21 裁定）：以下 R-01..R-09 均为「修改后通过」，**owner 曹操按条款改完契约即视为通过**，无需二次评审；L-02 已裁定（方案 B）并并入 R-04(b)。**2026-12-21 核对：曹操已全部改完落库，大乔逐项核对 diff 与条款一致 → 以下 R-01..R-09 已核改通过。**

| # | 对象 | 结论 | 意见摘要 | 具体修改条款 / 遗留 |
|---|---|---|---|---|
| R-01 | C1 `app-manifest.md` | 修改后通过 → **已核改通过（2026-12-21）** | 能力清单、别名规范化与冲突规则、`permissionCode`/`toolPath` 绑定与 PRD v1.3 E1–E2、E12 一致；2 处文字需统一 | (a) §1 `permissions` 字段「部署时按此注册到 permissions 表」与 §1 校验顺序③「⊆ 平台已注册权限码」统一：**P1 权限码由种子预置（24 码），部署只校验 ⊆ 已注册权限码**，不新增权限码；P2 支持应用新增权限码时再放开。(b) §2 示例标注「节选（1 page + 1 tool，完整 7 能力见 `examples/capability-manifest.json`）」。owner：曹操；截止：2026-12-22 |
| R-02 | C2 `gateway-app-sdk.md` | 修改后通过 → **已核改通过（2026-12-21）** | 派生密钥、canonical、ASCII 编码、剥离伪造头与 Cookie/Authorization、内部 tool 同事务审计与 5s 超时与 ADR-10/架构 §10.4 一致；**已复算 fixture：派生 appSecret（64 位 hex）与 signature 均一致** | §3 内部 tool 错误码 `bad_request`（400）不在 C7 的 22 个错误码内：写明它是**内部协议码**并给出到 C7 的映射——建议 `bad_request` → 422 `validation_failed`，`forbidden / not_found / conflict / validation_failed` 同名透传；executor 返回前端的结果必须是 C7 22 码之一。owner：后羿 + 曹操；截止：2026-12-22 |
| R-03 | C3 `design-plan.md` | 修改后通过 → **已核改通过（2026-12-21）** | ER / 状态机 Mermaid 官方 parser 校验、`apis` 模板路径白名单、`missingItems` 非空禁止 G2 与 PRD §5.3 护栏一致 | §2「`missingItems` 非空时 G2 禁止确认（403/409）」的括号口径固定为：API 直调 **409 `conflict`**（`detail` 写明缺失项数量），UI 为禁用确认并列出缺项，审计 `dev.guard.violation`。owner：曹操；截止：2026-12-22 |
| R-04 | C4 `migrations-rls.md` | 修改后通过（L-02 已裁定 → 方案 B） → **已核改通过（2026-12-21）** | 每应用 schema `app_<key>` + 角色 `xingyu_app_<key>`、只许加法迁移、RLS GUC、`user_directory` 视图冻结定义、归属字段不可变约定完整；`xingyu_app` / 每应用角色权限边界符合 E12 / E12g | (a) §0「密码随机生成，写入 `applications`/部署凭据」与 C8 `applications` 无凭据列不一致：明确存放位置（C8 增列或说明由 deploy-runner 凭证保存，不得明文进日志）。(b) **L-02 已裁定（PM 2026-12-21，方案 B）**：§4 `trip_requests_update` 策略改为「`tenant_id` 匹配 AND `status='PENDING'` AND（(`department_id` = 当前用户部门 AND 当前用户持 `trip.request.approve` 或 `trip.request.reject`) OR `approver_user_id` = 当前用户）」；`read_all` 不进 update 策略（只读）；`approverUserId` 作默认指派 / 展示；并发两人审批同一单仅 1 成功、另一 409 `conflict`（PRD §5.4）；模板生成 SQL 同步。owner：曹操（C4 §4 + 模板 SQL；PRD 措辞由 PM）；截止：2026-12-22 |
| R-05 | C5 `jobs-and-images.md` | 修改后通过（含遗留 L-03） → **已核改通过（2026-12-21）** | 9 失败枚举 + `skipped` 判定、判定优先级、`report.json` 自洽校验、`templateVersion` 计算与 fixture、镜像 tag 与限额与 PRD E13 / 架构 §5.4 一致 | (a) §5 目录 `/data/files/<tenantId>/<storageKey>` 与 ADR-06 / 架构 §8.5 的 `<tenantId>/<rootId>/<version>` 统一（写成 `<tenantId>/<rootId>/<version>`，或注明 `storageKey` 即 `<rootId>/<version>`）。(b) §5「沙箱不注入平台密钥与库 URL…；不挂 docker.sock」易读成 sandbox-runner 不挂 docker.sock：改为「**沙箱容器**不挂 docker.sock（`sandbox-runner` 自身挂载以创建容器组）」。owner：曹操；截止：2026-12-22。L-03 见 §4 遗留 L-03 |
| R-06 | C6 `gateway.md` | 修改后通过 → **已核改通过（2026-12-21）** | 路由表、`/` → 302 `/login`、`next` 相对路径校验、D-A 落地、无权限另一端 → NoAccess（与 PM Q-01 裁定一致）、缓存 TTL ≤2s、写请求不自动重试、HTML/JSON 错误分支与 PRD §5.3 / §5.4 一致 | §2 登录落地与 D-C 里的「仅具业务权限（`trip.request.*`）」改为「具**任一业务权限**（非 `dev.*` / `app.*` / `platform.*` 前缀的权限码，示例 `trip.request.*`）」，对齐 `architecture.md` §2.3 与零业务硬编码；C6 验收 #11/#12 同步措辞。owner：曹操；截止：2026-12-22 |
| R-07 | C8 `data-model.md` | 修改后通过 → **已核改通过（2026-12-21）** | 29 表 + 1 视图 + 2 应用表口径与 E11 一致（编号 1–29 含 `idempotency_keys`）；枚举值、部分唯一索引（部署互斥、待办 open、有效 approved）、`action_confirmations` 5 分钟 / 成功 200 同事务 `used` / 失败不核销、`dev_confirmations` 唯一键与 `content_hash` 校验与 PRD v1.3 一致 | (a) `file_objects` 与 ADR-06 对齐：补 `root_id` 列 + 唯一 `(root_id, version)`（或写明 `root_id` 的取法），并把 `applications` 凭据存放与 C4 §0 对齐。(b) 下线后别名保留（§2.7「别名保留但不参与匹配」）与 C1 别名冲突只查「其他应用的**已发布**能力」冲突：明确下线 / 替换时是否释放别名（建议：下线 / 替换时删除本应用别名行，或唯一索引限定 published 能力），C1 与 C8 写同一句。(c) 修正基线引用：文首「架构 v1.1 / PRD v1.1」改为 PRD v1.3 / `architecture.md` v1.0-draft.5；§3 注中章节号改为现有章节（状态机 §8.1、部署 §8.2、RLS §6.2）。owner：曹操；截止：2026-12-22 |
| R-08 | W1-04 `wireframe-dsl.md` | 修改后通过 → **已核改通过（2026-12-21）** | 4 类固定页面 + 7 块白名单、`FieldRef` 5 键投影、`action-bar` 三条件、`action-dialog` 提交校验与 `commentRequired` 取自 C3、预览 / 运行态分界、`notice` 纯文本与「无权限查看 / 不存在或无权访问 / 应用暂不可用」文案与 copy-guide 一致；此前 2 个阻断项已并入 | (a) §3.1 表中 `action-dialog` 的「可选块」含 `action-bar`，与同节「对话框 `blocks` 必须含 `action-bar`」矛盾：把 `action-bar` 移入**必含块**（取消按钮仍由渲染器内置）。(b) §2.2 / §3.0 第 5 条：写明 `cancel` 同时在内置白名单与 transitions 时的校验顺序——建议「`cancel` 在 transitions 中则按 transition 校验 permission / ownerOnly；不在 transitions 时才按内置动作」。owner：小乔 + 曹操；截止：2026-12-22 |
| R-09 | ADR-11 `ADR-11-frontend-split.md` | 修改后通过 → **已核改通过（2026-12-21）** | 两 Vite 应用 + 同域 + 单 caddy、`/login` 归 web-portal、D-A / D-C / NoAccess、应用页壳归运行端与同源 Cookie/CSRF 零改动均与架构 §2.3 / §9 一致 | (a) §4.3「`/portal/*`：任一已登录用户可进；无业务权限也可见门户（空 / 提示）」与 PRD §5.3 及 **PM 2026-12-21 裁定 Q-01** 冲突：改为「`/portal/*`（含 `/portal/` 首页、`/portal/notifications`、`/portal/todos`、`/portal/files`）需任一业务权限；仅含 `dev.*` / 无业务权限的已登录用户访问 → NoAccess 空态，不展示空壳，不 404」。(b) D-5 / §4.1「业务权限（`trip.request.*`）」改为「任一业务权限（非 `dev.*` / `app.*` / `platform.*` 前缀）」。owner：曹操；截止：2026-12-22 |

**通过项（无需修改）**

- **C3 `module-spec.md` — 通过**：11 种字段类型、系统字段白名单（`id/status/version/createdAt/updatedAt`）、`fileOptions` 独立字段、camelCase ↔ snake_case（`@map` 收敛）、`commentRequired`（reject=true / approve=false）、`ownerOnly`、`stateMachine.field` 与 `states` 集合相等校验、冻结与 hash 绑定均与 PRD v1.3 E3–E4 / E12 及验收清单 TRIP-01/02/06 一致。**已复算 3 组 hash 向量与 templateVersion fixture：`0a7fad00…`、`6ec05270…`、`97c67266…`、`0.1.0+sha256.a4d54d27d0f1` 全部与文档一致。**
- **C3 `permissions-roles.md` — 通过**：24 权限码（业务 5 + 开发 12 + 应用 3 + 平台 4）与 5 角色矩阵逐项与 PRD v1.3 §2.5、`architecture.md` §2.4、`demo-data.md` §2.2 一致；`developer` 含 `dev.code.review` / `dev.test.confirm` 以「每次动作记录 `acting_role` 并写审计」为前提已写明；`trip.request.read_all` 与 `platform.todo.reassign` 仅 `platform_admin` 一致。
- **C7 `errors.md` — 通过**：22 个错误码名称与 HTTP 状态与 `apps/api/src/common/errors/codes.ts` 逐项核对一致（22/22）；`guard_test_not_confirmed` 冻结 409 落在 PRD「403 / 409」允许范围内，请按文档说明在 W1-10 记录变更说明；游标分页、`Idempotency-Key`（部署 / 回滚 / 确认门 / 门户执行必填）、确认单 5 分钟与 PRD v1.3 F5 / E21 一致。
- **ADR-10 — 通过（建议 W1-10 采纳）**：主密钥仅 api、每应用派生 `appSecret`、canonical 首行含 `appKey`、ASCII 字节作 key 禁止 hex 解码、网关剥离伪造头与 Cookie/Authorization、轮换 = 全量重部署；备选方案对比与残余风险（RLS GUC 可伪造、应用间网络互访）如实记录；**fixture 已复算一致**。
- **ADR-12 — 通过**：单壳加载平台同源 URL、零后端改动、零新 Compose 服务；D-4 安全基线逐条可验收；10 条验收清单覆盖两平台安装 / 落地 / 切换 / 外部链接 / 窗口 / 错误态 / 安全基线 / 后端零 diff；与 C6 `/` → 302 `/login`、ADR-11 落地一致。提示（非阻断）：D-9 的 CI 触发（`workflow_dispatch` + tag `desktop-v*` + `apps/desktop/**` paths）与当前 `ci.yml` 草稿（push / PR 触发）不同，W3 落地时按 ADR-12 更新即可。

## 4. 遗留项登记（非阻断，须跟踪）

| # | 事项 | owner | 截止 | 状态 |
|---|---|---|---|---|
| L-01 | C5 §4 镜像 tag 的 `<org>` 默认 `RainManGO`（D5 个人组织；老板另定再改） | 后羿 + PM | W2 D2 | 待定（C5 已列遗留项 L1） |
| L-02 | 审批动作授权口径 — **已裁定（PM 2026-12-21）：采纳方案 B**（本部门任一持 `trip.request.approve`/`reject` 的审批人可审批本部门 PENDING 单，OR `approver_user_id` = 当前用户；`approverUserId` 作默认指派 / 展示；`read_all` 只读；并发两人审批同一单仅 1 成功、另一 409 `conflict`）；已转入 R-04(b) 修改条款 | 曹操（C4 §4 已改，md5 `230055d5`）；大乔已同步验收 TRIP-07 / 用户指南 / demo-data | 2026-12-22 | **已关闭（2026-12-21 曹操已改 C4 §4 并经大乔核对；模板生成 SQL 随 W2 落地）** |
| L-03 | D5 仓库组织 / 镜像命名空间最终确认（与 L-01 联动） | PM | W2 D2 | 待定 |

> 说明：L-02 已由 PM 于 2026-12-21 裁定采纳方案 B，从遗留转为 R-04(b) 的具体修改条款；曹操已于 2026-12-21 改完 C4 §4（含 `trip_requests_select` 同步补 `reject`），大乔核对一致 → 关闭；模板生成 SQL 随 W2 `templates/app-base` 落地时按同一策略生成。

## 5. 跨对象一致性问题（需冻结前由 owner 对齐）

1. **审批动作授权口径（已裁定：PM 2026-12-21 采纳方案 B）**
   - 冲突点（回顾）：C4 §4 `trip_requests_update` 策略原要求 `approver_user_id = 当前用户` 才能 UPDATE；而 `trip_requests_select` 允许「同部门 + 持 `trip.request.approve` 权限」的审批人看到本部门全部申请；PRD §5.2 审批人职责是「查看本部门 / 被指派的待审批队列 → 通过 / 驳回」，PRD §5.4 并发用例是「**两个审批人**同时通过同一张出差申请，只有一个成功，另一个 409『已被审批』」。若只有 `approverUserId` 本人能审批，同部门其他审批人能看不能办，且用 demo 账号（`approver` 部门 A + `admin` 部门 B / `read_all`）构造「两个审批人同时操作」时第二个会被 403 / 0 行而不是 409。
   - 方案对比与裁定：

     | 方案 | 授权规则 | 改动面 | 影响 | 状态 |
     |---|---|---|---|---|
     | **B** | 本部门任一持 `trip.request.approve` / `trip.request.reject` 权限的审批人可审批本部门 PENDING 单，`OR approver_user_id = 当前用户`（被指派）；`approverUserId` 作默认指派 / 展示 | C4 §4 update 策略 + 模板生成 SQL；`read_all` 仍为只读（不含审批） | 与 PRD「本部门 / 被指派待审批」及并发用例一致；e2e 测试夹具加第二审批人（按 Q-02 裁定不进 demo 账号） | **已裁定采纳（PM 2026-12-21）** |
     | A | 仅 `approverUserId` 指定审批人可审批 | PRD §5.4 并发用例措辞改为「同一审批人并发 / 仅被指定审批人成功」；C4 不改 | 并发用例的「两个审批人」语义需改写；「本部门待审批队列」仅作可见范围 | 未采纳 |

   - 裁定口径（三行）：① **谁可审批**：本部门任一持 `trip.request.approve` / `trip.request.reject` 的审批人可审批本部门 PENDING 单，或 `approver_user_id` = 当前用户的待审批单；② **`approverUserId` 含义**：默认指派 / 展示，不限制其他同部门审批人审批；③ **`read_all`**：只读，不含审批；并发两人审批同一单时只有一个成功、另一个 409 `conflict`（PRD §5.4）。
   - 已同步：R-04(b) 修改条款（owner 曹操：C4 §4 + 模板生成 SQL）；`docs/acceptance-trip-request.md` 新增 TRIP-07（v0.3）；`docs/user-guide.md` §2.3 / §4（v0.2）；`docs/demo-data.md` §2.2 注（v0.3）。**2026-12-21 已关闭：曹操已改完 C4 §4（`230055d5`）并经大乔核对一致。**
2. **文件存储路径三元组**：C5 §5 / `architecture.md` §5.3 写 `/data/files/<tenantId>/<storageKey>`，ADR-06 / `architecture.md` §8.5 写 `<tenantId>/<rootId>/<version>`；C8 `file_objects` 无 `root_id`、无 `(root_id, version)` 唯一。→ 已在 R-05(a) / R-07(a) 给出改法，owner 曹操。
3. **基线版本引用漂移**：C8 文首「架构 v1.1 / PRD v1.1」与 §3 注的章节号需改为当前基线（PRD v1.3、`architecture.md` v1.0-draft.5；状态机 §8.1、部署 §8.2、RLS §6.2）。→ R-07(c)。
4. **业务权限措辞硬编码**：C6 / ADR-11 的「业务权限（`trip.request.*`）」应写成「任一业务权限（非 `dev.*` / `app.*` / `platform.*` 前缀）」，与 `architecture.md` §2.3 一致。→ R-06 / R-09(b)。
5. **Q-01 裁定同步**：ADR-11 §4.3 的「`/portal/*` 任一已登录用户可进；无业务权限也可见门户」与 PRD §5.3 + PM 2026-12-21 裁定冲突。→ R-09(a)。

## 6. 已核对证据（大乔，2026-12-21）

| 核对项 | 方法 | 结果 |
|---|---|---|
| C3 hash 测试向量 1 / 2 / 3 | Python 按文档 canonicalJson / code_hash / diff_hash 规则独立复算 | 3/3 一致（`0a7fad00…`、`6ec05270…`、`97c67266…`） |
| C3 templateVersion fixture | 按 C3 §4.2 对 2 文件复算取前 12 hex | `0.1.0+sha256.a4d54d27d0f1` 一致 |
| C2 签名 fixture | Python 复算派生 appSecret 与 signature | 派生值、签名均一致（64 位 hex） |
| C7 22 错误码 | 与 `apps/api/src/common/errors/codes.ts` 逐项比对 | 22/22 名称与 HTTP 状态一致 |
| 24 权限码 / 5 角色 | 与 PRD v1.3 §2.5、`architecture.md` §2.4、`docs/demo-data.md` §2.2 比对 | 一致 |
| 公开文档相对链接 | 三份公开文档 + README / CHANGELOG 全量相对链接检查 | 0 失效 |

## 7. 会议纪要（如有）

| 时间 | 议题 | 结论 | 责任人 |
|---|---|---|---|
| | | | |

## 8. 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W2 初版 v0.1 | 建立 W1-10 评审记录模板；填写大乔对 C1–C8、W1-04、ADR-10/11/12 落库版的逐项签字意见（R-01..R-09、L-01..L-03、跨对象 5 项） |
| 2026-12-21 | W2 v0.2 | 写入 PM 裁定：L-02 采纳方案 B（本部门任一持 `trip.request.approve`/`reject` 审批人可审批本部门 PENDING 单，OR `approver_user_id` = 当前用户；`approverUserId` 默认指派 / 展示；`read_all` 只读；并发仅 1 成功、另一 409 `conflict`）；R-04(b) 改为裁定后条款；R-01..R-09 标注 owner 曹操改完契约即视为通过；§5 #1 改为已裁定并记三行口径；核对曹操已按 R-01..R-09 全部改完落库（修订后 md5 登记于 §1）→ R-01..R-09 已核改通过、L-02 关闭 |
