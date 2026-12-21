# 更新日志（CHANGELOG）

本文件记录星宇AI 开发平台的重要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

> 当前状态：开发中（W2 · 基座身份 / 对话开发 / 规约 / 应用清单；W1-16 runner 骨架 + worker/outbox 接入 + 7 服务 Compose + 视觉走查 / 前端 API 对接 / 桌面 5xx 错误页已随 PR #165 合并 `a51f7c2`），尚未发布首个可运行版本。首个版本将从 `0.1.0` 起。

## [Unreleased]

### Added

- **文档基线**
  - `docs/prd.md` v1.3（唯一需求基线，含 E1–E21）
  - `docs/architecture.md` v1.0.1（2026-12-21 W1-10 定稿冻结；v1.0.1 契约变更 C7-2026-12-21-01：门户 execute body `{ confirmationId, comment? }`、§8.4 五态字段说明；C8-2026-12-21-01：`action_confirmations` 增 `params` / `summary`；架构决策、数据模型、接口契约、安全架构、6 周计划）
  - `docs/development.md` 最终稿（目录与环境、后端 / 前端 / 桌面端开发详解、测试与验收对照、W1 issue 映射）
- **开源与交付文档（OS1–OS7 初版）**
  - `LICENSE`（MIT）
  - `README.md`（定位、五段闭环、快速开始、技术栈、文档地图、路线图）
  - `CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`CHANGELOG.md`
  - `docs/deploy.md`（部署与运维）、`docs/dev-standard.md`（开发标准）、`docs/capability-guide.md`（能力接入）、`docs/faq.md`（常见问题）
- **W2 产品 / 文档草案（大乔，2026-12-21）**
  - `docs/acceptance-trip-request.md`：出差申请单端到端验收用例清单（71 条新增 + 31 条引用；映射 E1–E21、PRD §5.3 / §5.4、W3 / W4 门禁；含 L-02 审批授权 TRIP-07）
  - `docs/copy-guide.md`：用户可见文案规范（22 错误码中文文案 + 下一步建议、字段级模板、门户五态、空态 / 登录 / 状态徽标、禁用词）
  - `docs/demo-data.md`：演示数据与重置说明（OS3；3 账号 / 2 部门 / 24 权限码 / 5 角色 / 7 能力 / 出差申请书签 / 与 W1-22 对齐清单）
  - `docs/w3-gate-record-template.md`：W3 门禁演练验收记录表模板（W3 末门禁 6 条 → 用例 / 判定证据 / 缺陷登记 / 结论签字）
  - `docs/user-guide.md`：用户指南（公开文档 A；登录与落地、运行端门户五态与确认框、出差申请、开发端 G1 → 部署分阶段、待办 / 通知 / 文件、权限白话、桌面端、术语小抄）
  - `docs/architecture-overview.md`：架构总览导读（公开文档 B；五段闭环 → 7 服务拓扑、核心概念速查 / 术语表并入、门户请求生命周期、数据与隔离、版本链与护栏、推荐阅读顺序、ADR-01..12 索引）
  - `docs/contributor-guide.md`：贡献者上手指引（公开文档 C；能贡献什么、10 分钟本地跑起来（最终态 3 步 + 当前进度如实标注）、仓库地图、开发工作流与 CI 5 job、契约驱动、测试 L0–L8、常见坑、第一个 PR 清单）
  - `docs/w1-10-review-record.md`：W1-10 契约评审记录（模板 + 大乔签字意见：C1–C8 / W1-04 / ADR-10..12 逐项结论、遗留项、跨对象一致性问题）
  - `docs/w2-doc-coverage.md`：W2 功能 → 文档对照与缺口清单（草稿）
- **W2 第一批实现（2026-12-21，PR #164 / `e4ee537`）**
  - 后端与数据：C4 手写迁移（建表 / RLS 与 GRANT / pgboss schema）、种子 `apps/api/prisma/seed.ts` + `demo:reset`、认证 / 会话 / CSRF、开发会话、文件上传下载、队列 outbox、健康检查与 C7 错误过滤器；CI `quality` 接真迁移与 `REQUIRE_*` 强制开关
  - 生成与 SDK：`@xingyu/app-sdk`、`packages/generator-core`、`templates/app-base`（含 critical / business 测试）；当前实际模板版本 `0.1.0+sha256.7f55b01f6e3a`（固定 2 文件 fixture 仍为 `0.1.0+sha256.a4d54d27d0f1`）
  - 前端与桌面端：`apps/web-dev` / `apps/web-portal` 登录落地、门户五态与只读页、`PageRenderer` 契约对齐；`apps/desktop` 壳增量（地址页 / 错误页 / 导航与安全基线）
- **W3 第二批（2026-12-21，后羿后端 `5c873e4` + 复审修复 `acc4126` + 鲁班前端 `602deff`，PR #167 合并 `3a2bddd` / head `458ade5`；CI 实测待回填）**
  - 门户五态与动作确认真实 API：`POST /api/v1/portal/route`（body `{ utterance }` 1–500 字；别名快路径 → LLM 选候选（2s 超时）→ 词法降级 / 菜单兜底；五态 `navigate` / `confirm_action` / `clarify` / `denied` / `fallback`，denied 统一文案不泄露能力名；route 只写确认单 + `portal.route` 审计，含 `candidate_keys` / `chosen_key` / `route_kind` / `confidence` / `model` / `latency_ms` / `degraded` / `utterance_hash` / `utterance_length`）、`GET /api/v1/portal/menu`、`POST /api/v1/portal/actions/prepare`、`POST /api/v1/portal/actions/execute`、`POST /api/v1/portal/actions/confirmations/:id/cancel`；每请求实时重查 DB 权限与能力状态
  - R-7 execute `comment` 实装：`Idempotency-Key` 必填（`[A-Za-z0-9_.:-]{1,128}`）；`comment` trim 后 ≤500 字（超长 422 `validation_failed`，field `comment` code `max_length`），按 `stateMachine.transitions[].commentField` 写入内部 tool `params` 且不入 `params_hash`；`commentRequired` 缺 / 空白 → 422 `validation_failed`（code `required`）且不核销确认单（释放幂等占位）；`comment` 计入请求 hash（同 key 同 body 24h 重放原响应，同 key 不同 body 409 `conflict`）；prepare 对 `params` 中出现 `commentField`（如 `approvalComment`）→ 422 `validation_failed`（field `commentField` code `invalid`），execute 带 `comment` 写入 tool `params[commentField]`、不带时 tool `params` 无该字段（Q-5）；他人确认单 / 不存在 404 `not_found`；已使用 → 409 `invalid_transition`，过期（或校验时发现过期即置 `expired`）→ 409 `invalid_transition`；成功同事务置 `used` + `used_at`、写 `action.execute` 审计（含 `confirmationId` / `capabilityKey` / `commentProvided` / 可选 `upstreamAuditId`）并缓存响应 24h；`cancel` 未使用 / 已过期幂等 200 `{ ok: true }`、已使用 409 `invalid_transition`；**偏差**：`cancel` 不写审计事件（C8 §5 无 cancel 事件）
  - 门户限流（Q-1，`acc4126`）：`POST /api/v1/portal/route` 与 `POST /api/v1/portal/actions/execute` 进程内每用户（`tenantId:userId`）60s 滑动窗口；env `PORTAL_RATE_LIMIT_PER_MIN`（默认 20）/ `PORTAL_ACTION_RATE_LIMIT_PER_MIN`（默认 30，空 / 非法 / ≤0 回落默认），已补 `.env.example`（只列变量名）并由 compose `api` 透传；鉴权后、业务 / LLM / DB 写之前判定，超限 429 `rate_limited`（`application/problem+json`）；execute 幂等重放也计 1 次；进程内 Map 不淘汰空闲 key（W2 多实例再优化）；`prepare` / `cancel` 暂未限流（记 W2 待办）
  - 迁移 `20261221000200_action_confirmation_params`（只加列）：`action_confirmations` 增 `params jsonb NOT NULL DEFAULT '{}'`、`summary text NOT NULL DEFAULT ''`；execute 从服务端存值读取 params、不接受客户端改参（校验 `params_hash`）
  - OpenAPI 与类型：根命令 `pnpm gen:types`（`apps/api/src/scripts/dump-openapi.ts` 离线导出 → `openapi-typescript` 生成 `packages/api-types/src/openapi.d.ts`，不依赖运行中服务）；`GET /api/openapi.json` 实装（非 production 公开 200；production 需平台管理员会话：无 / 无效会话 401 `unauthorized`、非管理员 403 `forbidden`，`OPENAPI_ENABLED` 不绕过）；CI `quality` 增 `pnpm gen:types` + `git diff --exit-code -- packages/api-types/src/openapi.d.ts` 无 diff 检查
  - 管理只读端点（契约 §7.11 路径，R-8）：`GET /api/v1/admin/audit/events`（`platform.audit.read`；`actorId` / `eventType` / 游标分页；旧 `/api/v1/admin/audit-events` 已移除 404）、`GET /api/v1/admin/dev/sessions`（`platform.audit.read`，只读全租户）、`GET /api/v1/app-deployments/:id`（`app.deploy`；返回 `DeploymentLogs { deploymentId, items, truncated }`，日志 ≤1MB 截断 + 脱敏；`/api/v1/apps/:key/deployments/:id/logs` 仅兼容别名）、`GET /api/v1/admin/todos`（登录 + 本人 + 按待办类型过滤权限）、`GET /api/v1/admin/files`（登录 + 可访问文件规则，复用 `files.listAccessible`）、`/api/v1/admin/{users,roles,permissions,capabilities}`（只读；`platform.identity.manage` / `platform.capability.write`）、`/api/v1/apps`、`/apps/:key`、`/apps/:key/deployments`（`app.deploy`）；审计参数与部署日志脱敏（`admin/redact.ts`）
  - outbox 防重投（R-6）：三张源表 stale 扫描加 `NOT EXISTS (pgboss.job 同 name + singleton_key 且 state ∈ created/retry/active/completed)`；job 表 schema 自动探测（`resolveJobRelation`，兼容 `pgboss*` schema）
  - runner 加固（R-1..R-3）：`buildDockerRunArgs` 要求 `network` 必填（`none` 或 `xingyu-*`）、默认 `--user 1001:1001`；docker run 镜像白名单 `ghcr.io/<ORG>/xingyu-app-{builder|runtime|sandbox-test}:<tag>`（`ORG` 默认 `RainManGO`）与 `postgres:17`；`--pull never`；`FORBIDDEN_ENV_KEYS` 扩展（+ `ADMIN_DATABASE_URL` / `TEST_DATABASE_URL` / `SEED_TEST_DATABASE_URL` / `POSTGRES_PASSWORD` / `COOKIE_SECRET`，并按后缀拦 `*_MASTER_SECRET` / `*_API_KEY`，例外 `GATEWAY_HMAC_SECRET`）
  - compose：`api` 增 `user: 1000:1000`、挂 `xingyu-data:/data/files` + `FILE_DATA_DIR=/data/files`、透传 `LLM_ENABLED` / `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` / `LLM_TIMEOUT_MS`（与 worker 同写法，Q-2）与 `PORTAL_RATE_LIMIT_PER_MIN` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN`；`migrate` 增 `user: 1000:1000`
  - 前端（`602deff`）：`web-dev` 会话详情 404 →「会话不存在」错误态、不再回退 MOCK（MOCK 仅显式 `VITE_SESSION_MOCK=true`）；管理只读页全部接真实 API（`ADMIN_ENDPOINTS`：admin users / roles / permissions / capabilities / audit/events / todos / files、apps、apps/:key、apps/:key/deployments、app-deployments/:id、admin/dev/sessions；新增 `AdminRolesPage`；原「11 条待补端点」占位移除）；`web-portal` 确认弹窗提交前校验 `comment`（必填缺失 / trim 后 >500 字拦截，不提交不核销）、409 / 429 失败文案、`aria-live` 无障碍；`api-types` 增 `DeploymentLogs` 并重新生成 `openapi.d.ts`；门户默认 `PORTAL_MOCK_DEFAULT`（`VITE_PORTAL_MOCK !== 'false'`）仍为 MOCK，可页内切换真实接口（route / menu / execute / cancel 已对接）
  - 测试（后羿 / PM 本地口径，PR #167 合并 `3a2bddd`，CI 实测待回填）：`apps/api/test/` 12 files / 169 用例（`w3.integration.spec.ts` 19、`portal-unit.spec.ts` 19、`queue.integration.spec.ts` 16、`runner-docker.spec.ts` 50、`runner.spec.ts` 16、`rls.integration.spec.ts` 10、`queue.spec.ts` 10、`errors.spec.ts` 9、`auth-files.spec.ts` 6、`api.integration.spec.ts` 5、`seed.spec.ts` 5、`seed.integration.spec.ts` 4）；`web-dev` 4 files / 21（新增 `adminEndpoints.test.ts` 4、`SessionDetailPage.test.ts` +2）、`web-portal` 3 files / 24（`PortalHome.test.ts` +6）、`ui` 3 files / 53、`desktop` 40（本地实跑 40/40）
  - W2 待办 / 缺口（详见 `docs/development.md` §9.12）：Q-3 R-6 残余（completed job 7 天清理后重投、`NOT EXISTS` 未排除 `failed`）、Q-4 `LLM_API_KEY` 空值语义待定、Q-6 execute 并发双调上游（可选 `pg_try_advisory_lock` 加固）；记录项：idempotency key 作用域 `(tenant_id, key)` 不区分用户与重放属主校验、admin users `username` 实际为 email、`AdminDeploymentDto` 暴露内部 `logsRef`、`openapi.json` 生产管理员口径、`files.listAccessible` 含 archived 行；门户 `prepare` / `cancel` 限流与进程内限流 Map 淘汰
- **W2 第二批 + PR #165（2026-12-21，合并 `a51f7c2`：W1-16 runner + worker/outbox + 视觉走查 / 前端 API 对接 / 桌面 5xx / QA）**
  - `apps/api/src/runner.ts`（`node dist/runner.js`，`RUNNER_ROLE=sandbox|deploy`）+ `apps/api/src/runner/{service,docker,reconcile}.ts`（队列 claim / 条件更新幂等 / docker 参数白名单 / 启动与定时对账；`scripts/write-runner-shim.mjs` 生成 `dist/runner.js`；M-1..M-6 已修）
  - `apps/api/src/worker.ts`（`node dist/worker.js`，F-01）：`startPgBoss` + 幂等 `ensureQueues` + `startOutboxDispatcher` 默认 5s（`WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED`）、`dev.plan.generate` 消费占位 `stubPlanGenerate`（不改状态、TODO W2）、清理 / 对账占位（TODO W2）；缺 `DATABASE_URL` 退出 1，SIGINT/SIGTERM 优雅停止；`apps/api/src/queue/invalid-payload-audit.ts`（非法 payload 写 `dev.step.failed` 审计、reason `internal_error`，worker 与两 runner 共用 `onInvalidPayload` hook）；`queue/outbox-dispatcher.ts` 扫描短事务用 `app.is_system` 解 FORCE RLS；compose `worker` 改 `node dist/worker.js`（`user: 1000:1000`、`LLM_*` 注入、去 `SESSION_SECRET`、无 `GATEWAY_MASTER_SECRET` / `MIGRATE_DATABASE_URL`、不挂 `docker.sock`、仅 `xingyu-net`）；`scripts/write-runner-shim.mjs` 同时生成 `dist/worker.js`
  - 前端（PR #165）：`packages/api-types` 真实 DTO（MeResponse / LoginResponse / DevSession / FileObject / Page 等）+ C8 管理端 DTO + 门户契约类型（route `utterance`、五态 `type`、`ConfirmExecuteRequest.comment?`、幂等走 `Idempotency-Key` 头）；`apps/web-dev` 会话列表 / 详情接真实 `/api/v1/dev/sessions`（详情 404 回退占位）、管理端只读页标注 11 条待补端点（文案对齐 §7.11）；W2 视觉走查对齐（A1Star 星群线稿、TableColumn.align、money 列右对齐、errorText 白名单、G1→G5 步骤条、ReadOnlyTableCard 6 页、门户 429 / Esc / 确认弹窗倒计时）；门户 route / execute / confirmations 仍走 `VITE_PORTAL_MOCK`（后端未实现）；`web-dev` / `web-portal` vitest 将 `@xingyu/ui` 解析到源码，修复 fresh checkout 单测
  - 桌面端（PR #165）：主框架 HTTP 5xx 经 `webRequest.onCompleted` 落本地 `/error`（仅主框架 / 当前 origin / 当前窗口；4xx 与子资源不改）；`state.test.mjs` +6，`node:test` 34 通过
  - 桌面打包（`77f7bcb`）：独立 workflow `.github/workflows/desktop-package.yml`（`Desktop Package`；`workflow_dispatch` / tag `desktop-v*` / main 路径触发；macos-latest `dist:mac` + windows-latest `dist:win`；`CSC_IDENTITY_AUTO_DISCOVERY=false`；artifact 保留 30 天）；`apps/desktop/scripts/check-artifact.mjs` 断言 `app.asar` 仅含 `out/**` + `package.json` 且无源码 / `.env` / source map / 密钥；`extraResources` 打包 `desktop-512.png`；`artifact.test.mjs` +6（desktop 合计 40 用例，本地实跑 40/40）；`ci.yml` 的 `desktop-package` 骨架 job 保留；tag 挂 Release 为 W3 后期项
  - QA（PR #165）：`scripts/qa/acceptance.sh` 一条命令验收脚本、`scripts/qa/e2e.sh` + `e2e-critical-api.mjs` 可执行 e2e 草稿、`docs/qa/{w2-acceptance-report,w1-26-acceptance-report,w2-test-plan,w2-e2e-cases,ci-negative-gates,queue-outbox-gaps}.md`
  - 测试：`apps/api/test/runner.spec.ts`（16 用例）、`runner-docker.spec.ts`（37 用例）、`queue.spec.ts` +5 / `queue.integration.spec.ts` +10 用例（api 合计 117）；`apps/api/test/` 共 10 个 spec；PR #165 合并 `a51f7c2` run `50773955897` 全绿，合并后计数 api 10 files/117、desktop 34、app-sdk 21、generator-core 27、ui 53、web-dev 15、web-portal 18（0 skip）
  - `docker/compose.yml` 扩为 **7 服务**（+ `sandbox-runner` / `deploy-runner`，复用 `xingyu/api:w1` 镜像、`node dist/runner.js`；卷 `xingyu-data`；内部网络 `xingyu-apps`；postgres / api 加入 `xingyu-apps`），`.env.example` 增 `RUNNER_ROLE` / `RUNNER_RECONCILE_INTERVAL_MS` / `RUNNER_RECONCILE_DISABLED`
  - 说明：Caddy 未加 `request_body` 限额，请求体上限由 Fastify 全局 `GATEWAY_MAX_BODY_MB`（默认 20MB）承担
- **品牌资源（Logo A1，2026-12-21 定稿）**
  - `assets/brand/`：图标 / 横向组合 / favicon / 桌面图标（SVG / PNG / ICO）与使用规范 `assets/brand/README.md`

### Changed

- 基线更新：PRD → 974 行 / 189,418 字节 / md5 `40ea8cb27c39b91ea7d26cbeb53b175c`（F1 密码哈希记 Node 内置 scrypt P1 偏差；E21 附件超限状态码：非法类型 422 `validation_failed`、单文件超限 413 `file_too_large`、附件数量 / 租户配额超限 422 `quota_exceeded`）；架构 → v1.0.1（2026-12-21，2037 行 / 232,317 字节 / md5 `df864d0b0a6947b5262f2f89a6add44f`；契约变更 C7-2026-12-21-01、C8-2026-12-21-01，见下条）；开发文档 → 最终稿（DG-01..DG-13 全部关闭，Logo A1 图标段）。
- **契约变更 C7-2026-12-21-01 / 架构 v1.0.1（2026-12-21，PM 裁决方案 a，PR #165 R-7 / R-9）**：`POST /api/v1/portal/actions/execute` body 定为 `{ confirmationId, comment? }`；`comment` trim 后 ≤500 字（超长 → 422 `validation_failed`，field `comment` code `max_length`），按 ModuleSpec `stateMachine.transitions[].commentField` 映射写入内部 tool `params`（C6 §3 内部 tool body 不变），**不参与 `params_hash`**；`commentRequired: true`（如 reject）缺 / 空白 → 422 `validation_failed`（field `comment` code `required`），不消耗确认单；未声明 `commentField` 时忽略 `comment`；`comment` 计入 `Idempotency-Key` body 比较（同 key 不同 `comment` → 409 `conflict`）；除 `comment` 外不接受客户端改参。架构 §8.4 五态 `confirm_action` 写清 `params` / `summary` / `expiresAt` 必填、`capabilityName?` / `commentRequired?` 为可选说明字段；C7 §3 / §5 变更记录同步（`docs/architecture/contracts/errors.md`，不涉及 C6 / C2 内部 tool 协议）。
- **契约变更 C8-2026-12-21-01 / 架构 v1.0.1 补记（2026-12-21，曹操 `663585c`）**：`docs/architecture/contracts/data-model.md` §2.8 `action_confirmations` 增列 `params jsonb not null default '{}'`、`summary text not null default ''`（§6 第 10 条 + §7 变更记录）；prepare 写入 `params`（与 `params_hash` 自洽）与 `summary`，execute 从 `params` 读取调 tool、客户端 body 仅 `confirmationId` + 可选 `comment`（C7 §3）；对应迁移 `20261221000200_action_confirmation_params`；架构 §10.5 同步。基线：data-model 201 行 / 22,804 字节 / md5 `609aec6c2949d04df00afcbb7eaa2a68`；architecture 2037 行 / 232,317 字节 / md5 `df864d0b0a6947b5262f2f89a6add44f`（原 `63522b3a…` 过时）。

### Fixed

- fresh checkout 单测失败：`web-dev` / `web-portal` 的 `vitest.config.ts` 将 `@xingyu/ui` 解析到源码（CI 在 build 前跑 test，`packages/ui/dist` 尚不存在）；`121a263`
- 管理端只读页待补端点文案对齐 §7.11（部署详情 / 审计事件路径）；`689c796`

### Security

- 文档明确：密钥不入库（`.env` 不提交、`.env.example` 只列变量名）；模型 API 为使用者自配（BYO key）；安全漏洞走 `SECURITY.md` 私密报告渠道。

### 尚未包含（开发中）

- 仍需 W3–W6 合入：F17 AI 对话开发、F18 方案、F21 review、F22 沙箱测试、F23 报告、F16 部署 / 回滚 / 下线（deploy-runner 实际构建 / 部署 handler）、sandbox-runner 实际执行 handler、网关 `/app/:appKey/*`、门户前端真实接口联调（`VITE_PORTAL_MOCK` 默认仍开）、`scripts/quickstart.sh`、`tests/e2e/`、`eval/portal_golden.jsonl`、`.github/ISSUE_TEMPLATE/`、`PULL_REQUEST_TEMPLATE.md`；`docker compose up -d` 尚未实跑（7 服务 compose 已落库；Caddy 未加 `request_body` 限额，由 Fastify 全局 20MB 承担）。已落库：W1 monorepo 骨架、契约与 ADR、`.env.example`、CI；W2 第一批（迁移与 RLS / 认证会话 / 文件 / 种子与 `demo:reset` / 队列 outbox / app-sdk / generator-core / templates/app-base / 两端前端 / 桌面端增量）；W2 第二批（W1-16 runner 骨架 + worker/outbox 接入 + 7 服务 compose + `RUNNER_*` / `WORKER_OUTBOX_*` env + 前端真实 DTO / API 对接与视觉走查 + 桌面 5xx 错误页 + `docs/qa/` 验收报告与脚本，PR #165 合并 `a51f7c2`；worker 的 `dev.plan.generate` 执行器与清理 / 对账 / 备份任务仍为占位）。W3 第二批（`5c873e4` + `acc4126` / `602deff`，PR #167 合并 `3a2bddd`；CI 实测待回填）：门户五态与动作确认真实 API（route / menu / prepare / execute / cancel，R-7 comment、prepare 拒 `params[commentField]`、幂等 24h、`cancel` 无审计事件偏差）、门户 / 动作限流（Q-1）、管理只读端点（§7.11 路径：audit/events、admin/dev/sessions、app-deployments/:id、admin/todos|files、apps 系）、迁移 `20261221000200_action_confirmation_params`、`pnpm gen:types` + CI 无 diff 检查、`GET /api/openapi.json`（生产需管理员会话）、R-1..R-3 runner 加固、compose api 挂 `xingyu-data:/data/files` + 透传 `LLM_*`（Q-2）+ api/migrate `user: 1000:1000`；前端管理只读页全接真实 API、门户 execute comment 校验（门户默认仍 `VITE_PORTAL_MOCK`，可切真实接口）。
- 首个可运行版本发布时再补 `0.1.0` 条目与日期。
