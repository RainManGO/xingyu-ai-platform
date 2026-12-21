# ADR-07 · 站内通知 + 通用待办，事务内写入与幂等去重

- 状态：**已采纳（架构 v1.1；P1-M 降级口径 2026-12-20；review 超时口径 A 2026-12-20 PM 裁定）**
- 主笔：曹操；相关：后羿（notifications / todos 模块、app-sdk）、大乔（PRD 触发矩阵）、盾山（去重 / 权限过滤 / 改派验收）、PM
- 落点：`docs/architecture/adr/ADR-07-notifications-and-todos-in-tx.md`；契约：C8 `docs/architecture/contracts/data-model.md`（`notifications` / `notification_preferences` / `todo_tasks`）、C2 `docs/architecture/contracts/gateway-app-sdk.md`（`notify` / `todoOpen` / `todoComplete`）；架构 §8.5 / §6.6

## 1. 背景与约束

- PRD F33（站内通知）与 F39（通用待办）要求：Gate 待确认、部署成败、出差申请提交 / 批准 / 驳回 / 撤回、待办指派 / 改派等事件必须通知到有权限的人；待办可列出 open / done、自动完成、按权限过滤、改派（仅 API + 审计）。
- 关键约束：通知 / 待办与业务写必须一致（不能业务已提交但通知丢失，或业务回滚但通知已发）；不引入推送服务 / WebSocket / 邮件 / IM；失权用户不能看到；单机 Compose 零外部依赖。
- P1-M 降级：站内通知 + 铃铛 / 未读 / 列表 / 已读（不做偏好开关 UI / 模板管理 UI，偏好表与 API 保留默认全开）；待办列表 open / done + 自动完成 + 按权限过滤 + 改派仅 API + 审计（无改派 UI）。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **只落表 + API 查询，不引入推送 / WebSocket** | 通知与待办由业务事务内调用 `NotificationService.notify(tx, …)` / `TodoService.open|complete(tx, …)` 写入（平台模块与 `@xingyu/app-sdk` 共用同一写表 helper `notify` / `todoOpen` / `todoComplete`），**与业务写同事务**；渠道抽象 `NotificationChannel` 仅实现 `in_app`（P2 / P3 可加邮件 / Webhook） |
| D-2 | **通知幂等去重** | `notifications` 唯一 `(tenant_id, user_id, dedupe_key)`，写入 `ON CONFLICT DO NOTHING`；过滤用户偏好（关闭则跳过）、**重查接收人权限**（`required_permissions` 不满足则跳过） |
| D-3 | **通知触发矩阵（P1）** | 出差：`trip.submitted` / `trip.approved` / `trip.rejected` / `trip.withdrawn`（审批人 / 申请人，link `/app/trip-request/trips/:id`）；Gate：`dev.gate.pending`（对应 gate 权限用户，link `/dev/sessions/:id`）；部署：`deploy.succeeded` / `deploy.failed`（有 `app.deploy` 权限；失败另给创建人）；待办：`todo.assigned` / `todo.reassigned` |
| D-4 | **查询侧权限过滤** | `GET /api/v1/notifications?unreadOnly=&cursor=` 返回 `{ items, unreadCount, nextCursor }`，查询时按当前用户权限过滤 `required_permissions` 不满足的项（失权不显示）；`POST /notifications/:id/read`、`POST /notifications/read-all`、`GET/PUT /notifications/preferences`（缺省全开） |
| D-5 | **待办表与唯一约束** | `todo_tasks`；类型 `trip.approval \| dev.spec_confirm \| dev.plan_confirm \| dev.code_review \| dev.test_confirm \| deploy_failure \| confirmation_reassigned`；部分唯一索引 `(tenant_id, type, ref_type, ref_id, user_id) WHERE status='open'`（同一对象同一类型同一处理人至多一条 open） |
| D-6 | **生命周期与自动完成** | `open`：去重打开 + 同事务通知 `todo.assigned` + 埋点 `todo.created`；`complete`：业务完成时同事务把匹配 open 待办置 `done` + `done_at` + 埋点 `todo.completed`；出差提交 → 审批人 `trip.approval`，批准 / 驳回 / 撤回 → complete；Gate 就绪 → 有权限者各一条 `dev.*_confirm`（任一完成 → complete 该 gate 全部）；**部署失败 → 有 `app.deploy` 权限者 `deploy_failure`（下次部署 / 回滚成功后自动 complete，D6）** |
| D-7 | **改派（仅 API）** | `POST /api/v1/todos/:id/reassign { toUserId }`：校验 actor 有 `platform.todo.reassign`（P1 给平台管理员）且 `toUser` 有对应权限；原待办 → `reassigned`，新建给新处理人的 open 待办（`reassigned_from = 原处理人`）；写审计 `todo.reassigned` +（若为确认门）`dev.confirmation.reassigned`；通知新处理人；`dev_confirmations` 更新 `confirmed_by` / `reassigned_from` 留痕 |
| D-8 | **review 超时口径（P1-M 口径 A，PM 2026-12-20）** | Gate 待办常驻 + 建时通知一次（`dev.gate.pending`）；超时未处理不重发通知、**不自动通过**；超时重发提醒 / 定时扫描列 P1.5 |
| D-9 | **无实时推送的前端约定** | 顶栏铃铛 + 未读角标（30s 轮询 / 窗口聚焦刷新）；列表页点击跳转并标记已读；`GET /api/v1/todos?status=open\|done\|created&cursor=`（`created` = 我发起的），可选 `GET /todos/unread-count`；列表按 `required_permission ∈ 当前用户权限` 过滤（失权不显示），打开对象仍服务端鉴权 |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 成本 | 风险 | 结论 |
|---|---|---|---|---|
| **① 事务内写表 + 幂等去重 + 权限过滤 + 轮询（采纳）** | 高：与业务写同事务，不丢不重；零外部依赖 | 低 | 无实时推送（30s 轮询 + 聚焦刷新）；失权由查询侧过滤 | **采纳** |
| ② WebSocket / SSE 实时推送 | 中 | 中：连接管理 / 断线重连 / 单机代理 | 新增实时服务面，超出 P1 需求 | 不采纳（P2 渠道扩展） |
| ③ 外部消息 / 邮件 / IM 通知 | 中 | 高：外部依赖 / 凭据 | 单机交付面扩大 | 不采纳（`NotificationChannel` 仅 `in_app`，接口预留） |
| ④ 异步发通知（事务后发 / 队列） | 中 | 中：需 outbox 与补偿 | 可能丢通知或业务回滚后仍发；一致性弱 | 不采纳（业务写同事务） |

## 4. 代价与风险

**代价**：无实时推送（前端 30s 轮询 + 聚焦刷新，P1 接受）；无偏好开关 UI / 模板管理 UI / 改派 UI（P1-M 降级）；接收人失权后需查询侧过滤。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 通知重复 / 丢失 | 唯一 `(tenant_id, user_id, dedupe_key)` + `ON CONFLICT DO NOTHING`；与业务写同事务（业务回滚则通知回滚） |
| 失权用户仍看到通知 / 待办 | 写入时重查权限 + 查询时按 `required_permissions` / `required_permission` 过滤；打开对象仍服务端鉴权 |
| 待办重复打开 | 部分唯一索引 `(tenant_id, type, ref_type, ref_id, user_id) WHERE status='open'` + `ON CONFLICT` 去重 |
| 待办漏完成（残留 open） | 业务完成同事务 `complete`；`deploy_failure` 下次部署 / 回滚成功自动 complete；Gate 任一完成 → complete 全部 |
| 改派越权 | 校验 actor 权限 + `toUser` 有对应权限；记录 `reassigned_from` + 审计；确认门同步 `dev_confirmations` 留痕 |
| 超时未处理被误自动通过 | 口径 A：不自动通过、不重发通知；待办常驻；定时扫描列 P1.5 |

## 5. 落地与验收

- **契约**：C8（`notifications` / `notification_preferences` / `todo_tasks` / `dev_confirmations` 字段与唯一约束、事件名）；C2（SDK `notify` / `todoOpen` / `todoComplete` 同事务签名）。
- **实现 / issue**：W1-09（C8）、W1-18（app-sdk helper 单测）；W2 notifications / todos 模块 + 前端铃铛 / 待办页。
- **验收**：
  - 同事务写入：业务回滚 → 通知 / 待办同步回滚；重复调用只产生一条（dedupe）；
  - 失权用户查询 0 条；`required_permissions` 不满足跳过；
  - 改派：原待办 `reassigned` + 新 open 待办 + 审计 `todo.reassigned` / `dev.confirmation.reassigned`；
  - `deploy_failure` 待办下次部署 / 回滚成功后自动 complete；W4 门禁 ⑤（通知 / 待办 / 附件 / 改派 API 冒烟）。

## 6. 复审条件

- 需要实时推送（WebSocket / SSE）或邮件 / IM 渠道 → 扩展 `NotificationChannel` 并另出 ADR；
- 需要偏好开关 UI / 模板管理 UI / 改派 UI（P1.5 起）→ 复用现有表与 API，不改本决策；
- 多租户 / 高通知量 → 复审去重键与清理 / 保留策略。
