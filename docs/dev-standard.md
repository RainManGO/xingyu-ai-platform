# 开发标准（dev-standard）

> 状态：**W1 初版**（2026-12-21，开源交付文档 OS7）。依据 `docs/architecture.md` §2 / §6 / §7 / §10 与 `docs/development.md` §3–§10。与主文档冲突时以架构决策与已冻结契约为准。

## 1. 语言、工具与命名

- **全栈 TypeScript**；`pnpm -r typecheck`（`tsc --noEmit`）必过；ESLint + Prettier。TS `strict` 以仓库 `tsconfig` 为准（W1-10 冻结事项）。
- Node.js 22、pnpm 9（`corepack enable`）；pnpm monorepo：`apps/{api,web-dev,web-portal,desktop}`、`packages/{app-sdk,generator-core,ui,api-types}`、`templates/app-base`。
- **命名**：DTO / ModuleSpec / 应用 API / 渲染器统一 **camelCase**（`startDate`、`estimatedCost`）；DB 列 **snake_case**（`start_date`、`estimated_cost`）；转换集中在应用 Prisma `@map` 层——网关透明代理不改写 body，渲染器只认 spec 字段 key；`FieldDef.key` 允许 camelCase（`^[a-z][a-zA-Z0-9_]{1,40}$`）。`@xingyu/app-sdk` 只提供可选 `camelToSnake` / `snakeToCamel` 辅助。
- 日志：pino + `request_id`（= `X-Request-Id`）。

## 2. 目录边界

- 跨模块**只允许通过导出的 service 接口调用**，禁止直接引用对方 repository / Prisma model（ESLint 目录边界规则）。
- 平台模块（`apps/api`、`apps/worker`、两个 runner、`packages/generator-core`、`packages/app-sdk`、`packages/ui`、`packages/api-types`）**零业务硬编码**：不得出现 `trip.request` / 出差申请专用的权限码判断、状态值、表名、路由、文案或字段。
- 平台只认 ModuleSpec / DesignPlan / capability-manifest 驱动的通用机制（权限码、状态机、字段、能力均由规约注入）；业务示例代码只允许存在于：① `templates/app-base` 生成物；② 示例应用种子 / `examples/`；③ demo 数据；④ 测试用例（关键用例模板、golden set、验收脚本）。
- **业务权限通用判定**：权限码前缀非 `dev.*` / `app.*` / `platform.*` 即业务权限（示例 `trip.request.*` 仅作示例括注）；不得写死示例权限码。
- **第二模块零改平台**：新增第二个业务模块必须零改平台代码即可走通「生成 → 测试 → 部署 → 门户匹配」，这是 P1 验收方向。

## 3. 错误处理与响应

- 统一 **RFC 7807**（`application/problem+json`）：`{ type, title, status, detail, code, requestId, errors? }`；错误码 22 个，见 `docs/architecture/contracts/errors.md`（C7 §2）；全局异常过滤器表驱动测试覆盖全部码。
- 不泄露堆栈 / SQL / 内部路径 / 外部模型原始返回；`internal_error` 只在日志留 `requestId` 细节。
- 权限 / 数据范围类错误按 **404 语义**防资源探测（无权限访问具体资源不暴露存在性）；列表返回空。
- 统一游标分页，`pageSize` 默认 20（C7 §3）；写方法 `Idempotency-Key`，冲突 409 `conflict`。
- 校验：服务端 Zod 为准（前端校验仅体验）；非法输入 400 / 422（按错误码表）。

## 4. 日志、审计与隐私

- 访问日志字段：`requestId / tenantId / userId / appKey / method / path / status / durationMs`；**不记敏感体**；不写密钥 / Cookie / Authorization。
- **审计 append-only**：`audit_events` 业务侧（平台 + `@xingyu/app-sdk` 同事务）写；`xingyu_app` 与 `xingyu_app_<key>` 对 `audit_events` 只能 INSERT / SELECT；参数脱敏；关键操作绑定 `actor_role` 与 artifact 版本 + `content_hash`。
- 隐私：门户输入原文 / 事由原文不落分析表（只存哈希 / 长度）；`dev_messages` 脱敏、保留期 `DEV_MESSAGE_RETENTION_DAYS` 可配；对话原文仅发送至配置的 LLM 端点。
- 文件：`storage_key` 服务端 uuid；展示名 ≤255 字符、去控制字符、拒绝路径分隔 / `..` / NUL；下载强制 `Content-Disposition: attachment` + `nosniff` + `Cache-Control: private, no-store` + 白名单 MIME；归档 / 软删不可下载。

## 5. 数据库与迁移

- **角色**：`xingyu_migrator`（owner，仅 migrate / deploy-runner）；`xingyu_app`（平台 api / worker，`NOBYPASSRLS`、非 owner、无 DDL）；`xingyu_app_<key>`（每应用运行角色，仅本 `app_<key>` schema + 平台白名单最小权限）。既有 `tenants` / `sessions` 核心表不计入表数。
- **表数口径**：30 张平台表（含 `idempotency_keys`、`model_configs` #30，C8-2026-12-22-01）+ 1 视图 `user_directory`（非表）+ 2 张应用自有表（示例 `trip_requests` / `trip_request_events`，建在 `app_<key>` schema）。
- **每应用隔离（Q14）**：每应用一个 schema `app_<key>`（`-` 换 `_`），owner `xingyu_migrator`，`REVOKE ALL ON SCHEMA ... FROM PUBLIC`。
- **RLS**：所有含 `tenant_id` 的表 `ENABLE + FORCE ROW LEVEL SECURITY`；`USING` 与 `WITH CHECK` 两处写租户断言；事务内 `set_config('app.tenant_id', ..., true)`（事务本地生效）；无上下文策略拒绝；`app.is_system` 仅 `withSystemContext` 白名单设置，`withUserContext` 恒不设并断言为空。每事务必设 `tenant_id` / `user_id` / `permissions`。
- **迁移只许加法 + DDL 白名单**：`CREATE TABLE [IF NOT EXISTS]`、`CREATE INDEX [IF NOT EXISTS]`（禁 `CONCURRENTLY`）、`ALTER TABLE ... ADD COLUMN`（nullable 或常量默认）、`ENABLE / FORCE RLS`、`CREATE POLICY`、`GRANT`（仅本应用角色 + 本 schema 对象）、`COMMENT ON`。任何 DML / DROP / ALTER TYPE / 外键 / FUNCTION / TRIGGER / VIEW / EXTENSION / 角色操作 / `DO $$` / 动态 SQL / 事务控制一律拒绝。
- 迁移前 `pg_dump -Fc` 备份（保留最近 3 份，备份失败不迁移）；Prisma 基线 + `prisma validate`；种子与测试数据用独立 schema 或事务回滚隔离，不污染种子。

## 6. 认证、授权与网关边界

- 认证：本地账号（Node 内置 scrypt；P1 偏差记录见 PRD F1，PRD 原写 argon2id）+ Cookie 会话 `xingyu_session`（HttpOnly / Secure / SameSite=Lax / Path=/）；写方法校验 `X-CSRF-Token`，失败 403 `csrf_failed`；未登录 HTML 请求 302 `/login?next=<原路径>`（`next` 必须相对路径，`/` 开头且非 `//`），API 请求 401 `unauthorized`。
- 授权：25 权限码 / 5 角色种子（C3 §3；含 C3-2026-12-22-01 `platform.model.manage`，仅 `platform_admin`）；**每请求从 DB 加载权限**（不做长缓存），撤权立即生效；数据范围由业务规则 + RLS 双重实现；P1 单部门模型（`users.department_id`），不支持跨部门兼职。
- 网关（`/app/:appKey/*`）：先**剥离**客户端传入的 `X-Xingyu-*`（大小写不敏感）、`Cookie`、`Authorization`，再附加平台签发的上下文头并签名；`X-Xingyu-Timestamp` ±60s；应用只接受有效签名请求（`/healthz` 除外），验签必须校验 canonical 首行 == 自身 `appKey`；`/app/:appKey/internal/*` 外部一律 404。
- 派生密钥：`appSecret = lower_hex_hmac_sha256(key = GATEWAY_MASTER_SECRET, msg = "xingyu-gateway-v1:" + appKey)`；`canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"`；`signature = lower_hex_hmac_sha256(key = appSecret, msg = UTF-8(canonical))`；`appSecret` 作 HMAC key 用 64 字符 ASCII 字节（**禁止先 hex 解码**）。
- 密钥边界：`GATEWAY_MASTER_SECRET` 仅 `api` 持有；应用容器只见本应用 `GATEWAY_HMAC_SECRET`；`LLM_API_KEY` 仅 `api` / `worker`；沙箱不注任何平台密钥。

## 7. 确认门、护栏与幂等

- G1 规约确认 / G2 方案确认 / G3 代码 review / G4 测试报告确认由服务端 `DevGuardService` 强制（不只 UI）：未确认方案调 F20 → 409 `guard_plan_not_confirmed`；未过 G3 进测试 → 409 `guard_code_not_reviewed`；未过 G4 部署 → 409 `guard_test_not_confirmed`；产物篡改 → 409 `hash_mismatch` / `stale_report`；每次违反写 `dev.guard.violation` 审计。
- G2 确认前校验 DesignPlan 必填项（字段 / 状态机 / 权限矩阵），`missingItems` 非空标出缺项并禁止确认（422 `validation_failed` 或 409）。
- 确认单（F5）：有效期 **5 分钟**，状态 `pending | used | expired`；平台调用前校验 `confirmationId` 属于当前用户、动作、参数 hash 一致且 `pending` 未过期；建单时把 `params` / `summary` 落库（迁移 `20261221000200_action_confirmation_params`），execute 从服务端存值取参；`comment` 由服务端按 ModuleSpec `commentField` 写入 tool `params`、不入 `params_hash`，**prepare 的 `params` 中出现 `commentField` 一律拒绝**（422 `validation_failed`，field `commentField` code `invalid`，Q-5）；execute 带 `comment` 映射写入、不带则 tool `params` 无该字段；成功（200）后同事务置 `used`，失败不核销可重试至过期；平台**不自动重试** tool 调用（超时 / 网络失败标 `failed`），幂等由业务状态机保证（重复动作 409 `conflict`）；`cancel` 未使用置 `expired`，已过期幂等 200，不写审计事件（C8 §5 无 cancel 事件，记为偏差）。
- 冻结后的方案 / 代码 / 报告不可原地修改，只能新版本 + 重新确认。
- 异步：pg-boss；outbox 补偿；业务写 + audit + notify + todo 同一事务；业务表是事实源。

## 8. 前端与桌面端

- 两个 Web 端 + 一个 Electron 壳（ADR-11 / ADR-12）：`apps/web-dev`（`/dev/*`）、`apps/web-portal`（`/portal/*` + `/login*`）、`apps/desktop`（壳）。同源硬约束：单一 origin，`/dev/*`、`/portal/*`、`/login*`、`/api/*`、`/app/:appKey/*`、`/healthz`、`/readyz` 同域不同路径。
- 路由：`/` → 302 `/login`；无服务端路径门禁（权限由 API 决定）；无权限访问另一端显示 NoAccess 空态 + 返回可用端链接（不 404、不泄露）。
- 前端约定：React 默认转义；**禁 `dangerouslySetInnerHTML`**（`PageRenderer` 禁）；`notice` 仅文本节点；未知块 / 字段走占位 + `validation_failed`，不崩溃、不渲染假数据；`PageRenderer` 只消费线框 DSL（4 类固定页面 + 7 块白名单）。
- 主题：shadcn 黑色简约风；黑 `#09090B` / 白 `#FAFAFA`；品牌资源见 `assets/brand/README.md`。
- 桌面壳安全基线 D-4（缺一不过）：`contextIsolation` / `sandbox: true` / 禁 `nodeIntegration` / 禁 `webviewTag` / `setWindowOpenHandler` deny / 导航 origin 白名单（`will-navigate` / `will-redirect` 事件级拦截非同源）/ 外链 scheme 白名单 `{http, https, mailto, tel}` / 权限请求全拒 / 证书错误默认拒绝 / 壳内置本地页 CSP `default-src 'self'` / 不 `executeJavaScript` / 生产禁 devtools / 单实例锁 / 关闭窗口 = 退出应用（不清会话）/ 退出登录走 Web `/logout` 回 `/login` / 不写 Cookie-token 文件 / 无遥测 / 错误页不回显堆栈。
- 桌面壳不判权限、不记上次端、不做深链；后端零改动。

## 9. 测试分层与质量门禁

| 层 | 范围 | 工具 / 形态 |
|---|---|---|
| L0 静态门禁 | lint / typecheck / test / build / 许可证 / gitleaks（+ DCO） | CI `quality` job；`pnpm -r build` 含 `apps/desktop` |
| L1 单测 | generator-core（C3 schema / hash 向量、C1 manifest、C2 签名向量、C5 payload / report）、app-sdk、api 纯函数 | Vitest（node） |
| L2 集成 / DB + RLS | Prisma 迁移、init-db 角色、RLS 租户 / 跨应用隔离、同事务写入、迁移黑白名单、幂等 | Vitest + 真实 PostgreSQL（Compose），`withUserContext` / `withSystemContext` |
| L3 API 关键用例 | 出差申请单 8 条、护栏直调、幂等 / 并发 | Vitest + supertest / Fastify inject |
| L4 沙箱端到端（F22） | 生成代码在一次性容器组内 build → migrate → start → health → test，`report.json` 判定 | `sandbox-runner`（pg-boss `dev.test.run`），fail closed |
| L5 UI 冒烟 | 1–2 条 Playwright | Playwright + Chromium |
| L6 门户 golden set | ≥20 条（越权 / 歧义 / 写诱导 / 提示注入），五态 + 降级 | 离线评估脚本：top1 ≥90%、recall@5 ≥95%、误跳率 ≤2%、错误执行率 = 0 |
| L7 桌面端两平台 | macOS（arm64 / x64）+ Windows（x64），10 条 × 两平台 | 手动 + `electron-builder` 产物断言 |
| L8 全链路 / UAT | W3 / W4 门禁、内部自测 | `scripts/quickstart.sh` + `demo:reset` |

- 关键用例（权限 / 安全 / 并发 / 幂等）由基座模板固定维护、按规约参数化，**不由 AI 生成**。
- **缺陷分级与 SLA**：P0（数据丢失 / 越权 / 安全破防 / 门禁不过）当天修或触发再砍清单；P1 W3 / W4 门禁前修；P2 本周迭代内；P3 W5–W6 缓冲；安全 / 越权类一律 P0，不留 P1.5。
- CI 全绿口径（OS8）：lint / typecheck / `pnpm gen:types` 无 diff（`packages/api-types/src/openapi.d.ts`）/ test / build + 许可证扫描 + 密钥扫描（`gitleaks`）+ DCO。

## 10. 依赖与许可证

- 依赖许可证白名单：MIT / Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / 0BSD / BlueOak-1.0.0 / CC0-1.0 / Unlicense / Python-2.0 / Apache-2.0 WITH LLVM-exception；**拒绝 GPL / AGPL 进入运行依赖**（CI `licenses` job）。
- P1 不允许生成代码临时加新依赖：依赖预烧进镜像，`templateVersion` 绑定 CodeVersion / TestRun / Deployment。
- 新增运行依赖须说明理由并过许可证扫描；不引入 Redis 等额外中间件（单机 Compose 已够）。

## 11. 提交、PR 与文档基线

- DCO：`git commit -s`；1–2 maintainer review；PR 走 CI（`dco` / `secrets` / `licenses` / `quality` / `desktop-package`）。
- 文档基线：`docs/prd.md` v1.4（唯一需求基线，含 E1–E23，997 行 / 205,863 字节 / md5 `3de3635e…`；E22 模型配置管理 / E23 自然对话开发入口，2026-12-22 增补；对齐 C3/C7/C8-2026-12-22-01）、`docs/architecture.md` v1.0.2（2026-12-22 契约补丁，工作树；契约变更 C7-2026-12-21-01、C8-2026-12-21-01、C3/C7/C8-2026-12-22-01：模型配置管理 + F17 对话开发最小入口；2073 行 / 251,927 字节 / md5 `5bf27682d8381c8e33982d53e8f8dba9` 工作树实测）、`docs/architecture/contracts/data-model.md`（248 行 / 31,150 字节 / md5 `90ea09ed4ee32e3a416db79d05d453d7`）、`docs/development.md` 最终稿（md5 以当前文件为准）；契约为 `docs/architecture/contracts/`（C1–C8 + wireframe-dsl，W1 冻结，契约变更 4 条：C7-2026-12-21-01、C8-2026-12-21-01、C3/C7/C8-2026-12-22-01）。
- 改行为或对外接口时同步更新对应文档与 [`CHANGELOG.md`](../CHANGELOG.md)；术语与口径以已冻结契约为准，发现冲突在 PR / issue 里指出，不各自改口径。
- 部署与运维见 [`deploy.md`](deploy.md)；能力接入见 [`capability-guide.md`](capability-guide.md)。
