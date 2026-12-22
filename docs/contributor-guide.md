# 贡献者上手指引（contributor-guide）

> 状态：**W2 初版（v0.7，2026-12-22；v0.7 对齐 C3/C7/C8-2026-12-22-01：权限码 25、平台表 30、模型配置管理与 F17 对话开发最小入口；并含 W3 第二批与 C8-2026-12-21-01 基线、PR #167 Q-1/Q-2/Q-5 修复）**（大乔；公开文档 C）。这是一份 **walkthrough**：带你从 clone 到第一个 PR。流程与强制规则见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)，编码规范见 [`dev-standard.md`](dev-standard.md)，实现详解见 [`development.md`](development.md)，全局见 [`architecture-overview.md`](architecture-overview.md)。
> 诚实声明：平台处于 W2 开发中，文中的「最终态」与「当前进度」分开写；**不写未实现的功能**。核对时间 2026-12-21。

## 1. 你能贡献什么

| 类型 | 例子 | P1 开发期 |
|---|---|---|
| 文档与文案 | 错别字、示例修正、空态 / 错误文案对照 `docs/copy-guide.md`、FAQ 条目 | 欢迎 |
| 契约测试向量 | C2 签名向量、C3 `content_hash` 向量、C5 `report.json` 样例、边界输入 | 欢迎 |
| Bug 与复现用例 | 带最小复现步骤 / 期望 vs 实际 / 版本信息；越权与安全问题走私密渠道（[`SECURITY.md`](../SECURITY.md)） | 欢迎 |
| 门户 golden set | `eval/portal_golden.jsonl` 的话语样本与期望五态（≥20 条离线集） | 欢迎（文件 W2–W5 落） |
| 模板与生成器修复 | `templates/app-base`、`packages/generator-core` 的缺陷修复与小改进 | 欢迎，先开 issue |
| 前端小修 | 空态、可访问性、样式细节（不改路由与权限口径） | 欢迎 |
| 契约 / 数据模型 / 权限码变更 | C1–C8、30+1+2 表、25 权限码、22 错误码 | **先开 issue 讨论**，不接受静默修改 |
| P1 非目标功能 | RAG、向量召回、K8s、SSO、对象存储实现、桌面端签名 / 自动更新等 | 暂不接，见 [`README.md`](../README.md) 路线图 |

## 2. 10 分钟本地跑起来

### 2.1 前提

- 运行平台：Linux + Docker Compose v2（`docker compose version` ≥ 2.20）；主机最低 **4C / 8GB / 40GB SSD**（macOS 可用 Docker Desktop 做本地开发）。
- 参与开发：Node.js **22** + pnpm **9**（`corepack enable` 即可，`packageManager` 锁定 `pnpm@9.15.9`）。

### 2.2 最终态：3 步（对齐 `README.md` 与 `architecture.md` §12.5）

```bash
git clone https://github.com/RainManGO/xingyu-ai-platform.git && cd xingyu-ai-platform
cp .env.example .env          # 可填 LLM_BASE_URL / LLM_MODEL / LLM_API_KEY；留空则门户走降级、F18 走模板
docker compose up -d          # postgres → migrate（一次性 + 种子）→ api / worker / runners → caddy
```

浏览器打开 **http://localhost:8080** → 302 `/login` → 用 demo 账号登录（测试数据，账号说明见 [`demo-data.md`](demo-data.md)）。

### 2.3 当前进度（2026-12-21 核对，别踩空）

**已落库**

- W1 基线：monorepo 骨架与 workspace、文档基线（PRD v1.3、`architecture.md` v1.0.1、`development.md`）、W1-10 契约评审定稿（2026-12-21，C1–C8 + W1-04 + ADR-10 冻结；见 [`architecture/W1-10-signoff.md`](architecture/W1-10-signoff.md)）、OS1–OS8 文档、`.env.example`、`docker/`（`compose.yml`、`Caddyfile`、`Dockerfile.api`、`init-db.sql`）、`.github/workflows/ci.yml`、`assets/brand/`；
- **W2 第一批（PR #164，CI 绿）**：
  - `apps/api`：C4 手写迁移 3 个（`prisma/migrations/`：建表 / RLS 索引与 GRANT / pgboss schema）、`prisma/seed.ts` + `scripts/demo-reset.ts`（根 `pnpm demo:reset`）、认证 / 会话 / CSRF（`auth/`）、开发会话（`dev-sessions/`）、文件上传下载（`files/`）、队列 outbox（`queue/`）、健康检查、C7 错误过滤器；`test/` 8 个 spec（含 `rls.integration.spec.ts`、`seed.integration.spec.ts`、`queue.integration.spec.ts` 等）；
  - `packages/app-sdk`：headers / context / audit / notify / todo / migrate 等实现与单测；
  - `packages/generator-core`：hash / schema / validate-spec / render / artifact-validator / alias / cli；
  - `templates/app-base`：基础应用（api / web / gateway guard / health）与 `tests/critical/api-guard.test.ts`、`tests/business/health.test.ts`；
  - 前端：`apps/web-dev`（`/dev/*` 首页、会话详情、管理只读页）；`apps/web-portal`（`/login`、门户首页五态、只读页）；`packages/ui` 的 `PageRenderer` 契约对齐 + 单测；
  - 桌面端：`apps/desktop` 壳增量（地址页 / 错误页 / 导航与安全基线）与 3 个测试文件；
  - 脚本与 CI：`scripts/template-version.mjs`、`build-template-images.sh`、`offline-images.sh`、`verify-offline-build.sh`；`ci.yml` 的 `quality` 接真迁移（`prisma migrate deploy` ×2）与 `REQUIRE_RLS_TESTS / REQUIRE_QUEUE_TESTS / REQUIRE_APP_SDK_TESTS / REQUIRE_SEED_TESTS / REQUIRE_API_TESTS=1`。
- **W2 第二批（2026-12-21，PR #165 合并 `a51f7c2`）**：
  - `apps/api` W1-16 runner 骨架：`src/runner.ts`（`node dist/runner.js`，`RUNNER_ROLE=sandbox|deploy`）+ `src/runner/{service,docker,reconcile}.ts`（队列 claim / 条件更新幂等 / docker 参数白名单 / 启动与定时对账；`scripts/write-runner-shim.mjs` 生成 `dist/runner.js`）；新增 `test/runner.spec.ts`（16 用例）、`test/runner-docker.spec.ts`（37 用例），`apps/api/test/` 共 10 个 spec；
  - worker / outbox：`src/worker.ts`（`node dist/worker.js`；outbox 定时扫描默认 5s、`dev.plan.generate` 消费占位 `stubPlanGenerate`、清理 / 对账占位 TODO W2；缺 `DATABASE_URL` 退出 1）；`src/queue/invalid-payload-audit.ts`（非法 payload 写 `dev.step.failed` 审计、reason `internal_error`，worker 与两 runner 共用；`boss.ts` 增 `onInvalidPayload` hook）；`scripts/write-runner-shim.mjs` 同时生成 `dist/runner.js` 与 `dist/worker.js`；`queue.spec` +5、`queue.integration` +10 用例（api 合计 117）；
  - `docker/compose.yml` 扩为 **7 服务**（+ `sandbox-runner` / `deploy-runner`；卷 `xingyu-data`；内部网络 `xingyu-apps`；`worker` 改 `node dist/worker.js`、`user: 1000:1000`、LLM_* 注入、去 `SESSION_SECRET`、无 `GATEWAY_MASTER_SECRET` / `MIGRATE_DATABASE_URL`、不挂 docker.sock、仅 `xingyu-net`），`.env.example` 增 `RUNNER_ROLE` / `RUNNER_RECONCILE_INTERVAL_MS` / `RUNNER_RECONCILE_DISABLED` 与 `WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED`；
  - 前端与视觉走查（PR #165）：`packages/api-types` 真实 DTO + C8 管理端 DTO + 门户契约类型；`web-dev` 会话列表 / 详情接真实 `/api/v1/dev/sessions`（详情 404 回退占位）、管理端只读页标注 11 条待补端点；W2 视觉走查对齐（A1Star、TableColumn.align、money 右对齐、errorText 白名单、G1→G5 步骤条、ReadOnlyTableCard 6 页、门户 429 / Esc / 确认弹窗倒计时）；门户 route / execute / confirmations 仍走 `VITE_PORTAL_MOCK`；测试 ui 53 / web-dev 15 / web-portal 18；
  - 桌面端（PR #165 + `77f7bcb`）：主框架 HTTP 5xx 落本地 `/error`；两平台未签名打包独立 workflow `.github/workflows/desktop-package.yml`（`Desktop Package`；`workflow_dispatch` / tag `desktop-v*` / main 路径触发；macos-latest `dist:mac` + windows-latest `dist:win`；`CSC_IDENTITY_AUTO_DISCOVERY=false`）、`apps/desktop/scripts/check-artifact.mjs` 断言 `app.asar` 仅含 `out/**` + `package.json`、`extraResources` 打包 `desktop-512.png`；`ci.yml` 的 `desktop-package` 骨架 job 保留；`node:test` 40 通过（含 `artifact.test.mjs` 6）；
  - QA 与文档（PR #165）：`scripts/qa/acceptance.sh`、可执行 e2e 草稿、`docs/qa/` 验收报告与测试计划；架构 v1.0.1 + 契约变更 C7-2026-12-21-01（门户 execute body `{ confirmationId, comment? }`，`comment` 按 ModuleSpec `commentField` 写入 tool `params`、不入 `params_hash`、`commentRequired` 校验、计入幂等 body 比较）。
- **W3 第二批（2026-12-21，后羿 `5c873e4` + `acc4126` + 鲁班 `602deff`，PR #167 合并 `3a2bddd` / head `458ade5`；CI 实测待回填）**：
  - 后端门户：`apps/api/src/portal/` 实装 `POST /api/v1/portal/route`（五态 `navigate|confirm_action|clarify|denied|fallback`）、`GET /api/v1/portal/menu`、`POST /api/v1/portal/actions/prepare|execute`、`POST /api/v1/portal/actions/confirmations/:id/cancel`；R-7 `execute` body `{ confirmationId, comment? }`（trim ≤500、`commentField` 映射、不入 `params_hash`、计入幂等 body hash、`commentRequired` 422 不核销；prepare 对 `params[commentField]` 报 422 `validation_failed` field `commentField` code `invalid`，execute 带 comment 才映射、不带则无该字段（Q-5）；同 key 同 body 24h 重放、不同 body 409；他人确认单 404；过期 409；cancel 已过期幂等 200、不写审计事件——C8 §5 无 cancel 事件，记偏差）；门户限流 Q-1：route / execute 进程内每用户（`tenantId:userId`）60s 滑窗，env `PORTAL_RATE_LIMIT_PER_MIN` 默认 20 / `PORTAL_ACTION_RATE_LIMIT_PER_MIN` 默认 30，超限 429 `rate_limited`，execute 幂等重放也计数；
  - 管理只读端点（契约 §7.11）：`GET /api/v1/admin/{users,roles,permissions,capabilities,audit/events,dev/sessions,todos,files}`、`GET /api/v1/apps`、`/apps/:key`、`/apps/:key/deployments`、`GET /api/v1/app-deployments/:id`（`DeploymentLogs { deploymentId, items, truncated }`，≤1MB 截断 + 脱敏；`/apps/:key/deployments/:id/logs` 仅兼容别名）；旧 `/api/v1/admin/audit-events` 已移除 404；outbox stale 扫描加 `NOT EXISTS` 防重投（R-6）；
  - 迁移 `20261221000200_action_confirmation_params`（`action_confirmations` + `params jsonb` / `summary text`；平台迁移 4 个；契约 C8-2026-12-21-01 已登记）；`GET /api/openapi.json`（非生产公开；生产需平台管理员会话，`OPENAPI_ENABLED` 不绕过）；根 `pnpm gen:types` 导出并生成 `packages/api-types/src/openapi.d.ts`，CI `quality` 增 `git diff --exit-code` 无 diff 检查；
  - runner 加固 R-1..R-3（`--network` 必填 `none|xingyu-*`、默认 `--user 1001:1001`、镜像白名单 `ghcr.io/<ORG>/xingyu-app-{builder|runtime|sandbox-test}:<tag>` + `postgres:17`、`--pull never`、`FORBIDDEN_ENV_KEYS` 扩展含 `*_MASTER_SECRET` / `*_API_KEY` 后缀，例外 `GATEWAY_HMAC_SECRET`）；compose `api` / `migrate` 增 `user: 1000:1000`，`api` 挂 `xingyu-data:/data/files` + `FILE_DATA_DIR=/data/files`、透传 `LLM_*`（Q-2）与两个 `PORTAL_*` 限流 env；
  - 前端（`602deff`）：`web-dev` 会话详情 404 错误态「会话不存在」、不再回退 MOCK（仅 `VITE_SESSION_MOCK=true` 显式开启）；管理只读页全部接真实 API（新增 `/admin/roles`；原 11 条待补端点占位移除）；`web-portal` 确认弹窗 `comment` 必填 / ≤500 校验与 409 / 429 文案、`aria-live`；`api-types` 增 `DeploymentLogs` 并重新生成 `openapi.d.ts`；门户默认仍 `VITE_PORTAL_MOCK`（`VITE_PORTAL_MOCK !== 'false'`），可页内切真实接口；测试 api 12 files / 169（`w3.integration` 19、`portal-unit` 19、`queue.integration` 16、`runner-docker` 50、`rls` 10、`api.integration` 5、`seed.integration` 4 等）、web-dev 4 files / 21、web-portal 3 files / 24、ui 53、desktop 40（本地口径，CI 实测待回填）。
- 契约与 ADR：C1–C8 + W1-04 已定稿冻结（W1-10，2026-12-21；契约变更 2 条：C7-2026-12-21-01、C8-2026-12-21-01，架构 v1.0.1），ADR-01..12 已落（ADR-10 已采纳）。

**尚未完成（不要当成已有功能）**

- `docker compose up -d` **尚未实跑验证**：`docker/compose.yml` 现为 **7 服务**（postgres / migrate / api / worker / sandbox-runner / deploy-runner / caddy；网络 `xingyu-net` + internal `xingyu-apps`；卷 `xingyu-data`），仅做过 `docker compose config` 语法校验；两个 runner 目前是骨架（队列 claim / 条件更新 / 对账 / docker 参数白名单），实际构建 / 部署 / 沙箱执行 handler 待 W3–W6 落库；worker 目前是 W2 骨架（outbox 5s 扫描 + `dev.plan.generate` 占位 stub，不改状态；清理 / 对账 / 备份任务未实现）；Caddy 未加 `request_body` 限额（由 Fastify 全局 `GATEWAY_MAX_BODY_MB=20` 承担）；`scripts/quickstart.sh` 未落库；
- 业务功能未全量：F17 AI 对话开发、F18 方案、F21 review、F22 沙箱测试、F23 报告、F16 部署 / 回滚 / 下线、网关 `/app/:appKey/*` 签名与反代联调、门户五态真实路由联调、通知 / 待办页；`eval/`、`tests/e2e/` 仍为空；`ci.yml` 的 `desktop-package` 骨架 job 仅 typecheck + build + 图标检查，两平台打包 workflow（`.github/workflows/desktop-package.yml`）已落库但未实跑、双平台打包验收按 ADR-12 W3–W4；门户五态 / 动作确认后端已实装，前端默认仍 `VITE_PORTAL_MOCK`（可页内切真实接口，未做端到端联调）；管理只读页已接真实 API（compose 未实跑）；门户 golden set 与 `tests/e2e/` 未落。

**现在就能跑的**（W2 第一批；部分集成测试需本地 PostgreSQL，无 PG 时集成 spec 显式 skip，CI 设 `REQUIRE_*=1` 强制真跑）：

```bash
corepack enable && pnpm install
pnpm -r lint
pnpm -r typecheck
pnpm -r test
pnpm -r build
pnpm --filter @xingyu/desktop build
pnpm gen:types                      # 导出 OpenAPI 并生成 packages/api-types/src/openapi.d.ts（CI 校验无 diff）
node scripts/template-version.mjs   # 当前实际模板版本：0.1.0+sha256.7f55b01f6e3a
```

> 完整平台可运行目标在 W3（最小闭环）；按 3 步跑起的那一刻起，本节的「尚未完成」会随之更新。

## 3. 仓库地图：我想改 X → 去哪个目录

| 我想改 / 我想看 | 目录 / 文件 | 现状（2026-12-21） |
|---|---|---|
| 平台 REST、网关、护栏、鉴权、worker、runner | `apps/api/src/`（`main.ts`、`bootstrap.ts`、`app.module.ts`、`health.controller.ts`、`auth/`、`dev-sessions/`、`files/`、`queue/`、`portal/`、`admin/`、`capability/`、`openapi.ts`、`worker.ts`、`runner.ts` + `runner/`、`common/`） | W3 第二批：门户五态 / 动作确认、管理只读端点（§7.11）、`GET /api/openapi.json`；worker 入口（`node dist/worker.js`、outbox 5s 扫描 + `NOT EXISTS` 防重投）；runner 骨架 + 加固 R-1..R-3（`RUNNER_ROLE=sandbox\|deploy`）；网关 / 护栏 / 部署执行 handler 待后续 |
| 数据模型 / 枚举 / 索引 | `apps/api/prisma/schema.prisma`；迁移、RLS 在 `apps/api/prisma/migrations/` | schema 已落；4 个手写迁移（建表 / RLS + GRANT / pgboss / `action_confirmation_params`）已落 |
| 后端测试 | `apps/api/test/`（`errors.spec.ts`、`auth-files.spec.ts`、`queue*.spec.ts`、`rls.integration.spec.ts`、`seed*.spec.ts`、`api.integration.spec.ts`、`runner.spec.ts`、`runner-docker.spec.ts`、`portal-unit.spec.ts`、`w3.integration.spec.ts`） | 已落 12 个 spec / 169 用例（`w3.integration` 19、`portal-unit` 19、`queue.integration` 16、`runner-docker` 50、`rls` 10、`api.integration` 5、`seed.integration` 4 等；W3 第二批 PR #167 本地口径，CI 实测待回填；PR #165 基线 10 / 117） |
| 开发端前端（`/dev/*`） | `apps/web-dev/src/`（`App.tsx`、`Layout.tsx`、`api/client.ts`、`pages/{HomePage,SessionDetailPage,AdminPages,AdminRolesPage}.tsx`） | W3 第二批：会话详情 404 错误态「会话不存在」（MOCK 仅 `VITE_SESSION_MOCK=true`）；管理只读页全部接真实 API（`ADMIN_ENDPOINTS`，新增 `/admin/roles`）；测试 4 files / 21；对话开发联调待后续 |
| 运行端前端（`/portal/*`、`/login*`） | `apps/web-portal/src/`（`App.tsx`、`api/client.ts`、`pages/{LoginPage,PortalHome,PortalPages}.tsx`、`api/portalMock.ts`） | W3 第二批：门户首页五态 / 确认弹窗（`comment` 必填缺失 / >500 拦截、409 / 429 失败文案、`aria-live`）；默认 `PORTAL_MOCK_DEFAULT`（`VITE_PORTAL_MOCK !== 'false'`）仍为 MOCK，可页内切换真实接口；测试 3 files / 24 |
| 共享组件 / 页面渲染器 | `packages/ui/src/`（`PageRenderer.tsx`、`components.tsx`、`permissions.ts`、`cn.ts`） | W2：PageRenderer 契约对齐 + 视觉走查（A1Star / Table align / money 右对齐 / 错误文案白名单）+ 单测 3 files / 53 |
| 前端 API 类型 | `packages/api-types/src/`（`index.ts`、`openapi.d.ts`） | `src/index.ts` 真实 DTO + 管理端 DTO + 门户契约类型（`ConfirmExecuteRequest.comment?`、`DeploymentLogs`）；`openapi.d.ts` 已由根 `pnpm gen:types` 生成，CI 校验无 diff |
| 桌面端（Electron 壳） | `apps/desktop/src/`（`main/`、`preload/`）、`apps/desktop/README.md`、`electron-builder.yml`、`scripts/check-artifact.mjs` | W2 壳增量 + 主框架 5xx 落本地 `/error`；`node:test` 40 通过；两平台未签名打包 workflow `.github/workflows/desktop-package.yml` 已落库（未实跑）；双平台验收留 W4 |
| 应用 SDK `@xingyu/app-sdk` | `packages/app-sdk/` | W2 第一批已落（headers / context / audit / notify / todo / migrate 等） |
| 代码生成器（F20） | `packages/generator-core/` | W2 第一批已落（hash / validate-spec / render / artifact-validator / alias / cli） |
| 应用模板 | `templates/app-base/` | W2 第一批已落（基础应用 + critical / business 测试） |
| Compose、镜像、Caddy、初始化 SQL | `docker/`（`compose.yml`、`Caddyfile`、`Dockerfile.api`、`init-db.sql`、`www/`） | 7 服务已落（含 `sandbox-runner` / `deploy-runner`；`xingyu-data` 卷 + internal `xingyu-apps` 网络；`api` / `migrate` `user: 1000:1000`，`api` 挂 `xingyu-data:/data/files` + `FILE_DATA_DIR=/data/files`），未实跑；Caddy 未加 `request_body` 限额（Fastify 全局 20MB 承担） |
| 契约 C1–C8 与示例 | `docs/architecture/contracts/`（`examples/`） | 已落（W1-10 定稿冻结 2026-12-21；C7-2026-12-21-01、C8-2026-12-21-01 变更 2 条，架构 v1.0.1） |
| ADR | `docs/architecture/adr/` | ADR-01..12 已落（ADR-10 已采纳） |
| 产品 / 架构 / 开发基线 | `docs/prd.md`、`docs/architecture.md`、`docs/development.md` | 已落，**不要手改**，走变更流程 |
| 用户文档与公开文档 | `README.md`、`docs/{deploy,dev-standard,capability-guide,faq,user-guide,architecture-overview,contributor-guide,copy-guide,demo-data,acceptance-trip-request,w3-gate-record-template}.md`、`CHANGELOG.md` | 已落 |
| 脚本（quickstart / demo-reset / 离线镜像） | `scripts/`（`template-version.mjs`、`build-template-images.sh`、`offline-images.sh`、`verify-offline-build.sh`、`fixtures/`）；`demo:reset` 在 `apps/api/scripts/demo-reset.ts` | 除 `quickstart.sh` 外已落 |
| 端到端测试 | `tests/e2e/` | 空（W2–W5 落） |
| 门户 golden set | `eval/portal_golden.jsonl` | 未落 |
| CI | `.github/workflows/ci.yml` | 5 个 job；`quality` 已接真迁移、`REQUIRE_*=1` 强制开关与 `pnpm gen:types` 无 diff 检查 |
| 品牌资源 | `assets/brand/` | 已落（Logo A1 定稿） |

目录边界规则见 [`dev-standard.md`](dev-standard.md) §2：平台不出现业务特例（零业务硬编码），业务字段 / 能力 / 权限由清单与规约驱动。

## 4. 开发工作流

```text
issue（描述 / 复现 / 期望） → 分支 feat/<short> 或 fix/<short> → 本地改 → pnpm -r lint / typecheck / test / build
  → git commit -s（DCO Signed-off-by） → PR 到 main → CI 5 个 job 全绿 → 1–2 名维护者 review → 合并
```

**提交前本地四条**（与 CI `quality` 对齐）：

```bash
pnpm -r lint
pnpm -r typecheck
pnpm -r test
pnpm -r build
```

常用单包命令：

| 命令 | 作用 |
|---|---|
| `pnpm --filter @xingyu/api dev` | 本地起 api（`tsx watch src/main.ts`） |
| `pnpm --filter @xingyu/api test` | 跑 Vitest（`apps/api/test/`） |
| `pnpm --filter @xingyu/api typecheck` | `tsc --noEmit` |
| `pnpm --filter @xingyu/api prisma:validate` | 校验 `prisma/schema.prisma` |
| `pnpm --filter @xingyu/desktop typecheck` / `build` / `dev` | 桌面端壳（打包 `dist:mac` / `dist:win` 见 `apps/desktop/README.md`；`verify:artifact` 校验 `release/` 下 `app.asar`） |

**CI 的 5 个 job**（`.github/workflows/ci.yml`，push / PR 触发；`desktop-package` 可手动触发）；桌面两平台打包另由独立 workflow `.github/workflows/desktop-package.yml`（`Desktop Package`，`workflow_dispatch` / tag `desktop-v*` / main 路径触发）执行：

| job | 检查 | 备注 |
|---|---|---|
| `dco` | 每个 PR commit 必须有 `Signed-off-by: 名字 <邮箱>` | 用 `git commit -s`；仅 PR 触发 |
| `secrets` | gitleaks 扫描密钥泄露 | 不提交 `.env`、真实口令、模型 key |
| `licenses` | 生产依赖许可证白名单 | 见 §7 许可证 |
| `quality` | `pnpm -r lint` → `typecheck` → `init-db.sql` + `prisma migrate deploy` ×2 + Q14 夹具 / seed 测试库 → `pnpm gen:types` + `git diff --exit-code -- packages/api-types/src/openapi.d.ts` → `test`（`REQUIRE_*=1` 强制真跑）→ `build` | 起 `postgres:17` service；W3 第二批本地口径 api 12 files / 169、web-dev 21、web-portal 24、ui 53、desktop 40（PR #167 已合并，CI 实测待回填；PR #165 CI 基线：api 117 / desktop 34 / ui 53 / web-dev 15 / web-portal 18，0 skip） |
| `desktop-package` | `@xingyu/desktop` typecheck + build + 图标检查 | 骨架 job 保留；两平台打包见 `.github/workflows/desktop-package.yml`（macos-latest `dist:mac` + windows-latest `dist:win`，`CSC_IDENTITY_AUTO_DISCOVERY=false`，`check-artifact.mjs` 断言 `app.asar`，artifact 30 天） |

**提交规范**：每个 commit 带 `Signed-off-by`（DCO）；提交信息说清「为什么」；涉及行为 / API / 契约的改动必须同步文档与 `CHANGELOG.md`（[`CONTRIBUTING.md`](../CONTRIBUTING.md) §7）。

**评审**：PR 需 1–2 名维护者通过；触及契约、权限码、数据模型、迁移、护栏、网关的改动，还需对应 owner（见契约 README 表格）与 PM 确认。

## 5. 契约驱动：先读契约，再写代码

契约目录 [`docs/architecture/contracts/`](architecture/contracts/README.md) 是 W1 冻结对象，W2 起的实现依据：

| 契约 | 管什么 |
|---|---|
| **C1** `app-manifest.md` | `xingyu.app.json`、`capability-manifest.json` schema 与校验 |
| **C2** `gateway-app-sdk.md` | 网关签名头、每应用派生密钥、`@xingyu/app-sdk`、内部 tool 协议 |
| **C3** `module-spec.md` / `design-plan.md` / `permissions-roles.md` | ModuleSpec、DesignPlan、`content_hash`、25 权限码 + 5 角色种子（含 `platform.model.manage`） |
| **C4** `migrations-rls.md` | 每应用 schema / 角色、迁移约定、RLS GUC、GRANT |
| **C5** `jobs-and-images.md` | 队列 payload、`report.json`、9 失败枚举、`templateVersion`、容器与目录 |
| **C6** `gateway.md` | 路由表、认证 / CSRF / 响应头 / 缓存 / 错误 / 验收 |
| **C7** `errors.md` | RFC 7807、22 错误码、游标分页、`Idempotency-Key`、OpenAPI |
| **C8** `data-model.md` | 30 平台表（含 #30 `model_configs`）+ 1 视图 + 2 应用表、字段、枚举、索引、事件名 |
| **W1-04** `wireframe-dsl.md` | 4 类固定页面、7 块白名单、`PageRenderer` 约定 |

**改行为 / 改契约的流程**：

1. 先读对应契约与 `examples/`（正 / 反样例就是测试向量）；
2. 改动前开 issue，说明动机、影响面（前端 / 后端 / 生成器 / 测试 / 文档）；
3. 契约变更必须在契约文件顶部「变更记录」追加行（日期 / 条款 / 原因 / 影响方）并知会 PM；冻结后不静默修改；
4. 同步更新实现 + 把契约样例转成单测 + 更新 `docs/` 相关文档 + `CHANGELOG.md` `[Unreleased]`；
5. 文档冲突时以 [`prd.md`](prd.md)（唯一需求基线）为准，其次 `architecture.md` 与契约。

已冻结的硬口径（改动需特别评审）：25 个权限码与 5 个角色种子、22 个错误码与 HTTP 状态、30+1+2 数据表口径（C3/C8-2026-12-22-01）、9 种沙箱失败原因 + `skipped`、网关签名串与派生密钥编码、`content_hash` 规则。

## 6. 测试怎么写

测试分层 L0–L8（对齐 `development.md` §9 与 `dev-standard.md` §9）：

| 层 | 内容 | 工具 / 位置 | 何时跑 |
|---|---|---|---|
| **L0 静态** | lint、typecheck、build、许可证白名单、gitleaks、DCO | CI `quality` / `licenses` / `secrets` / `dco` | 每个 PR |
| **L1 单元** | 纯函数：错误码、哈希、签名、生成器规则、权限判定 | Vitest（node）；如 `apps/api/test/errors.spec.ts` | 每个 PR |
| **L2 集成 / DB + RLS** | 真 PostgreSQL 17；RLS 策略、GUC 上下文、迁移 | Vitest + `pg`；`apps/api/test/rls.integration.spec.ts`；本地 `TEST_DATABASE_URL` | 每个 PR（CI postgres service）；W2 起 `REQUIRE_RLS_TESTS=1` 强制真跑 |
| **L3 API 关键用例** | P1-M 的 8 条关键 API 用例（护栏、越权、幂等、状态机等，见 `development.md` §9.2） | Vitest + Fastify `inject` | 每个 PR（W2 起） |
| **L4 沙箱 E2E** | 关键用例 + 业务用例在一次性隔离容器组跑通并出 `report.json` | `sandbox-runner`（骨架 W2 已落；执行 handler W3–W6） | CI / W3 门禁 |
| **L5 UI 冒烟** | 1–2 条：登录落地 + 门户首页 | Playwright | W2–W3 起 |
| **L6 门户 golden set** | ≥20 条离线语句 → 期望五态（含 denied 不泄露、降级） | `eval/portal_golden.jsonl` | 改门户 pipeline 必跑 |
| **L7 桌面端** | 2 平台 × 10 条验收项（窗口 / 外链 / 加载 / 图标等） | CI `desktop-package` + 人工清单 | W4 门禁 |
| **L8 全链路 / UAT** | 全链路脚本、`quickstart.sh`、`demo:reset` | `tests/e2e/`、`scripts/` | W3 / W4 门禁与发布前 |

写测试的几条约定：

- **关键 API 用例由模板 / 契约维护，不由 AI 生成**；契约里的正 / 反样例逐条变成单测（契约 README §约定 3）。
- 不能伪装通过：RLS 测试在没有 schema 时显式 `skip`（W1 现状），W2 起 `REQUIRE_RLS_TESTS=1` 时 skip 即失败。
- 本地跑 L1 / L2：`pnpm --filter @xingyu/api test`；需要数据库时设 `TEST_DATABASE_URL`（指向 `xingyu_app` 角色）并保证 `docker/init-db.sql` 已执行。
- 沙箱（L4）目前只有 `sandbox-runner` 骨架（队列 claim / 条件更新 / 对账 / docker 参数白名单），实际沙箱执行 handler 未实现；不要用本机进程「模拟通过」，待 W3–W6 落库后按 `docs/deploy.md` 起 runner。
- 缺陷分级与 SLA：P0 当天 / 触发再砍清单、P1 在 W3 / W4 门禁前、P2 当周、P3 进 W5–W6 缓冲；安全与越权问题一律按 P0。

## 7. 常见坑

| 坑 | 正确做法 | 依据 |
|---|---|---|
| 跨子域 / 独立 API 域 | 单一 origin；`/dev/*`、`/portal/*`、`/login*`、`/api/*`、`/app/:appKey/*` 同域不同路径；Cookie `xingyu_session`（Path=/）同源共享 | `architecture.md` §2.3 / §9.1 |
| 写请求忘带 CSRF | 写方法必须带 `X-CSRF-Token`（与 session 绑定）；失败 403 `csrf_failed` | C6 |
| base path 写死 `/` | 开发端资源与路由基于 `/dev/`，运行端基于 `/portal/`；`/login*` 归运行端；`/` → 302 `/login` | C6 / ADR-11 |
| `next` 开放重定向 | 只接受 `/` 开头且非 `//` 的相对路径，否则丢弃走默认落地 | C6 / D-A |
| 前端直接渲染任意 HTML / 绕开 `PageRenderer` | 应用页面只用线框 DSL 的 4 类页面 + 7 块白名单，经 `PageRenderer` 渲染；应用回调走 `@xingyu/app-sdk` | W1-04 / C2 |
| 平台代码里出现业务特例（`trip-request`、出差字段、审批逻辑） | **零业务硬编码**：能力、权限、字段、状态机全部由清单 / 规约 / 模板驱动；出差申请只是验收示例 | `dev-standard.md` §2 |
| 相信客户端传来的 `X-Xingyu-*` / `Cookie` / `Authorization` | 网关先剥离（大小写不敏感）再注入签名头；应用侧只验签名头；`/app/:appKey/internal/*` 外部访问一律 404 | C2 / C6 |
| 签名串编码随意 | `canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"`；`appSecret` 为 64 字节 ASCII，**不要 hex 解码**；时间戳 ±60s | C2 / ADR-10 |
| 忘设 RLS 上下文 / 想用超级用户绕过 | 每事务 `set_config('app.tenant_id', …, true)`（local）；`xingyu_app` 是 NOBYPASSRLS；`app.is_system` 只在 `withSystemContext()`；无上下文 fail closed | C4 / `architecture.md` §6.2 |
| 迁移改历史或删列 / 用 DDL 白名单外的语句 | 只许加法迁移 + DDL 白名单；迁移前备份；记录 `app_schema_migrations` | C4 / ADR-02 |
| 自定义错误格式 / 新造错误码 / HTTP 状态乱用 | RFC 7807（`application/problem+json` + `X-Request-Id`）；只用 C7 的 22 个冻结错误码；ZodError → 422 + `errors[]`；用户文案对照 `docs/copy-guide.md` | C7 / `dev-standard.md` §3 |
| 新增 GPL / AGPL 依赖，或随意加包 | 许可证白名单：MIT、Apache-2.0、BSD-2-Clause、BSD-3-Clause、ISC、0BSD、BlueOak-1.0.0、CC0-1.0、Unlicense、Python-2.0、Apache-2.0 WITH LLVM-exception；GPL / AGPL 拒绝；先过 CI `licenses` | `dev-standard.md` §10 |
| 提交 `.env` / 真实口令 / 模型 key，或在日志、审计里打印密钥 | `.env` 不提交；`.env.example` 只列变量名；测试用占位口令；日志 / 审计脱敏 | `SECURITY.md` / `dev-standard.md` §4 |
| 文案写「尽快」「合理」「友好」这类不可验收词 | 按 `docs/copy-guide.md` 与 `docs/user-guide.md` 的口径写具体结果与下一步 | `copy-guide.md` §7 |
| 前端在 `/portal/*` 对只有 `dev.*` 的账号展示空壳 | 以 PRD 为准：仅 `dev.*` / 无业务权限访问 `/portal/*`（含 `/portal/` 与 notifications / todos / files）→ `NoAccess`，不 404 | PRD §5.3 / PM 2026-12-21 裁定 |

完整规范见 [`dev-standard.md`](dev-standard.md)；规则冲突时以 `docs/prd.md` → `docs/architecture.md` + 契约 → `docs/development.md` 的顺序为准。

## 8. 第一个 PR 推荐清单（good first）

| 任务 | 去哪里 | 提示 |
|---|---|---|
| 文案 / 错别字修正 | `docs/`、`README.md`、`packages/ui/src` 里的文案 | 对照 `copy-guide.md` 与 `user-guide.md` 的用词 |
| 补充契约测试向量 | `docs/architecture/contracts/*.md`（先开 issue）或 `apps/api/test/` | 如 C2 签名反例、C3 `content_hash` 边界、C7 错误码映射 |
| 给 `eval/portal_golden.jsonl` 提语句样本 | issue 中贴「语句 → 期望五态」 | 覆盖别名、歧义澄清、无权限 denied、无匹配兜底、模型降级 |
| FAQ / 用户指南补充 | `docs/faq.md`、`docs/user-guide.md` | 写你真实遇到的问题与解决步骤 |
| 空态与可访问性小修 | `apps/web-dev/src/pages/`、`apps/web-portal/src/pages/` | 不改路由与权限口径，配合 `packages/ui` |
| 文档链接与格式检查 | 全仓库 Markdown | 表格未闭合、相对链接失效、中英文空格等 |

参与前请读 [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md)；安全问题不要公开提 Issue，走 [`SECURITY.md`](../SECURITY.md)。

相关文档：[`CONTRIBUTING.md`](../CONTRIBUTING.md) · [`dev-standard.md`](dev-standard.md) · [`development.md`](development.md) · [`architecture-overview.md`](architecture-overview.md) · [`deploy.md`](deploy.md) · [`capability-guide.md`](capability-guide.md) · [`acceptance-trip-request.md`](acceptance-trip-request.md)

## 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W2 初版 v0.1 | 首版贡献者上手指引（提纲 C）：能贡献什么、10 分钟本地跑起来（最终态 3 步 + 当前进度如实标注）、仓库地图、开发工作流（DCO / CI 5 job）、契约驱动、测试 L0–L8、常见坑、第一个 PR 清单 |
| 2026-12-21 | v0.2 | 同步 W2 第一批已落库进度（PR #164）、W1-10 定稿与当前实际模板版本 `0.1.0+sha256.7f55b01f6e3a`；仓库地图现状列更新 |
| 2026-12-21 | v0.3 | W1-16 runner 合入前同步：compose 服务口径 5 → 7（`sandbox-runner` / `deploy-runner`、`xingyu-data` 卷、internal `xingyu-apps` 网络）、apps/api 10 个 spec（runner 16 + runner-docker 37 用例）、`RUNNER_*` env、Caddy 未加 `request_body` 限额注明；架构基线改称 v1.0 |
| 2026-12-21 | v0.4 | worker/outbox 落库同步（8b3c41e）：`worker.ts`（`node dist/worker.js`、outbox 5s、`dev.plan.generate` 占位）、`queue/invalid-payload-audit.ts`、`WORKER_OUTBOX_*` env、compose worker 收紧（`user: 1000:1000`、仅 `xingyu-net`、无 `SESSION_SECRET`）；仓库地图与「尚未完成」同步 |
| 2026-12-21 | v0.5 | 同步 PR #165 合并（`a51f7c2`）：前端真实 DTO / 会话接真实 API / 视觉走查、桌面 5xx、QA 报告与脚本；架构 v1.0.1 + C7-2026-12-21-01（门户 execute body `{ confirmationId, comment? }`）；`77f7bcb` 两平台打包 workflow + `check-artifact` + 桌面测试 40 |
| 2026-12-21 | v0.6 | 同步 W3 第二批（`5c873e4` + `602deff`，随 PR w3-batch2）：门户五态 / 动作确认 / R-7 comment / cancel 偏差、管理只读端点 §7.11、迁移 `action_confirmation_params`、`GET /api/openapi.json`、`pnpm gen:types` + CI 无 diff、runner R-1..R-3、compose api/migrate 用户与文件卷；前端 404 错误态 / 管理页真实 API / 门户 comment 校验；测试计数 api 12/166、web-dev 4/21、web-portal 3/24、ui 53、desktop 40（CI 待跑） |
| 2026-12-21 | v0.6.1 | 补 C8-2026-12-21-01 基线（曹操 `663585c`）：`data-model.md` 201 行 / 22,804 字节 / md5 `609aec6c2949d04df00afcbb7eaa2a68`（§2.8 增 `action_confirmations.params` / `summary`）；`architecture.md` 2037 行 / 232,317 字节 / md5 `df864d0b0a6947b5262f2f89a6add44f`；契约变更 2 条 |
| 2026-12-21 | v0.6.2 | 同步 PR #167 合并 `3a2bddd`（`acc4126`）Q-1 门户限流 / Q-2 compose api 透传 `LLM_*` / Q-5 prepare 拒 `params[commentField]`；测试计数 api 12 files / 169（w3.integration 19、portal-unit 19）；W2 待办 / 缺口见 `docs/development.md` §9.12 |
| 2026-12-22 | v0.7 | 对齐曹操契约补丁 C3/C7/C8-2026-12-22-01 与 PRD v1.4：权限码 24 → 25（`platform.model.manage` 仅 `platform_admin`）、平台表 29 → 30（#30 `model_configs`）、`module_specs.missing_items`；模型配置管理与 F17 最小对话开发（不新增 `SPEC_DRAFT`，`DRAFT` 即对话 + 草稿） |
