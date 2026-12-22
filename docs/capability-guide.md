# 能力接入指南（capability-guide）

> 状态：**W1 初版**（2026-12-21，开源交付文档 OS7）。依据 `docs/architecture.md` §2.5 / §7.2 / §7.3 / §7.4 与 `docs/development.md` §4.4 / §6；字段级 schema 以 `docs/architecture/contracts/`（C1 / C2 / C3，W1 冻结）为准。

「能力（capability）」是业务应用对平台门户暴露的一个**页面（page）**或**动作（tool）**：发布后自动进入能力注册表，超级门户用自然语言（别名 / 词法 / LLM 选候选）定位到它，按 `permissionCode` 做权限先于召回，写操作用 5 分钟一次性确认单确认后执行。

## 1. 能力清单 `capability-manifest.json`

`xingyu.app.json` 的 `capabilities` 字段指向它（相对路径，必须在产物清单内）。`schemaVersion = 1`，`capabilities[]` 每项字段：

| 字段 | 规则 |
|---|---|
| `key` | `^[a-z][a-z0-9.]{2,63}$`；清单内唯一；**租户内全局唯一，不与 appKey 字面绑定** |
| `type` | `page` 或 `tool` |
| `name` | 1–60 字符 |
| `description` | 1–200 字符；**不含权限判断信息** |
| `examples` | 1–8 条，每条 1–100 字符（自然语言说法示例） |
| `aliases` | 0–8 条；规范化 = trim + NFKC + 小写 + 压缩空白；租户内已发布能力不得冲突 |
| `permissionCode` | 必填，必须 ∈ 应用 `permissions`（即 ModuleSpec 权限码） |
| `inputSchema` / `outputSchema` | 合法 JSON Schema；`page` 可为 `{}`；`tool.inputSchema` 必须 `type: "object"` |
| `binding` | `page: { route }`，以 `/app/<key>/` 开头；`tool: { toolPath }`，以 `/app/<key>/internal/tools/<capabilityKey>` 结尾且与 `key` 一致 |

- **别名冲突**：本次 manifest 的 `aliases` 规范化后若已存在于其他应用的已发布能力 → 该部署失败（`failed`，reason=`alias_conflict`，审计 `app.deploy.failed`），**旧版继续服务**；同一应用升级时先删本应用旧别名再插新别名（同事务）。
- 能力状态：`draft → published → deprecated`；部署成功自动 `published`（与切流同事务）；下线 → `deprecated`（门户不再匹配）。

## 2. 应用清单 `xingyu.app.json`（产物根目录）

| 字段 | 规则 |
|---|---|
| `schemaVersion` | 固定 `1` |
| `key` | `^[a-z][a-z0-9-]{1,40}$`；租户内唯一；不能是保留字 `api` / `admin` / `portal` / `login` / `app` / `internal` |
| `name` | 1–60 字符非空白 |
| `version` | semver；部署版本以 `code_version_id` 为准 |
| `templateVersion` | `^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$`；必须是平台已安装镜像版本 |
| `entry` | `{ api, web, port }`；`api` / `web` 为产物内相对路径（无 `..`、无前导 `/`）；`port` 1024–65535 |
| `migrations` | 按序执行的相对路径数组，每项 `^migrations/\d{4}_[a-z0-9_]+\.sql$`；可为 `[]` |
| `healthcheck` | `{ path: "/healthz", timeoutSeconds: 1–120, intervalMs: 200–5000 }`（`path` 固定 `/healthz`） |
| `capabilities` | 指向 `capability-manifest.json` 的相对路径 |
| `permissions` | 权限码列表，去重，⊆ ModuleSpec 权限码；部署时按此注册到 `permissions` 表 |

- **禁止字段**：任何 `scripts` / `preinstall` / `postinstall` / 命令或入口覆盖（`startCommand`、`postDeploy` 等）→ `artifact_out_of_scope`。
- **部署校验顺序**：JSON schema（Zod）→ 路径 / 大小 / 依赖白名单复验与 `templateVersion` / `key` → `permissions` ⊆ 已注册权限码 → `capabilities` 校验 → 别名冲突检测；失败部署 `failed`，旧版不动。

## 3. 能力如何工作（网关 + `@xingyu/app-sdk`）

**网关上下文头（仅内部网络 `xingyu-apps`，网关 → 应用）**：`X-Xingyu-Tenant-Id`、`X-Xingyu-User-Id`、`X-Xingyu-Permissions`（逗号分隔升序去重）、`X-Xingyu-Roles`、`X-Xingyu-Request-Id`、`X-Xingyu-Timestamp`（±60s）、`X-Xingyu-Confirmation-Id`（仅 tool 内部调用带）、`X-Xingyu-Signature`（64 字符小写 hex）。网关先剥离客户端伪造的 `X-Xingyu-*` / `Cookie` / `Authorization`，应用不接触平台会话。

```text
appSecret = lower_hex_hmac_sha256(key = GATEWAY_MASTER_SECRET, msg = "xingyu-gateway-v1:" + appKey)
canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"
signature = lower_hex_hmac_sha256(key = appSecret, msg = UTF-8(canonical))
```

- 验签必须校验 `canonical` 首行 == 自身 `appKey`；`appSecret` 作 HMAC key 时用其 64 字符 ASCII 字节，**禁止先 hex 解码**；`GATEWAY_MASTER_SECRET` 仅平台 `api` 持有，`deploy-runner` 只把该应用派生 `appSecret` 注入应用容器 `GATEWAY_HMAC_SECRET`。
- 应用拒绝除 `/healthz` 外无有效签名头的请求 → 401 `{ ok:false, code:"unauthorized" }`。

**`@xingyu/app-sdk` 导出（冻结签名）**：

```ts
export type UserContext = {
  tenantId: string; userId: string; permissions: string[]; roles: string[];
  requestId: string; confirmationId?: string;
};
export function verifyGatewayHeaders(headers: IncomingHttpHeaders, secret: string, nowMs?: number): UserContext;
export function withUserContext<T>(prisma: PrismaClient, ctx: UserContext, fn: (tx: Tx) => Promise<T>): Promise<T>;
/** @internal 仅内部 job / 测试入口；ESLint 禁止业务 handler 调用 */
export function withSystemContext<T>(prisma: PrismaClient, tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
export function auditRecord(tx: Tx, e: AuditEventInput): Promise<void>;
export function notify(tx: Tx, n: NotifyInput): Promise<void>;
export function todoOpen(tx: Tx, t: TodoInput): Promise<void>;
export function todoComplete(tx: Tx, c: { refType: string; refId: string; type?: TodoType; userIds?: string[] }): Promise<void>;
export function healthHandler(): { status: "ok" };
export function runMigrations(opts: { dir: string; migrateDatabaseUrl: string; appKey: string }): Promise<{ applied: string[] }>;
```

**内部 tool 协议（平台 → 应用，不经外部网关）**：

- 端点：`POST http://<container>:<port>/app/<appKey>/internal/tools/<capabilityKey>`（`xingyu-apps` 内网直连）；外部请求 `/app/<appKey>/internal/*` → 网关直接 404。
- 请求头：C2 全部签名头 + `X-Xingyu-Confirmation-Id`；请求体 `{ "params": {...}, "confirmationId": "<uuid>" }`。
- handler 在一个事务内完成：验签 → `withUserContext` → **二次权限校验**（`ctx.permissions` 含 `capability.permissionCode`）→ 业务写（条件更新 / 乐观锁）→ `auditRecord({ eventType: "action.execute", capabilityKey, params, beforeData, afterData, confirmationId, result })` → 相关 `notify` / `todoComplete` → 提交 → 返回 `{ ok: true, result, auditId }`。
- 业务错误 4xx：`{ ok:false, code: "bad_request|forbidden|not_found|conflict|validation_failed", message, details? }`（映射 400 / 403 / 404 / 409 / 422）；服务端错误 5xx：`{ ok:false, code:"internal_error" }`。
- 确认单：平台调用前已校验确认单属于当前用户、动作、参数 hash 一致且未使用；应用只原样写入审计、**不自行核销**；平台在成功（200）后同事务置 `action_confirmations.status = 'used'`；失败不核销，可重试至过期（5 分钟）。
- 超时 5s；平台对超时 / 网络失败标 `failed`（`error_code=timeout|upstream_error`），**不自动重试**（防重复执行）；幂等由业务状态机保证（重复 approve → 409 `conflict`）。

## 4. 接入一个新能力的步骤

1. **定规约（ModuleSpec / DesignPlan）**：字段 `FieldDef[]`（类型 `string | text | date | datetime | money | integer | boolean | enum | userRef | departmentRef | fileRef`）、状态机（`states` / `transitions`，每条流转绑定一个 `permission`，`commentRequired` / `ownerOnly` 可选）、权限码、页面 `pages[]`、能力 `capabilities[]`。
2. **写清单**：`xingyu.app.json` 的 `permissions`（⊆ 规约权限码）与 `capability-manifest.json` 的 `capabilities[]`（`key` 租户内全局唯一、`aliases` 不与已发布能力冲突、`binding` 路径规则见 §1）。
3. **实现**：
   - `page`：在 `web/` 提供 `/app/<appKey>/...` 路由（线框 DSL + `PageRenderer`，4 类固定页面 + 7 块白名单；或模板页面）；
   - `tool`：在 `src/` 提供 `POST /app/<appKey>/internal/tools/<capabilityKey>` handler（按 §3 事务模板：验签 → `withUserContext` → 二次权限校验 → 状态机条件更新 → `auditRecord` → 返回 `{ ok, result, auditId }`）。
4. **数据**：需要新表时写加法迁移（`migrations/NNNN_*.sql`，DDL 白名单；含 RLS `ENABLE/FORCE` + `CREATE POLICY` + `GRANT`）——建在应用自有 schema `app_<key>`，不计入 30 张平台表（C8-2026-12-22-01 新增 #30 `model_configs`）。
5. **测试**：在 `tests/critical/` 补固定关键用例（permission / security / concurrency / idempotency），断言来自规约、不由 AI 生成；`report.json` 判定由 `sandbox-runner` 执行（fail closed）。
6. **走门禁**：G3 人工 review → F22 沙箱测试 → G4 确认测试报告 → 一键部署（G5，需 `app.deploy` 权限）；部署成功即同事务自动发布并注册能力（`published`）；下线为管理动作（`deprecated`）。

## 5. 权限码与角色

- **25 个权限码**（C3 §3，冻结口径；C3-2026-12-22-01 增 `platform.model.manage`，仅 `platform_admin`）：业务 5（示例 `trip.request.create` / `cancel` / `approve` / `reject` / `read_all`）；开发链路 12（`dev.*`）；应用 3（`app.deploy` / `rollback` / `offline`）；平台 5（`platform.capability.write` / `audit.read` / `identity.manage` / `todo.reassign` / `model.manage`）。
- **5 个角色种子**（可编辑）：`platform_admin`（全部 `platform.*` + `app.*` + `dev.*` + 全部业务权限，示例 `trip.request.*`，含 `read_all`）、`developer`、`requester`、`employee`、`approver`。
- **业务权限通用判定**：权限码前缀非 `dev.*` / `app.*` / `platform.*` 即业务权限——不要写死示例权限码；平台模块不得出现 `trip.request` / 出差专用判断。
- 权限**即查即用**（每请求从 DB 加载，撤权立即生效）；数据范围由应用服务端校验 + RLS 双重实现；跨租户 / 跨部门资源按 404 语义。

## 6. 示例：出差申请单的 7 个能力

> 出差申请单（F2）是 P1 验收整体平台的**示例业务 / 测试夹具**，不是交付重点；下面是「一个应用经平台生成 / 部署 / 注册后的样子」，平台通用能力不为它开特例。

| 能力 key | 类型 | permissionCode | 说明 |
|---|---|---|---|
| `trip.request.list` | page | `trip.request.create` | 我的出差申请（列表） |
| `trip.request.approve.list` | page | `trip.request.approve` | 待我审批（数据范围：本部门 / 被指派待审批） |
| `trip.request.create` | page | `trip.request.create` | 新建出差申请（表单页） |
| `trip.request.detail` | page | `trip.request.create` | 出差申请详情（数据范围同权限模型） |
| `trip.request.approve` | tool | `trip.request.approve` | 通过出差申请（审批意见可选） |
| `trip.request.reject` | tool | `trip.request.reject` | 驳回出差申请（审批意见必填） |
| `trip.request.cancel` | tool | `trip.request.cancel` | 撤回出差申请（ownerOnly） |

状态机：`PENDING → APPROVED / REJECTED`、`PENDING → WITHDRAWN`（申请人撤回）；条件更新 + 乐观锁 `version`；非法流转 409 / 422；并发审批 / 审批与撤回并发只有一个成功。

## 7. 约束与自查清单

- [ ] 平台模块零业务硬编码：未在 `apps/api`、`apps/worker`、两个 runner、`packages/{generator-core,app-sdk,ui,api-types}` 写 `trip.request` / 出差字段 / 状态 / 文案。
- [ ] 能力 `key` 租户内全局唯一、不与 appKey 字面绑定；`aliases` 规范化后不与已发布能力冲突。
- [ ] `permissionCode` ∈ `xingyu.app.json` 的 `permissions` ⊆ ModuleSpec 权限码；`description` 不含权限判断信息。
- [ ] `tool.inputSchema` 为 `type: "object"`；`page.binding.route` 以 `/app/<key>/` 开头；`tool.binding.toolPath` 以 `/app/<key>/internal/tools/<capabilityKey>` 结尾。
- [ ] tool handler 走「验签 → `withUserContext` → 二次权限校验 → 条件更新 → `auditRecord` → `notify` / `todoComplete` → 返回」；不自行核销确认单；不自动重试。
- [ ] 无 `scripts` / `preinstall` / `postinstall` / `startCommand` / `postDeploy`；无 `eval` / `new Function` / `child_process`；不新增依赖（依赖 ⊆ 模板锁定集）。
- [ ] 迁移只用加法 + DDL 白名单；新建表 `ENABLE/FORCE RLS` + 策略 + 只 `GRANT` 本应用角色。
- [ ] `tests/critical/` 覆盖 permission / security / concurrency / idempotency；关键用例 100%。

相关文档：[`dev-standard.md`](dev-standard.md)（开发标准）、[`deploy.md`](deploy.md)（部署）、[`../CONTRIBUTING.md`](../CONTRIBUTING.md)（贡献流程）。
