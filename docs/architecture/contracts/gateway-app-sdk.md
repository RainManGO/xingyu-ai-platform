# C2 · 网关 → 应用上下文 + `@xingyu/app-sdk` 接口 + 内部 tool 协议（W1-02）

- owner：曹操 + 后羿（review，W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**
- 落点：`docs/architecture/contracts/gateway-app-sdk.md`；类型：`packages/app-sdk/src/types.ts`；测试向量：`packages/app-sdk/test/headers.spec.ts`

## 1. 网关 → 应用请求头（仅内部网络 `xingyu-apps`）

| 头 | 值 | 说明 |
|---|---|---|
| `X-Xingyu-Tenant-Id` | uuid | 当前租户 |
| `X-Xingyu-User-Id` | uuid | 当前用户 |
| `X-Xingyu-Permissions` | 逗号分隔权限码（可为空串） | 升序排序、去重、无空格；空则头值为 `""` |
| `X-Xingyu-Roles` | 逗号分隔角色 key（可为空串） | 同上 |
| `X-Xingyu-Request-Id` | 字符串（uuid v4 或 `req-<n>`） | 日志关联；网关生成 |
| `X-Xingyu-Timestamp` | unix 毫秒（十进制字符串） | **±60s 窗口**；超窗 → 401 `unauthorized` |
| `X-Xingyu-Confirmation-Id` | uuid | 仅 tool 内部调用带；普通请求不设该头 |
| `X-Xingyu-Signature` | hex 小写（64 字符） | 见下 |

**签名规范（每应用独立派生密钥，见下）**

```
appSecret = lower_hex_hmac_sha256( key = GATEWAY_MASTER_SECRET, msg = "xingyu-gateway-v1:" + appKey )
canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"
signature = lower_hex_hmac_sha256( key = appSecret, msg = UTF-8(canonical) )
```

- `GATEWAY_MASTER_SECRET`：仅平台 env（≥32 字节随机），网关与 `api` 持有；**不下发给应用容器**。
- **每应用派生密钥**（W1-10 PM 意见后修订，替代原共享密钥方案）：网关按 `appKey` 用上式计算 `appSecret`；部署时 `deploy-runner` 只把该应用的 `appSecret` 注入**该应用容器**环境变量 `GATEWAY_HMAC_SECRET`（值 = 派生值，不是 master）；应用只知道自己的派生密钥，**无法为其他应用签出有效头**（即使同网段可达对方）。
- **编码约定**：`appSecret` 是 **64 字符小写 hex 字符串**；作为 HMAC 密钥时**直接使用该字符串的 ASCII 字节**（`Buffer.from(appSecret, "utf8")` / `TextEncoder`），**禁止**先 `Buffer.from(appSecret, "hex")` 解码再作为 key（否则与测试向量不一致）。
- **签名头语义**：C2 头是网关到应用的**上下文传递**（谁、哪个租户、持有哪些权限），**不是应用权限约束**；权限的真实来源是网关侧会话（`api` 校验 Cookie 会话后签发）。应用不得把签名头当作提权依据，也不得信任任何未经验签的头。
- **应用验签必须校验 canonical 首行 == 自身 `appKey`**（防跨应用重放同一签名格式）。
- **密钥轮换**：轮换 `GATEWAY_MASTER_SECRET` 后，所有已部署应用的派生 `appSecret` 全部变化，**必须全量重新部署**（或 `deploy-runner` 批量更新各应用容器 env 并重启），否则旧容器验签失败返回 401；运维规程写入 C5/部署文档，轮换窗口内新旧 master 双读不引入（P1 不做平滑轮换）。
- **网络与 DB 边界**：P1 应用容器同在 `xingyu-apps` 内部网络（仅 `api`/`deploy-runner`/`postgres`/各应用），Docker bridge 默认允许容器互访；应用间安全隔离靠每应用派生密钥 + 应用拒绝无有效签名请求；**共享 PG 的跨应用表访问由每应用 schema + 每应用运行角色在 P1 堵住**（见 C4 §0）；per-app 网络隔离（`xingyu-app-<appKey>` 内部网，仅 `api` 接入）为 P1.5/W2 可选加固，不是 P1 依赖。
- **网关不转发平台会话凭据**：应用容器**不得收到**平台会话 Cookie（`xingyu_session`）与 `Authorization`（平台会话/令牌）；网关剥离这两类头后，仅附加 C2 签名头 + 上下文头（应用不需要也无法使用平台会话；见 C6 §2）。
- 沙箱中不注入真实值（沙箱测试恒用固定 fixture，见测试向量）。
- 不使用 `X-Xingyu-Confirmation-Id` 参与签名（防重放靠 60s 窗口 + 确认单一次性校验）。
- 网关**必须先删除客户端传入的所有 `X-Xingyu-*` 头**（大小写不敏感），再附加上述头；客户端伪造任何 `X-Xingyu-*`（含 `Signature`、`Permissions`）均无效。
- CSRF 由网关（平台 `api`）校验（Cookie 会话 + CSRF token，写方法）；应用**不重复**做 CSRF。
- 应用必须拒绝除 `/healthz` 外无有效签名头的请求 → 401（错误体 `{ "ok": false, "code": "unauthorized", ... }`）。

**测试向量（W2 单测固定 fixture）**

| 输入 | 值 |
|---|---|
| master（fixture） | `testing-gateway-master-0001` |
| appKey | `trip-request` |
| 派生 appSecret（64 字符小写 hex；作 HMAC key 用其 ASCII 字节） | `0daadd0298dc1836034a9e81aaedaf23dffcb7fbaad6390b46fe9feefea2444e` |
| timestamp | `1766222400000` |
| requestId | `req-0001` |
| userId | `11111111-1111-4111-8111-111111111111` |
| tenantId | `22222222-2222-4222-8222-222222222222` |
| permissions | `trip.request.approve,trip.request.create` |
| canonical | `trip-request\n1766222400000\nreq-0001\n11111111-1111-4111-8111-111111111111\n22222222-2222-4222-8222-222222222222\ntrip.request.approve,trip.request.create` |
| **signature** | `3e4049b5abd06092068a9ff35a8239988eac4c610577ba2d9db53b34058352a4` |

反例：篡改任一字段 / 超窗（`nowMs - timestamp > 60000`）/ 缺头 / 大小写 hex 混用 / 用他应用派生密钥签的头 / canonical 首行不是自身 appKey / 把 appSecret 按 hex 解码当 key（均应 401）→ 401。


## 2. `@xingyu/app-sdk` 导出（冻结签名）

```ts
export type UserContext = {
  tenantId: string;
  userId: string;
  permissions: string[];
  roles: string[];
  requestId: string;
  confirmationId?: string;
};

export type Tx = Prisma.TransactionClient;

/** 校验 C2 头；失败抛 UnauthorizedError（→ 401） */
export function verifyGatewayHeaders(
  headers: IncomingHttpHeaders,
  secret: string,
  nowMs?: number,
): UserContext;

/** 在事务内 set_config('app.tenant_id' | 'app.user_id' | 'app.permissions', ..., true)，然后执行 fn；
 *  业务请求恒不设 app.is_system（断言事务内 current_setting('app.is_system', true) 为空），权限空串 → [] */
export function withUserContext<T>(prisma: PrismaClient, ctx: UserContext, fn: (tx: Tx) => Promise<T>): Promise<T>;

/** @internal 仅测试/内部 job 入口使用（ESLint 规则禁止业务 handler 调用）；set_config('app.tenant_id'|'app.user_id'|'app.permissions', ..., true) + app.is_system='true' */
export function withSystemContext<T>(prisma: PrismaClient, tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T>;

/** 写 public.audit_events（同事务） */
export function auditRecord(tx: Tx, e: AuditEventInput): Promise<void>;

/** 写 public.notifications（同事务；dedupe_key 幂等；按 required_permissions 过滤收件人偏好） */
export function notify(tx: Tx, n: NotifyInput): Promise<void>;

/** 打开待办（同事务；部分唯一索引保证同一 ref+type 同一处理人至多一条 open） */
export function todoOpen(tx: Tx, t: TodoInput): Promise<void>;

/** 自动完成待办（同事务；按 refType/refId/type/userIds 匹配 open → done） */
export function todoComplete(tx: Tx, c: { refType: string; refId: string; type?: TodoType; userIds?: string[] }): Promise<void>;

/** 返回 { status: "ok" }；应用在 GET /healthz 直接返回 */
export function healthHandler(): { status: "ok" };

/** 应用迁移入口：按字典序执行 dir 下 NNNN_*.sql，单文件一个事务，写 app_schema_migrations 校验 checksum */
export function runMigrations(opts: {
  dir: string;
  migrateDatabaseUrl: string;
  appKey: string;
}): Promise<{ applied: string[] }>;
```

**类型（节选）**

```ts
export type AuditEventInput = {
  eventType: string;        // C8 §5 事件名，如 "action.execute"
  capabilityKey?: string;
  params?: unknown;         // 脱敏后写入
  beforeData?: unknown;
  afterData?: unknown;
  confirmationId?: string;
  result?: unknown;
  sessionId?: string;
  specVersion?: number;
  planVersion?: number;
  codeVersion?: string;
  testRunId?: string;
  deploymentId?: string;
};

export type NotifyInput = {
  tenantId: string;
  userIds: string[];        // 收件人（平台按权限/偏好过滤）
  type: NotificationType;   // C8 枚举
  title: string;
  body: string;
  link?: string;
  refType: string;
  refId: string;
  dedupeKey: string;        // 幂等键，如 `trip.submitted:<tripId>:<approverId>`
  requiredPermissions?: string[]; // 收件人须持有任一（默认 [] = 不额外过滤）
};

export type TodoInput = {
  tenantId: string;
  userId: string;
  type: TodoType;
  refType: string;
  refId: string;
  title: string;
  source: "trip" | "dev" | "deploy";
  dueHint?: string;
  requiredPermissions?: string[];
};
```

## 3. 内部 tool 端点协议

`POST /app/<appKey>/internal/tools/<capabilityKey>`

- **调用方**：平台 `api`（网关代理），请求头带 C2 全部签名头 + `X-Xingyu-Confirmation-Id`。
- **请求体**：

```json
{ "params": { "id": "…", "approvalComment": "同意" }, "confirmationId": "0f0e1d2c-…" }
```

- **成功响应 200**：

```json
{ "ok": true, "result": { "id": "…", "status": "APPROVED" }, "auditId": 12345 }
```

- **业务错误响应 4xx**：`{ "ok": false, "code": "conflict|validation_failed|forbidden|not_found|bad_request", "message": "<可读中文>", "details"?: {...} }`
  - **内部协议码 → C7 错误码映射**：`bad_request`（内部协议码，400）→ **422 `validation_failed`**；`forbidden` → 403 `forbidden`、`not_found` → 404 `not_found`、`conflict` → 409 `conflict`、`validation_failed` → 422 `validation_failed`（同名透传）。
  - **executor 返回前端的错误码必须是 C7 的 22 个错误码之一**（`bad_request` 不得出现在面向前端的响应中）。
- **服务端错误 5xx**：`{ "ok": false, "code": "internal_error", "message": "..." }`。
- **应用 handler 必须在一个事务内完成**：验签 + 用户上下文 → **二次权限校验**（`ctx.permissions` 含 capability.permissionCode）→ 业务写 → `auditRecord({ eventType: "action.execute", capabilityKey, params, beforeData, afterData, confirmationId, result })` → 相关 `notify` / `todoComplete` → 提交 → 返回 `auditId`。
- **确认单**：平台在调用前已校验 `confirmationId` 属于当前用户、动作、参数 hash 一致且未被使用；应用只原样写入审计，不自行核销确认单（平台在成功响应后标 `used`）。
- **超时 5s**；平台对超时 / 网络失败标 `failed`（`error_code=timeout|upstream_error`），**不自动重试**（防重复执行）；幂等由业务状态机保证（如重复 approve 返回 409 `conflict`）。
- 网关对 `/internal/tools/*` 只允许平台内部调用：**外部请求路径命中 `/app/<appKey>/internal/*` 一律 404**（网关拦截，不透传）。

## 4. 跨层命名（DTO）与 `app.is_system` 清理语义

**跨层命名（2026-12-20 后羿/DTO 结论，C3 §1.1 同步）**

- ModuleSpec / 应用 API / DTO / 线框渲染器统一 **camelCase**（`startDate`、`estimatedCost`）。
- DB 列 **snake_case**（`start_date`、`estimated_cost`）；转换**收敛在应用 Prisma `@map` 层**（`@map("start_date")`），模板生成代码必须使用 `@map`。
- 网关**透明代理、不改写请求/响应 body**；渲染器只认 camelCase。
- `@xingyu/app-sdk` 只提供类型与**可选**辅助函数 `camelToSnake`/`snakeToCamel`（不强制运行时转换）。

**`app.is_system` 清理语义（盾山 ④，SDK 契约冻结）**

- 每事务必设 `app.tenant_id`、`app.user_id`、`app.permissions`（`withUserContext` 与 `withSystemContext` 都设）。
- 业务请求（`withUserContext`）**恒不得设 `app.is_system`**；`withUserContext` 在事务内断言 `current_setting('app.is_system', true)` 为空（残留则抛错并回滚）。
- `withSystemContext` 标注 `@internal`，仅内部 job / 测试入口可调；ESLint 规则拦业务 handler 调用（白名单文件 `jobs/**`、`test/**`）。
- `app.permissions` 为空时传空串 → SDK 解析为 `[]`（测试向量：头 `X-Xingyu-Permissions: ""` → `ctx.permissions = []`；SQL 中 `string_to_array('', ',')` 为 `{""}`，策略里用 `'x' = ANY(...)` 恒 false，且 SDK 约定空值不设或置 `''` 均可）。
- 事务本地 `set_config(..., true)`，事务结束自动复位，不残留 session 值。

## 5. 验收（W2 单测 / 集成）

1. 签名向量正例通过（含 appSecret 按 ASCII 字节作 key）；反例 401（篡改、超窗、缺头、大小写 hex、他应用密钥、canonical 首行非自身 appKey、hex 解码当 key）。
2. 伪造入站 `X-Xingyu-*` 被网关剥离（集成测试：伪造 `X-Xingyu-Permissions: *` 不生效）；网关不转发 `Cookie`/`Authorization`（应用收到为空）。
3. `withUserContext` 下跨租户查询 0 行且事务内 `app.is_system` 未设；`withSystemContext` 仅测试/内部 job 可调（lint 规则限制业务 handler 使用）；`X-Xingyu-Permissions: ""` → `permissions = []`。
4. `auditRecord`/`notify`/`todoOpen`/`todoComplete` 与业务写**同事务回滚**（模拟失败后无残留）。
5. tool handler 拒绝无 `confirmationId` 或权限不足（403/422 语义按上表）。
6. 应用 API 响应字段为 camelCase，网关不改写 body；Prisma 模型使用 `@map` 映射 snake_case 列。
