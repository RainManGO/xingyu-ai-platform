# C7 · OpenAPI 与错误格式 / 错误码表 / 分页与幂等（W1-08）

- owner：后羿 + 曹操（W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**；契约变更记录见 §5（1 条：C7-2026-12-21-01 门户 execute body 增可选 `comment`）
- 落点：`docs/architecture/contracts/errors.md`；实现：`apps/api` 全局异常过滤器（Nest + Fastify）

## 1. RFC 7807 错误体（`application/problem+json`）

```json
{
  "type": "about:blank",
  "title": "方案尚未确认",
  "status": 409,
  "detail": "确认门 G2 未通过，不能生成代码。",
  "code": "guard_plan_not_confirmed",
  "requestId": "req-0001",
  "errors": [
    { "field": "endDate", "code": "gte", "message": "结束日期不能早于开始日期" }
  ]
}
```

- 字段：`type`（固定 `about:blank`）、`title`（简短中文）、`status`（HTTP 状态码）、`detail`（可读说明）、`code`（机器码，必填）、`requestId`（必填，与响应头 `X-Request-Id` 一致）、`errors?`（字段级错误数组，仅 422/400 使用）。
- 校验失败错误码（`errors[].code`）：`required | invalid_type | gte | lte | min_length | max_length | format | enum | invalid`。
- 成功响应不分页/分页结构见 §3；所有错误响应**不泄露**堆栈、SQL、内部路径、外部模型原始返回。

## 2. 错误码表（P1 定稿，22 项）

| `code` | HTTP | 何时 |
|---|---|---|
| `unauthorized` | 401 | 未登录 / 会话过期 / 应用验签失败 / 签名超窗 |
| `forbidden` | 403 | 权限不足（RBAC 或数据范围） |
| `csrf_failed` | 403 | 写方法 CSRF 校验失败 |
| `not_found` | 404 | 资源不存在或不可见（跨租户/跨部门按 404 语义防探测，列表返回空） |
| `validation_failed` | 422 | 入参 Zod 校验失败（带 `errors[]`） |
| `conflict` | 409 | 并发冲突 / 唯一约束 / 重复审批 / 版本过期（乐观锁 `version` 不符） |
| `invalid_transition` | 409 | 状态机不允许的转移 |
| `guard_plan_not_confirmed` | 409 | 护栏：F20 前方案（G2）未确认 / 已过期 hash 不符 |
| `guard_code_not_reviewed` | 409 | 护栏：F22 前代码 review（G3）未通过 |
| `guard_test_not_confirmed` | 409（API 直调；UI 禁用态） | 护栏：F16 部署前测试报告（G4）未确认 |
| `stale_report` | 409 | 测试报告/确认对应 hash 与当前 CodeVersion 不一致（代码变更后旧报告失效） |
| `hash_mismatch` | 409 | 产物 `content_hash` 与确认记录/文件表不一致 |
| `artifact_immutable` | 409 | 试图修改已冻结产物（confirmed spec/plan、已生成 CodeVersion） |
| `artifact_out_of_scope` | 422 | 生成物/迁移/依赖/权限码超出白名单 |
| `deploy_in_progress` | 409 | 同一应用已有 `pending/building/migrating/starting` 部署（互斥） |
| `app_unavailable` | 503 | 应用无活跃部署 / 容器不可达 / 已下线 |
| `file_too_large` | 413 | 上传超单文件限额（默认 10MB）或网关总请求体限额（20MB） |
| `quota_exceeded` | 422 | 租户文件配额（默认 1GB）或附件数量超限（单申请 ≤5） |
| `rate_limited` | 429 | 登录/LLM/门户请求限流（起点值，env） |
| `model_unavailable` | 503（仅非降级路径）/ 内部降级不报错 | LLM 调用失败：F17 抽取失败返回 503 可重试；F18 文本 / 门户选候选走降级不返回该错误 |
| `internal_error` | 500 | 未预期异常（日志留 requestId，响应不露细节） |
| `alias_conflict` | 422（部署阶段 `app_deployments.error_code`，非 API 直接返回） | 部署时能力别名与已发布能力冲突 → 部署 `failed` |

> 说明：`guard_test_not_confirmed` 在 API 直调返回 409（与 `guard_code_not_reviewed` 对齐）；PRD/架构原写 403/409，此处冻结为 **409**，W1-10 记变更说明。

## 3. 分页 / 幂等 / OpenAPI

- **列表分页（游标）**：请求 `?limit=20&cursor=<opaque>`（`limit` 1–100，默认 20）；响应 `{ "items": [...], "nextCursor": "..." | null }`。禁止 offset 分页（P1 全部列表统一）。
- **排序**：默认 `created_at desc, id desc`；需要时 `?sort=field`（白名单字段）；`nextCursor` 为 `(created_at, id)` 的 base64url。
- **幂等**：写接口支持 `Idempotency-Key` 头（必填用于：部署触发 `POST /api/v1/apps/:key/deployments`、回滚、确认门 `POST /dev/.../confirm`、门户执行 `POST /api/v1/portal/actions/execute`、文件上传可带）；服务端在 `idempotency_keys`（或请求表唯一约束）保存 `key → (status, response)` 24h；同 key 不同 body → 409 `conflict`；同 key 同 body 重放返回原响应。
- **关键写接口路径（P1 定稿；PM 2026-12-20 裁定以本节为准，架构 v1.1 旧写法作废）**：
  - 部署触发 `POST /api/v1/apps/:key/deployments`（body `{ codeVersionId }`）
  - 回滚 `POST /api/v1/apps/:key/rollback`；下线 `POST /api/v1/apps/:key/offline`
  - 门户动作准备 `POST /api/v1/portal/actions/prepare`
  - 门户动作执行 `POST /api/v1/portal/actions/execute`（body `{ confirmationId, comment? }`，见下条）
  - 确认单取消 `POST /api/v1/portal/actions/confirmations/:id/cancel`
  - 确认单有效期 5 分钟（PRD v1.3 F5），状态集 `pending | used | expired`（成功 200 后同事务置 `used`；失败不核销）；详见架构 §8.4
  - **门户 execute body（C7-2026-12-21-01，2026-12-21，PM 裁决方案 a）**：`{ confirmationId: string, comment?: string }`。`comment` 可选、trim 后 ≤500 字（超长 → 422 `validation_failed`，`errors[]` field `comment` code `max_length`）；服务端按该能力 ModuleSpec `stateMachine.transitions[].commentField`（如 `approvalComment`）映射写入内部 tool 的 `params[commentField]`（C6 §3 内部 tool body 仍为 `{ params, confirmationId }`，不变）；`comment` **不参与 `params_hash`**（`params_hash` 仍只对 `prepare` 的 `params` 计算）；转移 `commentRequired: true`（如 reject）时缺 `comment` 或空白 → 422 `validation_failed`（field `comment` code `required`），不消耗确认单；能力 / 转移未声明 `commentField` 时忽略 `comment`（不入 `params`、不报错）；`comment` 计入幂等 body 比较（同 `Idempotency-Key` 不同 `comment` → 409 `conflict`）。除 `comment` 外不接受任何客户端改参。
- **OpenAPI**：`GET /api/openapi.json`（仅 `NODE_ENV !== production` 或内网开关）；前端 `pnpm gen:types` 用 `openapi-typescript` 生成 `packages/api-types/openapi.d.ts`（**web-dev 与 web-portal 共用**）；CI 校验类型生成无 diff。
- **认证**：Cookie 会话 + CSRF 头（写方法）；OpenAPI `securitySchemes` 为 `cookieAuth`；`/api/openapi.json` 本身需要管理员或 dev 环境。
- **前端拆分（ADR-11）**：两个前端同源不同路径（开发端 `/dev/*`、运行端 `/portal/*`、`/login` 页面归 `web-portal`），共用 `/api/v1`、Cookie 会话与 CSRF 头；API 层不区分调用来自哪个前端（按权限判定），401 时前端跳 `/login?next=<当前相对路径>`；C7 错误体两前端共用；`packages/api-types` 两端共用，**不抽公共 API client 包**（两端各自薄封装：Cookie/CSRF/RFC7807/401 跳转）。GET `/api/v1/me` 返回 `permissions` 供两端切换入口显隐（D-C）。
- **请求约定**：`Content-Type: application/json; charset=utf-8`；时间 ISO-8601（UTC）；id 为 uuid；错误一律 RFC 7807。
- **版本**：P1 API 前缀 `/api/v1`（应用内 API 为 `/app/<appKey>/api/*`，随应用自身版本）。

## 4. 验收（W2 单测 / 契约测试）

1. 全局异常过滤器：每个 `code` 样例输出符合 §1 结构与状态码（表驱动测试 22 项）。
2. Zod 校验错误 → 422 + `errors[]`（字段路径、code）。
3. 分页：创建 25 条，`limit=20` 两页无重复无遗漏，`nextCursor=null` 结束。
4. `Idempotency-Key`：同 key 重放返回原响应；同 key 不同 body → 409。
5. `/api/openapi.json` 可出，含 paths 与 schemas；类型生成脚本可用。
6. 门户 execute：`comment` 映射到 `commentField` 且不入 `params_hash`；`commentRequired` 转移缺 `comment` → 422 `validation_failed`（不核销确认单）；同 `Idempotency-Key` 不同 `comment` → 409 `conflict`。

## 5. 变更记录

| 编号 | 日期 | 条款 | 原因 | 影响方 |
|---|---|---|---|---|
| C7-2026-12-21-01 | 2026-12-21 | §3 门户动作执行 `POST /api/v1/portal/actions/execute` body 定为 `{ confirmationId, comment? }`（新增可选 `comment`，映射规则见 §3） | W1-10 冻结后 W3 门户前端对齐（PR #165 R-7）：确认弹窗需在确认阶段收审批意见（驳回必填），原契约 body 仅 `confirmationId`、C6 §3 内部 tool body 为 `{ params, confirmationId }`，无处承载；PM 2026-12-21 裁决方案 a（不改 `params_hash` 绑定、不接受其它客户端改参） | 后端 `portal/actions/execute` 实现与契约测试；`@xingyu/app-sdk` / 应用模板 tool handler（按 `commentField` 读 `params`）；web-portal ConfirmDialog；`packages/api-types` `ConfirmExecuteRequest`（已有 `comment?`，类型无需改）；架构 §8.4 已同步；C6 / C2 内部 tool 协议不变 |
