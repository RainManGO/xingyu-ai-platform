# C6 · Gateway 路由契约（W1-07）

- owner：曹操 + 后羿（W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**
- 落点：`docs/architecture/contracts/gateway.md`；实现：平台 `api` 内置 gateway 模块（`apps/api/src/gateway`）

## 1. 路由

| 路由 | 方法 | 处理 |
|---|---|---|
| `/app/:appKey/*` | 全部（GET/POST/PUT/PATCH/DELETE/OPTIONS/HEAD） | 反代到 `applications.active_deployment_id` 的应用容器；**路径原样转发，不剥前缀**（已发布业务应用；**应用页壳归运行端**，链接从门户进入） |
| `/app/:appKey/internal/*` | 全部 | **网关直接 404**（不透传；内部 tool 只允许平台 `api` 进程直连容器调用） |
| `/app/:appKey`（无尾斜杠） | GET | 302 → `/app/:appKey/` |
| `/dev/*` | GET | 开发端静态应用 `web-dev`（`apps/web-dev`，Vite base `/dev/`，SPA fallback `/dev/index.html`）；由 caddy 直接托管，不经 api（ADR-11） |
| `/portal/*` | GET | 运行端静态应用 `web-portal`（`apps/web-portal`，Vite base `/portal/`，SPA fallback `/portal/index.html`）；由 caddy 直接托管（ADR-11） |
| `/login*` | GET | 登录页 shell 归运行端 `web-portal`：caddy 将 `/login*` 落到 web-portal 的 `index.html`（前端路由 `/login`）；**两端共用单一 `/login`**；登录/退出/CSRF 接口在平台 `api`（`/api/v1/auth/*`） |
| `/` | GET | **302 → `/login`**（ADR-12 修订；原 `/portal/`）：由 Web 登录页按 D-A 落地（已登录调 `/me`：任一 `dev.*` → `/dev/`，否则 `/portal/`；未登录显示登录页）；浏览器与 Electron 桌面壳（加载 `/`）同一入口 |
| `/api/*`、`/healthz`、`/readyz` | 全部 | 平台 `api`（`/api/v1/*` 平台 REST；health/ready 探针） |
| 其他（非上述前缀） | — | 平台 `api` 路由或 404（RFC7807/平台 404） |

> 说明：`/dev` 与 `/portal` 是平台自身前端；业务应用一律在 `/app/:appKey/*` 下（appKey 不会与 `dev`/`portal` 冲突，因路径前缀不同）。`/dev/` 与 `/portal/` 的未登录 HTML 请求 → 302 `/login?next=<原路径>`（见 §2）。**无服务端路径门禁**：`/dev/*`、`/portal/*` 均返回静态壳，权限在应用内判定（NoAccess 空态 + 返回可用端）。**Electron 桌面壳（ADR-12）**：不新增路由、不改网关/后端；壳只加载平台同源 URL（启动 `/` → 302 `/login`，按 D-A 落地），Cookie/CSRF/应用访问与浏览器完全一致；壳内权限判断为零，外链交系统浏览器/邮件/电话。

**路径与 base path**：应用容器以 `APP_BASE_PATH=/app/<appKey>` 提供静态资源（`dist/web`，history fallback 到 `index.html`，API/资源路径除外）、API（`/app/<appKey>/api/*`）、health（`/healthz`）。

**上游解析**

1. 查 `applications`（按 `key` + 当前租户）：不存在 → 404 `not_found`。
2. `active_deployment_id` 为空 / 应用 `offline` → 503 `app_unavailable`（HTML 请求返回维护页；API/`Accept: application/json` 返回 RFC7807 JSON，C7）。
3. 活跃部署的容器解析：缓存 TTL ≤ 2s；收到 `pg_notify('app_active_changed', appKey)` 立即失效；缓存按 `tenantId+appKey`。
4. 容器不可达（连接失败/超时）→ 502/504 映射为 503 `app_unavailable`（不泄露上游细节）；写日志含 `requestId`。

## 2. 认证 / 头 / CSRF / 响应

| 项 | 规则 |
|---|---|
| 会话 | Cookie 会话（`xingyu_session`，HttpOnly/Secure/SameSite=Lax，**Path=/ 同源共享**）；网关校验；`/dev/*`、`/portal/*`、`/api/*`、`/app/*` 同源，无跨域 Cookie/CORS |
| HTML / 静态未登录 | `/dev/*`、`/portal/*` 或任何 HTML 请求未登录 → 302 → `/login?next=<原路径>`；`next` 必须是相对路径（以 `/` 开头且不以 `//` 开头，防开放重定向），否则丢弃回默认落地页 |
| 登录落地（D-A） | `next` 合法 → 回跳原目标 URL；否则有任一 `dev.*` 权限（developer / requester / platform_admin）→ `/dev/`；仅具**任一业务权限**（非 `dev.*` / `app.*` / `platform.*` 前缀的权限码，示例 `trip.request.*`；种子角色 employee / approver）→ `/portal/`；兼岗默认 `/dev/`，可切换。**已登录访问 `/login`（含 `/` → 302 `/login`）**：调 `/me` 后按同一规则直接落地（不再显示登录表单）；壳启动不带 `next` 走默认落地 |
| 两端切换入口（D-C） | 开发端右上「进入门户」具**任一业务权限**（非 `dev.*` / `app.*` / `platform.*` 前缀的权限码，示例 `trip.request.*`）可见；运行端菜单底部「开发工作台」仅具 `dev.*` 权限可见；按 `GET /api/v1/me` 的 `permissions` 显隐；单击跳转对应路径，**不换会话、不二次登录**；无权限访问另一端 → 通用无权限空态 + 返回可用端链接（**不返回 404**；无服务端路径门禁；`/portal/*` 需任一业务权限，否则 NoAccess，Q-01） |
| 登录页归属 | `/login` 页面归运行端 `web-portal`（caddy `/login*` → web-portal index）；登录/退出/CSRF 接口在平台 `api`（`/api/v1/auth/*`）；登录成功 `Set-Cookie` 于同源（Cookie/CSRF 零改动），退出 `POST /api/v1/auth/logout` 后回 `/login` |
| API（`/app/:appKey/api/*` 或 `Accept: application/json`）未登录 | 401 `unauthorized`（RFC7807） |
| 写方法 CSRF | 网关校验 `X-CSRF-Token` 与 session 绑定；失败 → 403 `csrf_failed`；应用不重复校验 |
| 入站头 | **剥离全部 `X-Xingyu-*`**（大小写不敏感）与平台凭据头（`Cookie`、`Authorization`），再附加 C2 签名头（`Tenant-Id/User-Id/Permissions/Roles/Request-Id/Timestamp/Signature`，普通请求不带 `Confirmation-Id`） |
| 其它转发头 | 保留 `Content-Type`、`Accept`、`Content-Length`/`Transfer-Encoding`；**剥离 `Cookie`（平台会话 `xingyu_session` 不转发）与 `Authorization`（平台会话/令牌不转发）**；剥离 hop-by-hop（`Connection`、`Keep-Alive`、`Proxy-*`、`Upgrade`、`TE`、`Trailer`）与 `X-Forwarded-*` 中不可信值（由网关重写 `X-Forwarded-For`/`Proto`） |
| 请求体 | 流式透传（含 `multipart/form-data`，F32 附件上传）；单请求体上限 `GATEWAY_MAX_BODY_MB=20`，超限 → 413 `file_too_large` |
| 响应 | 透传状态码/头/体（去掉 hop-by-hop）；不缓存 API 响应；静态资源可加 `Cache-Control`（由应用给） |
| 超时 | 代理连接 `5s`；响应 `30s`（tool 内部调用 `5s` 另见 C2）；变更请求（POST/PUT/PATCH/DELETE）不自动重试 |
| 请求 ID | 网关生成 `X-Xingyu-Request-Id`（若无入站 `X-Request-Id` 可继承并记录），响应头回写 `X-Request-Id` |
| 审计 | 网关不写业务审计（应用/SDK 同事务写）；记录访问日志（`requestId`、`tenantId`、`userId`、`appKey`、`method`、`path`、`status`、`durationMs`，不记敏感体） |

## 3. 内部 tool 调用路径（平台 → 应用，不经外部网关）

`api` 的 action executor → 直连容器 `POST http://<container>:<port>/app/<appKey>/internal/tools/<capabilityKey>`（内部网络 `xingyu-apps`），带 C2 签名头 + `X-Xingyu-Confirmation-Id` + 请求体 `{ params, confirmationId }`；超时 5s；响应按 C2 §3。

## 4. 缓存与并发

- 路由缓存：`Map<tenantId:appKey, { containerIp, port, deploymentId, expiresAt }>`；`expiresAt = min(now+2000ms)`；`pg_notify` 监听为 best-effort 加速，**不依赖**它才能正确（2s TTL 兜底）。
- 切流原子性（D2）：`applications.active_deployment_id` 单事务更新 + 同事务写 `app_deployments` 状态 + 能力注册 + `pg_notify`；网关任一时刻只会解析到旧或新容器的完整地址（不出现半新半旧）。
- 容器重启/DNS：容器 IP 通过 `docker inspect`/label 查询（部署时把 `container_id`+`ip` 写 `app_deployments.runtime` 或运行时查询 cache）；容器不存在 → 503。

## 5. 错误响应格式

- HTML 请求（`Accept: text/html` 且非 `/api/*`）：503 返回平台维护页（`应用不可用，请稍后重试`，含 `requestId`）；404 返回平台 404 页。
- 其他：RFC 7807（C7），`code ∈ { not_found, unauthorized, csrf_failed, app_unavailable, file_too_large }`，响应头 `Content-Type: application/problem+json`。

## 6. 验收（W2 集成测试）

1. `/app/trip-request/api/trips` 未登录 → 401；浏览器路径未登录 → 302 `/login?next=...`。
2. 无写 CSRF → 403 `csrf_failed`。
3. 客户端传 `X-Xingyu-Permissions: *` → 应用收到的头为网关重写后的签名头，伪造无效。
4. `/app/trip-request/internal/tools/trip.request.approve` 外部访问 → 404。
5. 无活跃部署 → 503 `app_unavailable`（JSON 与 HTML 两种）。
6. 活跃部署切换后 ≤2s（或 `pg_notify` 触发即时）新请求命中新容器。
7. 客户端断开/上游超时 → 503 `app_unavailable`，不重试写请求。
8. 应用收到的请求不含 `Cookie` 与 `Authorization`（网关剥离；应用只依赖 C2 签名头）；写请求的 CSRF 校验只在网关做。
9. `/` → 302 `/login`；已登录访问 `/login` 按 `/me` 落地（`dev.*` → `/dev/`，否则 `/portal/`）；`/dev/any/deep` 返回 web-dev 的 `index.html`，`/portal/any/deep` 返回 web-portal 的 `index.html`（SPA fallback）。
10. 同源登录态：`/login` 登录后同一 Cookie 访问 `/dev/`、`/portal/`、`/api/v1/me` 均有效；`/dev/` 与 `/portal/` 切换不触发重新登录。
11. `next=https://evil.example` 或 `next=//evil.example` 被丢弃（回默认落地页）；`next=/portal/some/path` 登录后回跳原路径；按权限落地（仅具任一业务权限 → `/portal/`，有 `dev.*` → `/dev/`）。
12. 无权限访问另一端页面 → 前端无权限空态 + 返回可用端链接（HTTP 页面 200 壳，API 403 `forbidden`）：无 `dev.*` 访问 `/dev/*`，或仅 `dev.*` / 无业务权限访问 `/portal/*` → NoAccess（Q-01）。
13. Electron 桌面壳（ADR-12，W4 验收）：加载 `/` → 302 `/login` 按 D-A 落地；同一会话访问 `/dev/`、`/portal/`、`/app/trip-request/`、`/api/v1/me` 正常；写操作 CSRF 正常；无桌面端专属后端路由（C6/C7/C2 零 diff）。
