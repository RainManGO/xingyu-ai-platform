# 架构总览导读（architecture-overview）

> 状态：**W2 初版（v0.7，2026-12-22；v0.7 对齐曹操契约补丁 C3/C7/C8-2026-12-22-01 与 PRD v1.4：权限码 25（`platform.model.manage`）、平台表 30（`model_configs`）、`module_specs.missing_items`、模型配置管理与 F17 对话开发最小入口）**（大乔；公开文档 B）。面向新读者 / 评审 / 贡献者：**一页看懂全局 + 按图索骥**；不替代 `docs/architecture.md`（唯一架构基线，v1.0.2，2026-12-22 契约补丁，工作树 + 契约变更 C7-2026-12-21-01、C8-2026-12-21-01、C3/C7/C8-2026-12-22-01）与 `docs/architecture/adr/ADR-01..12`。本文与基线不一致时以 `architecture.md` 与契约为准并反馈 PM。
> 术语表不单列，并入本文 §2 核心概念速查。

## 1. 一页图：五段闭环 → 七个 Compose 服务

### 1.1 五段闭环（`architecture.md` §2.2）

```text
① 标准 AI 开发底座 ─► ② AI 对话开发 ─► ③ 一键部署 ─► ④ 发布后能力自动注册 ─► ⑤ 超级门户智能体
   身份·RBAC·RLS·审计      F17–F24           F16           F3（切流同事务）         F4 / F5
   能力注册表·部署         对话→规约→方案     构建→迁移→      DEPLOYED→PUBLISHED      自然语言定位→确认→执行
                           →生成→review      启动→健康→切流   →PORTAL_MATCHABLE       （别名 / 词法 / LLM + 菜单兜底）
                           →测试→报告                                                    │
   ①◄────────────────────── ⑤ 的能力与反馈驱动下一轮开发循环 ──────────────────────────────┘
```

| 段 | 名称 | 操作者 | 功能 | 验收锚点 |
|---|---|---|---|---|
| ① | 标准 AI 开发底座 | 平台管理员 / 创建者 | F1、F3、F6、F7、F9、F0 | 一条命令起平台；登录 / 权限 / RLS / 审计可用；跨租户查询 0 行 |
| ② | AI 对话开发 | 需求方 + 开发者 | F17–F24（+ F0） | 出差申请单从对话 → G1 → G2 → F20 → G3 → F22 → G4 全链路留痕、可退回、绑定版本 |
| ③ | 一键部署 | 有 `app.deploy` 的人（管理员与开发者均含） | F16 + F24 | 仅 G4 后解锁；部署成功可访问；升级 / 回滚可用；失败旧版继续服务 |
| ④ | 发布后能力自动注册 | 系统（切流同一事务） | F16 + F3 | 健康检查通过并切活跃指针即自动发布并注册 page / tool 能力；无二次发布按钮；下线为管理动作 |
| ⑤ | 超级门户智能体 | 业务使用者 | F4、F5 | 五态正确；写操作确认后执行；无权限不泄露；模型故障可走菜单 |

**五条护栏（服务端强制，不只 UI）**：未确认方案（G2）不得生成代码；未通过 review（G3）不得进入测试通过状态；未确认测试报告（G4）不得部署；确认后冻结的产物不可原地修改、只能新版本重新确认；所有确认 / 驳回 / 部署写审计并绑定 artifact 版本与 `content_hash`。

### 1.2 服务拓扑（`architecture.md` §5.1 / §5.2）

```text
用户请求（浏览器 / Electron 桌面壳，同一入口 http://localhost:8080）
  │
  ▼
caddy ── 静态托管 ──► web-dev（/dev/*） · web-portal（/portal/*、/login*）
  │       反代：/api/*、/app/:appKey/*、/login*、/healthz、/readyz、/ → 302 /login
  │
  ├─ /api/v1/* ──► api ──► postgres（public：30 平台表 + pg-boss 队列）
  │                 │
  │                 ├─ /app/:appKey/*（内置网关，签名头）──► 业务应用容器 ──► postgres（app_<key> schema）
  │                 │
  │                 └─ pg-boss 队列 ──► worker（dev.plan.generate / 通知待办 outbox / 清理对账 / 备份）
  │                                  └─► sandbox-runner（dev.test.run ──► 一次性沙箱容器组）
  │
  └─ pg-boss app.deploy ──► deploy-runner（物化→离线构建→迁移→启动→健康→切流→回滚 / 下线）
```

**七个 Compose 服务（最终态）**

| 服务 | 职责 | 网络 / 特权 / 卷 | 关键配置与边界 |
|---|---|---|---|
| `caddy` | 宿主 `8080:80`（HTTPS 可选 `443:443`）；托管 `web-dev/dist`（`/dev/*`）与 `web-portal/dist`（`/portal/*`、`/login*`）；反代 `/api/*`、`/app/*`、`/login*`、`/healthz`、`/readyz`、`/` → 302 `/login`；统一安全响应头（含 CSP 基线） | default；无特权 | 唯一对外入口；只有它发布端口 |
| `api` | 平台 REST `/api/v1/*`；内置 gateway `/app/:appKey/*`；会话 / CSRF；调用内部 tool；门户五态 / 动作确认；管理只读端点；`GET /api/openapi.json`；入队 `dev.plan.generate` 等 | default + `xingyu-apps`；非 root（`user: 1000:1000`）；挂 `xingyu-data:/data/files`（`FILE_DATA_DIR=/data/files`） | `DATABASE_URL`（`xingyu_app`）、`GATEWAY_MASTER_SECRET`（**仅 api 持有**）、`SESSION_SECRET`、`LLM_*` |
| `worker` | 消费 `dev.plan.generate`（F18 异步）；通知 / 待办 outbox 补偿；清理 / 对账；备份任务 | default；非 root；**不挂 docker.sock** | 平台 DB（`xingyu_app`）、`LLM_*` |
| `migrate` | 平台迁移（`prisma migrate deploy`，4 个迁移）+ 角色 / 扩展初始化（`docker/init-db.sql`）；`restart: "no"` 一次性运行 | default；非 root（`user: 1000:1000`） | `MIGRATE_DATABASE_URL` |
| `deploy-runner` | 消费 `app.deploy`：物化 CodeVersion、离线构建、迁移前备份、应用迁移、启动 / 健康检查 / 切流、回滚、下线、清理 | `xingyu-apps` + default；挂 `/var/run/docker.sock`（D4）与 `xingyu-data:/data` | 持 `MIGRATE_DATABASE_URL`；**不持** `GATEWAY_MASTER_SECRET`；部署时把该应用的派生 `appSecret` 注入应用容器 `GATEWAY_HMAC_SECRET` |
| `sandbox-runner` | 消费 `dev.test.run`：一次性隔离容器组（builder / app / test / 临时 PG）、限额、超时、清理、报告解析与判定 | default；挂 `/var/run/docker.sock`、`/data/sandbox`；非 root | 平台 DB（`xingyu_app`）；**不持 LLM key**；每次另建 `--internal` 临时网络，builder `--network none` |
| `postgres` | `postgres:17` + `pg_trgm`（+ pgvector 扩展）；平台 `public` + 应用 schema `app_<key>` + pg-boss schema；RLS | default + `xingyu-apps`；`pgdata` 卷；**不发布宿主端口** | 唯一数据存储；不引入 Redis 等中间件 |

**网络**：`default`（bridge）承载全部平台服务，只有 caddy 对外；`xingyu-apps`（`internal: true`）成员仅 api、deploy-runner、postgres、各业务应用容器；沙箱临时网络 `xingyu-test-<runId>` 每次一建、跑完即删。

> **当前进度（2026-12-21，如实标注）**：仓库 `docker/compose.yml` 已扩为 **7 服务**（`postgres`、`migrate`、`api`、`worker`、`sandbox-runner`、`deploy-runner`、`caddy`；网络 `xingyu-net` + internal `xingyu-apps`；卷 `xingyu-data`；postgres / api 已加入 `xingyu-apps`），仅做过 `docker compose config` 语法校验、**尚未实跑**。两个 runner 目前是 W1-16 骨架（`RUNNER_ROLE=sandbox|deploy`：队列 claim / 条件更新 / 对账 / docker 参数白名单），实际构建 / 部署 / 沙箱执行 handler 在 W3–W6 落库。worker 已落 W2 骨架（`apps/api/src/worker.ts` → `node dist/worker.js`：outbox-dispatcher 定时扫描默认 5s（`WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED`）、`dev.plan.generate` 消费占位 `stubPlanGenerate`（不改状态）、非法 payload 审计 `dev.step.failed`（`queue/invalid-payload-audit.ts`，worker 与两 runner 共用）、清理 / 对账占位 TODO W2；compose worker 仅 `xingyu-net`、`user: 1000:1000`、持 `DATABASE_URL` + `LLM_*`、无 `SESSION_SECRET` / `GATEWAY_MASTER_SECRET` / `MIGRATE_DATABASE_URL`、不挂 `docker.sock`）。Caddy 未加 `request_body` 限额（由 Fastify 全局 `GATEWAY_MAX_BODY_MB=20` 承担）；业务拓扑以 `architecture.md` §5.2 为准。PR #165 已合并（`a51f7c2`，CI 绿）：前端 `api-types` 真实 DTO、web-dev 会话列表 / 详情接真实 `/api/v1/dev/sessions`（详情 404 回退占位）、门户字段按 gateway 契约对齐（当时 route / execute / confirmations 走 `VITE_PORTAL_MOCK`）、W2 视觉走查对齐、桌面主框架 HTTP 5xx 落本地错误页（`node:test` 34 通过）、两平台未签名打包 workflow（`.github/workflows/desktop-package.yml`，`77f7bcb`，未实跑）+ `check-artifact.mjs` 落库、`docs/qa/` 验收报告与脚本落库；架构 v1.0.1 契约变更 C7-2026-12-21-01：门户 execute body `{ confirmationId, comment? }`（`comment` 按 ModuleSpec `commentField` 映射写入 tool `params`，不入 `params_hash`，`commentRequired` 必填校验、≤500 字，计入 `Idempotency-Key` body 比较）。**W3 第二批（2026-12-21，`5c873e4` + `acc4126` + `602deff`，PR #167 合并 `3a2bddd`；CI 实测待回填）**：门户五态 / 动作确认 / `cancel` 真实 API 实装（`portal/`：route 写 `portal.route` 审计 + 确认单，execute 从服务端 `params` 校验 `params_hash`、R-7 `comment` trim ≤500 / `commentField` 映射 / 不入 `params_hash` / 计入幂等 hash、同 key 同 body 24h 重放、不同 body 409、他人 404、过期 409，`cancel` 已过期幂等 200 且不写审计事件——C8 §5 无 cancel 事件，记偏差；prepare 对 `params[commentField]` 报 422 `validation_failed` field `commentField` code `invalid`；route / execute 进程内每用户 60s 滑窗限流 `PORTAL_RATE_LIMIT_PER_MIN` 默认 20 / `PORTAL_ACTION_RATE_LIMIT_PER_MIN` 默认 30，超限 429 `rate_limited`）；管理只读端点 §7.11 实装（`audit/events`、`dev/sessions`、`app-deployments/:id` 含 `DeploymentLogs { deploymentId, items, truncated }`、`todos`、`files`、`/apps` 系，日志 ≤1MB + 脱敏；旧 `admin/audit-events` 移除 404）；`GET /api/openapi.json`（非生产公开；生产需平台管理员会话，`OPENAPI_ENABLED` 不绕过）+ 根 `pnpm gen:types` + CI 无 diff 检查；outbox `NOT EXISTS` 防重投（R-6）；runner R-1..R-3（`--network` 必填、`--user 1001:1001`、镜像白名单、`--pull never`、`FORBIDDEN_ENV_KEYS` 扩展）；compose `api` / `migrate` `user: 1000:1000`、`api` 挂 `xingyu-data:/data/files`（`FILE_DATA_DIR=/data/files`）、透传 `LLM_*`（Q-2）与 `PORTAL_*` 限流 env；前端会话详情 404 错误态、管理只读页接真实 API、门户确认弹窗 `comment` 校验（默认 `PORTAL_MOCK_DEFAULT` 仍 MOCK，可页内切真实接口）；测试 api 12 files / 169、web-dev 4 / 21、web-portal 3 / 24、ui 53、desktop 40（本地口径，CI 实测待回填）。

**启动顺序**：`postgres` → `migrate`（一次性）→ `api` / `worker` / `deploy-runner` / `sandbox-runner` → `caddy` → 首次种子数据（部门 / 用户 / 角色权限 + demo 数据，`prisma/seed.ts` / `demo-reset`）。

## 2. 核心概念速查（合并术语表）

| 术语 | 一句话 | 出处 |
|---|---|---|
| **ModuleSpec（规约）** | 应用的结构化需求：字段（11 种类型）、状态机、权限点、页面、能力；AI 对话产出草稿，人确认（G1）后冻结 | C3 `module-spec.md` |
| **DesignPlan（方案）** | 由规约生成的 ER 图、状态机图、接口清单、权限矩阵、页面线框 + `missingItems`；确认（G2）后冻结 | C3 `design-plan.md` |
| **Capability（能力）** | 应用暴露给门户的功能单元：`page`（页面，`route`）或 `tool`（写操作，`toolPath`，执行前必须确认）；声明在 `capability-manifest.json`，随部署自动注册 | C1 `app-manifest.md` |
| **xingyu.app.json** | 应用清单：`key`、`version`、`templateVersion`、入口（api / web / port）、迁移清单、健康检查、能力清单、权限点 | C1 |
| **CodeVersion** | 一次生成 / 手改 / 重新生成得到的不可变代码版本（文件落 `code_version_files`，含 `parent_code_version_id`、`source`、`diff`、`content_hash`） | C3 / C8 / ADR-03 |
| **TestRun / TestReport** | 一次沙箱测试运行与它产出的报告：通过与失败、覆盖率、失败详情、9 种失败原因 + `skipped`；报告 `content_hash` 绑定代码版本，改代码即 `stale_report` | C5 `jobs-and-images.md` |
| **Deployment** | 一次部署或回滚记录（`pending→building→migrating→starting→healthy / failed / superseded`）；成功即切活跃指针并自动发布 | C5 / C8 / ADR-02 |
| **ActionConfirmation（确认单）** | 门户写操作的一次性凭证：5 分钟有效、绑定 `params_hash`、成功（200）即置 `used`、失败不消费 | C2 / ADR-08 |
| **RLS GUC** | 每个事务用 `set_config('app.tenant_id', …, true)` 注入租户上下文；`app.is_system` 只在 `withSystemContext()` 中为真；无上下文按 fail closed 返回 0 行 | C4 `migrations-rls.md` |
| **templateVersion** | 模板版本（`<semver>+sha256.<12hex>`，如当前实际 `0.1.0+sha256.7f55b01f6e3a`，随模板变化；固定 2 文件 fixture 为 `0.1.0+sha256.a4d54d27d0f1`），绑定到 CodeVersion / TestRun / Deployment，用于追溯与不一致判定 | C5 |
| **outbox** | 业务表与事件同事务写入、由 worker 异步补偿投递（通知 / 待办），不依赖 WebSocket | C8 / ADR-07 |
| **G1–G5** | 五道确认门：规约确认（`dev.spec.confirm`）、方案确认（`dev.plan.confirm`）、代码 review（`dev.code.review`）、报告确认（`dev.test.confirm`）、一键部署（`app.deploy`） | ADR-09 / `architecture.md` §8.1 |
| **content_hash** | 规范 JSON（canonicalJson）的 SHA-256；所有冻结产物的版本标识与完整性校验，审计与护栏均绑定它 | C3 §4 |
| **派生 appSecret** | `lower_hex_hmac_sha256(GATEWAY_MASTER_SECRET, "xingyu-gateway-v1:" + appKey)` 的小写十六进制；每个应用一把，主密钥只在 api | C2 / ADR-10 |

## 3. 一次门户请求的生命周期

对应 `architecture.md` §8.4 与 ADR-08（门户）、C2（网关 / SDK）、C6（路由）。

### 3.1 理解阶段：权限先于召回

```text
输入（≤500 字，归一化）
  → 加载当前用户实时权限（每请求查库，撤权即生效）
  → 别名快路径（精确 / 别名命中授权能力，≤50ms 目标）
  → denied 检测（话术命中某能力但用户无权限 → denied，绝不泄露能力 key / 名称 / 路由 / 参数）
  → pg_trgm 词法召回（只在授权候选内，阈值 0.15）
  → LLM 仅在授权候选内选候选（超时 2s；不可用则 degraded=true）
  → 五态之一：navigate / confirm_action / clarify / denied / fallback（菜单兜底）
```

- **权限先于召回**：没有权限的能力根本不进入候选集，所以 LLM 也看不到它。
- **降级**：模型不可用或超时时走别名 → 词法 → 菜单兜底，页面提示「智能匹配暂不可用，已切换到菜单」，核心操作不依赖模型。

### 3.2 跳转（navigate）

前端拿到能力 `route` → 跳 `/app/:appKey/...` → caddy 反代到 api 内置 gateway → 校验会话与能力 → 注入签名头、转发到活跃应用容器（路径原样不剥前缀）。应用返回的 HTML / JSON 由 `PageRenderer` 按线框 DSL 渲染。

### 3.3 确认执行（confirm_action）

```text
① 门户生成 ActionConfirmation（pending；5 分钟有效；绑定 params_hash）
② 用户点「确认执行」→ api 校验：属主、未过期、未使用、params_hash 一致
③ 同一事务把确认单置 used → 通过网关调用 /app/:appKey/internal/tools/<tool>
④ 应用（app-sdk）在事务内执行业务写 + 写审计事件 → 返回 200
⑤ 失败 / 409 不消费确认单（可重试或取消）；成功后再用同一确认单 → 已消费
⑥ tool 调用超时 5s；不自动重试；前端提示「执行结果未确认，请到出差申请详情核对后再试」
```

### 3.4 网关边界（C2 / C6 / ADR-10）

- 单入口 `/app/:appKey/*`；`/app/:appKey/internal/*` 从外部访问直接 **404**；`/app/:appKey` 无尾斜杠 GET → 302 补斜杠。
- **剥离**客户端伪造的 `X-Xingyu-*`（大小写不敏感）、`Cookie`、`Authorization`，再注入网关自己的签名头。
- 签名串与密钥：

```text
appSecret = hex(lower_hex_hmac_sha256(key = GATEWAY_MASTER_SECRET, msg = "xingyu-gateway-v1:" + appKey))
canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"
signature = hex(lower_hex_hmac_sha256(key = appSecret（64 字节 ASCII，不 hex 解码）, msg = UTF-8(canonical)))
```

- 时间戳窗口 ±60s；应用侧（`@xingyu/app-sdk`）校验签名失败 → 401 `/ 403`；应用写操作与审计事件 **同事务** 写入。
- 密钥轮换在 P1 需要全量重新部署（不做双密钥并行）。

## 4. 数据与隔离

对应 `architecture.md` §6 / §10、C4、C8。

### 4.1 数据规模（E11 口径）

| 分类 | 数量 | 说明 |
|---|---|---|
| 平台表 | **30** | `public` schema：租户、用户、部门、角色权限、能力注册表、开发会话 / 版本链、应用 / 部署、通知 / 待办、文件元数据、审计、幂等、模型配置 `model_configs`（C8-2026-12-22-01）等 |
| 平台视图 | **1** | `user_directory` |
| 应用自有表 | **2** | 出差申请示例：`trip_requests`、`trip_request_events`（schema `app_trip_request`） |

> 既有的 `tenants` / `sessions` 不计入 30 张表口径（原 29 张 + C8-2026-12-22-01 新增 #30 `model_configs`）。

### 4.2 数据库角色与每应用隔离

| 角色 | 给谁 | 权限边界 |
|---|---|---|
| `xingyu_migrator` | migrate、deploy-runner | 迁移对象 owner；应用迁移也用它 |
| `xingyu_app` | api、worker、sandbox-runner | 平台表读写；**NOBYPASSRLS**（RLS 对它生效）；不拥有表 |
| `xingyu_app_<key>` | 对应业务应用容器 | 只能访问自己的 `app_<key>` schema + 平台白名单；平台 DB 凭据与模型 key 不进沙箱（E12g） |

- 每个应用部署有独立 schema `app_<key>` 与独立角色 `xingyu_app_<key>`；应用容器通过专属凭据连接，看不到其他应用的 schema。
- **RLS**：业务表启用并 FORCE RLS；事务内 `set_config('app.tenant_id', <tenantId>, true)`；`app.is_system` 仅在 `withSystemContext()` 为真；缺失上下文 fail closed（查不到任何行，不是全部行）。
- 文件存储（ADR-06）：元数据 `file_objects` + `LocalDiskStorage`（`/data/files/<tenantId>/<rootId>/<version>`）；P1 只有 `FILE_STORAGE_DRIVER=local`，对象存储只留接口。限额：单文件 10MB、每引用最多 5 个、租户总计 1GB；下载走鉴权流式接口，不暴露物理路径。
- 通知 / 待办（ADR-07）：与业务同事务写入 + 幂等去重键 + outbox 补偿；P1 不做 WebSocket，铃铛 30s 轮询；改派只提供 API（`platform.todo.reassign`）并留痕。

### 4.3 密钥与网络隔离

- `GATEWAY_MASTER_SECRET` 只在 api；deploy-runner 与 worker 不持；沙箱无平台密钥、无 LLM key（仅随机 `GATEWAY_HMAC_SECRET` 与临时 DB URL）。
- 沙箱：并发 = 1；一次性 `--internal` 网络；builder `--network none`；uid 1001 非 root、`--read-only` + tmpfs、`--cap-drop=ALL`、`no-new-privileges`、pids 限制；总硬超时 10 分钟（build 4 / test 5）；`finally` 清理 + 启动对账清 >30 分钟孤儿；**fail closed**。
- 9 种失败原因（C5）：`build_failed`、`migrate_failed`、`app_start_failed`、`test_failed`、`timeout`、`no_report`、`template_version_mismatch`、`infra`、`runner_crash`（另加 `skipped`）。
- 业务应用容器：1C / 1GB、无宿主端口、`--read-only` + tmpfs、非 root、cap-drop ALL、健康检查 `/healthz`（60s，启动上限 3min）。

## 5. 版本链与护栏

对应 `architecture.md` §6.6 / §8.1–§8.3、ADR-03 / ADR-04 / ADR-05 / ADR-09。

### 5.1 版本链：一切落库、冻结、可追溯

```text
ModuleSpec ──G1──► DesignPlan ──G2──► CodeVersion ──G3──► TestRun ──► TestReport ──G4──► Deployment ──► (同事务) PUBLISHED / PORTAL_MATCHABLE
   v1..n             v1..n              v1..n（parent_code_version_id）     v1..n           v1..n（mode=deploy|rollback）
```

- 所有版本表带 `UNIQUE(session_id, version)`；`DevFlowStateMachine`（纯转移表）驱动 `dev_sessions.state`（`DRAFT → SPEC_CONFIRMED → PLAN_GENERATED → PLAN_CONFIRMED → CODE_GENERATED → CODE_REVIEWED → TESTED → TEST_CONFIRMED → DEPLOYED → PUBLISHED → PORTAL_MATCHABLE`，可 `CANCELLED`）。
- 产物冻结且绑定 `content_hash`：确认后不能改内容，只能出新版本重新确认；改了代码旧测试报告失效（`stale_report`）。
- 生成器（ADR-04）：`packages/generator-core` + `templates/app-base`，F20 确定性生成、零 LLM；生成物受白名单约束（路径 / 扩展名 / 无二进制 / 单文件 ≤512KB / 总 ≤5MB / ≤200 文件 / 依赖 ⊆ 锁定集 / 禁止 `child_process`、`eval`、`new Function` 等 / 权限 ⊆ 规约）。

### 5.2 五道门（服务端强制）

| 门 | 动作 | 所需权限 | 前置条件 | 违反时的错误码（示例） |
|---|---|---|---|---|
| G1 | 确认规约 | `dev.spec.confirm` | 规约完整 | `validation_failed` / `invalid_transition` |
| G2 | 确认方案 | `dev.plan.confirm` | 无 `missingItems` | `conflict` / `invalid_transition` |
| G3 | 代码 review 通过 | `dev.code.review` | 版本为已生成状态、未驳回 | 未过 G2 生成 → `guard_plan_not_confirmed` |
| G4 | 确认测试报告 | `dev.test.confirm` | 报告为当前代码版本、未过期 | 未过 G3 测试 → `guard_code_not_reviewed`；报告过期 → `stale_report` |
| G5 | 一键部署 | `app.deploy` | 报告已确认 | 未确认报告 → `guard_test_not_confirmed`；哈希不符 → `hash_mismatch`；改冻结产物 → `artifact_immutable`；越界 → `artifact_out_of_scope` |

另：`dev.plan.comment`、`dev.plan.edit`、`dev.code.generate`、`dev.code.edit`、`dev.test.run`、`dev.report.view` 等按 25 权限码细分（C3-2026-12-22-01 增 `platform.model.manage`，仅 `platform_admin`）；审计记录所任角色 `acting_role`。

### 5.3 部署、回滚、下线（ADR-02）

- 同一应用同一时刻只允许一个部署：`pg_try_advisory_lock(hashtext('app.deploy:' || app_key))` + 部分唯一索引；并发请求 → 409 `deploy_in_progress`。
- 步骤：物化到 `/data/apps/<appKey>/versions/<codeVersionId>/{src,dist}` → 离线构建（`--network none`，不跑 `npm install`）→ 迁移前 `pg_dump -Fc` 备份（保留 3 份；备份失败不迁移）→ 只做加法迁移（记录 `app_schema_migrations`）→ 启动 → `/healthz` 健康检查 → **单事务切流**：`healthy` → 旧版本 `superseded` → `applications.active_deployment_id` → 注册 capabilities / aliases → 审计 → `PUBLISHED → PORTAL_MATCHABLE` → 停旧容器。
- **失败**：状态置 `failed`，旧版本继续服务；`log_text` ≤256KB 入库、完整日志落 `/data/logs/deploy-<id>.log`；通知 `app.deploy` 权限持有者并生成 `deploy_failure` 待办（下次部署 / 回滚成功自动完成）。
- **回滚**：`POST /api/v1/apps/:key/rollback {toDeploymentId?}`（`app.rollback` + `Idempotency-Key`），默认回上一个成功版本，新建 `mode=rollback` 部署记录，走同样的健康检查与切流。
- **下线**：`POST /api/v1/apps/:key/offline`（`app.offline`）→ 应用 `offline`、`active=null`、能力 `deprecated`、别名移除；门户不再匹配到它，访问显示 `app_unavailable`（503）维护页。

### 5.4 审计与错误口径

- 所有确认、驳回、部署、回滚、下线、改派写审计，绑定 artifact 版本与 `content_hash`；业务写操作由 app-sdk 同事务写审计。
- 错误统一 RFC 7807（`application/problem+json` + `X-Request-Id`），22 个冻结错误码见 C7 `errors.md` 与 `apps/api/src/common/errors/codes.ts`；用户可见文案见 [`copy-guide.md`](copy-guide.md)。

## 6. 推荐阅读顺序

先读 [`prd.md`](prd.md)（唯一需求基线，v1.4）定「做什么」，再按主题跳读：

| 你想了解 | `architecture.md` | 契约（`architecture/contracts/`） | `development.md` | ADR |
|---|---|---|---|---|
| 全局：五段闭环与端规划 | §2 | — | §0 文档地图 | ADR-11 / 12 |
| 模块边界与代码结构 | §4.1–§4.6 | — | §1 仓库结构 | ADR-01 |
| 部署拓扑、网络、卷、额度 | §5 | C5 / C6 | §2 开发环境、§10 CI/CD | ADR-01 / 02 / 05 / 12 |
| 数据模型、RLS、迁移 | §6 | C4 / C8 | §5 数据库开发规范 | ADR-01 / 05 / 06 / 07 |
| 接口、网关、错误、分页、幂等 | §7 | C1 / C2 / C6 / C7 | §4 后端开发详解 | ADR-10 |
| 开发流程、版本链、护栏 | §8.1 | C3 | §4 / §6 | ADR-03 / 04 / 09 |
| 一键部署与回滚 | §8.2 | C5 | §4 | ADR-02 |
| 测试沙箱 | §8.3 | C5 | §9 测试与质量 | ADR-05 |
| 超级门户与动作确认 | §8.4 | C2 / C3 | §4 | ADR-08 |
| 通知、待办、文件 | §8.5 | C8 | §4 / §7 | ADR-06 / 07 |
| 前端两端与桌面端 | §9 | W1-04 线框 DSL | §7 前端 / §8 桌面端 | ADR-11 / 12 |
| 安全架构 | §10 | C2 / C4 / C7 | §4.5 | ADR-05 / 09 / 10 |
| 测试分层与验收对照 | §11 | — | §9 | — |
| 开源交付、CI、快速开始 | §12 | — | §10 | OS1–OS8 |

契约各管什么：**C1** 应用清单与能力清单 · **C2** 网关上下文 / app-sdk / 内部 tool · **C3** ModuleSpec / DesignPlan / `content_hash` / 权限码与角色 · **C4** 迁移与 RLS · **C5** 队列 payload / 报告 / 失败枚举 / 镜像 / `templateVersion` · **C6** 网关路由 · **C7** 错误格式 / 分页 / 幂等 / OpenAPI · **C8** 数据模型与事件名 · **W1-04** 线框 DSL 与 `PageRenderer`。

## 7. ADR 索引（ADR-01..12）

正文在 `docs/architecture/adr/`，索引源 [`architecture/adr/README.md`](architecture/adr/README.md)。编号与 `architecture.md` §13.2 对齐。

| # | 决策 | 一句话结论 | 状态 |
|---|---|---|---|
| [ADR-01](architecture/adr/ADR-01-platform-monolith-and-app-containers.md) | 平台本体模块化单体 + 业务应用独立容器 | 平台是单体（auth/dev/portal/apps/capabilities/files/notifications/todos/admin + 内置网关）；应用由模板生成独立容器；单入口网关 `/app/:appKey/*` + C2 签名头 + Q14 数据隔离；W3 前如 stub 应用 E2E 不过则走兜底方案 | 已定（D1） |
| [ADR-02](architecture/adr/ADR-02-one-click-deploy-blue-green.md) | 一键部署：健康检查通过切活跃指针即自动发布 + 注册能力 | 部署即蓝绿切流，切流同事务发布并注册能力（无二次发布按钮）；加法迁移 + 迁移前备份；失败旧版继续服务；回滚 = 回上一成功版本；下线为管理动作 | 已定（D2） |
| [ADR-03](architecture/adr/ADR-03-version-chain-db-storage.md) | AI 开发全流程编排 / 状态机 / 版本链落库 + 文本 diff | `DevFlowStateMachine` 纯转移表驱动状态；版本链全部落库、冻结不可变；文本 diff 人工 review；pg-boss + outbox；LLM 仅用于 F17 / F18 文本 / F4 候选选择，F20 零 LLM | 已定 |
| [ADR-04](architecture/adr/ADR-04-template-driven-codegen.md) | 模板 + 规约驱动代码生成（F20 零 LLM） | `generator-core` + `templates/app-base` 确定性生成；产物白名单校验；产物存 DB 不入仓库；模板升级 = 升 `templateVersion` + 重建镜像 | 已定 |
| [ADR-05](architecture/adr/ADR-05-sandbox-once-off-isolated-containers.md) | 同机 sandbox-runner 一次性隔离容器组，fail closed | 并发 1；一次性 `--internal` 网络；builder `--network none`；非 root / 只读 / cap-drop；总超时 10 分钟；无平台密钥；失败原因 9 枚举 + `skipped`；判不出即失败 | 已定（D4） |
| [ADR-06](architecture/adr/ADR-06-file-storage-local-disk.md) | 文件存储：本地磁盘为 P1 默认，对象存储只留接口 | `LocalDiskStorage` 落 `/data/files`；元数据在 `file_objects`；鉴权流式下载；限额 10MB / 5 个 / 1GB；版本 / 归档策略 | 已定（D6） |
| [ADR-07](architecture/adr/ADR-07-notifications-and-todos-in-tx.md) | 站内通知 + 通用待办，事务内写入与幂等去重 | 业务事务内写通知 / 待办 + 幂等去重键；outbox 补偿；无 WebSocket（30s 轮询）；待办 7 类；改派 API 留痕；超时不自动通过 | 已定 |
| [ADR-08](architecture/adr/ADR-08-portal-alias-trgm-llm-candidates.md) | 门户 P1：别名快路径 + pg_trgm 词法 + LLM 仅在授权候选内选（含 denied） | 权限先于召回；五态；denied 不泄露；pg_trgm 阈值 0.15；LLM 超时 2s、不可用降级菜单；确认单 5 分钟一次性绑定 `params_hash`；tool 超时 5s、不自动重试 | 已定 |
| [ADR-09](architecture/adr/ADR-09-guards-state-machine-and-hash-binding.md) | 服务端护栏（G1–G4）与不可变产物 / hash 绑定 | 五道门（G1–G5）权限服务端校验；`acting_role` 审计留痕；确认后冻结 + `content_hash` 绑定；绕过 UI 同样被拒 | 已定 |
| [ADR-10](architecture/adr/ADR-10-per-app-hmac-key.md) | 每应用派生 HMAC 网关密钥 | 主密钥只在 api；每应用 `appSecret = HMAC(master, "xingyu-gateway-v1:"+appKey)`；签名串编码规则冻结；网关剥离客户端伪造头；轮换需全量重部署 | 已采纳（W1-10 签字 2026-12-21） |
| [ADR-11](architecture/adr/ADR-11-frontend-split.md) | P1 平台前端拆分为两个应用：开发端 `web-dev` + 运行端 `web-portal` | 同源单域名、同 Cookie / CSRF；`/login*` 归 web-portal；`/dev/*` 归 web-dev；`/portal/*` 归 web-portal；无跨子域 | 已定 |
| [ADR-12](architecture/adr/ADR-12-desktop-electron.md) | P1 Electron 桌面端（单壳加载平台 Web 两端） | 单窗口壳加载平台同源 URL；不做独立账号 / 权限 / 接口；后端零改动；macOS + Windows 未签名内部测试包；无自动更新 / Linux | 已定 |

> **编号说明**：旧稿的 ADR-10「仓库与开源交付」已重排 —— 仓库与开源交付落 OS1–OS8 与 `architecture.md` §12；现 ADR-10 为每应用派生 HMAC 网关密钥。ADRs 中与本导读不一致处，以 ADR 正文与 `architecture.md` 为准。

相关文档：[`architecture.md`](architecture.md) · [`architecture/contracts/README.md`](architecture/contracts/README.md) · [`architecture/adr/README.md`](architecture/adr/README.md) · [`development.md`](development.md) · [`contributor-guide.md`](contributor-guide.md) · [`user-guide.md`](user-guide.md)

## 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W2 初版 v0.1 | 首版架构导读（提纲 B）：五段闭环 → 7 服务拓扑、核心概念速查（术语表并入）、门户请求生命周期、数据与隔离、版本链与护栏、推荐阅读顺序、ADR-01..12 索引；依据 `architecture.md` v1.0-draft.5 与已落 ADR |
| 2026-12-21 | v0.2 | templateVersion 示例改为当前实际 `0.1.0+sha256.7f55b01f6e3a`（固定 fixture 注明）；ADR-10 状态改为已采纳（W1-10 签字 2026-12-21） |
| 2026-12-21 | v0.3 | 同步 W1-16 runner 骨架 + 7 服务 `docker/compose.yml`（`sandbox-runner` / `deploy-runner`、`xingyu-data` 卷、internal `xingyu-apps` 网络）进度；架构基线改称 v1.0（2026-12-21 定稿冻结）；注明 Caddy 未加 `request_body` 限额（Fastify 20MB 承担） |
| 2026-12-21 | v0.4 | 同步 worker/outbox 落库（8b3c41e）：`worker.ts`（`node dist/worker.js`、outbox 5s、`dev.plan.generate` 占位、清理 / 对账占位）、`queue/invalid-payload-audit.ts`（`dev.step.failed`）、`WORKER_OUTBOX_*` env、compose worker 网络与权限口径 |
| 2026-12-21 | v0.5 | 同步 PR #165 合并（`a51f7c2`）与架构 v1.0.1 / C7-2026-12-21-01（门户 execute body `{ confirmationId, comment? }`、§8.4 五态字段说明）；补前端 API 对接 / 视觉走查 / 桌面 5xx / `docs/qa/` 落库进度 |
| 2026-12-21 | v0.6 | 同步 W3 第二批（`5c873e4` + `602deff`）：门户五态 / 动作确认 / R-7 comment / cancel 偏差、管理只读端点 §7.11、迁移 `action_confirmation_params`、`GET /api/openapi.json` + `pnpm gen:types`、outbox 防重投、runner R-1..R-3、compose api/migrate 用户与文件卷；修正 §1.2 门户「后端未实现」旧表述；测试计数（CI 待跑） |
| 2026-12-21 | v0.6.1 | 补 C8-2026-12-21-01 基线（曹操 `663585c`）：`data-model.md` §2.8 `action_confirmations` 增 `params` / `summary`；`architecture.md` 2037 行 / 232,317 字节 / md5 `df864d0b0a6947b5262f2f89a6add44f`，data-model 201 行 / 22,804 字节 / md5 `609aec6c2949d04df00afcbb7eaa2a68`；契约变更 2 条 |
| 2026-12-21 | v0.6.2 | 同步 PR #167 合并 `3a2bddd`（`acc4126`）Q-1 门户限流 / Q-2 compose api 透传 `LLM_*` / Q-5 prepare 拒 `params[commentField]`；测试计数 api 12 / 169；W2 待办 / 缺口见 development §9.12 |
| 2026-12-22 | v0.7 | 对齐曹操契约补丁 C3/C7/C8-2026-12-22-01 与 PRD v1.4（E22–E23）：权限码 24 → 25（新增 `platform.model.manage`，仅 `platform_admin`）、平台表 29 → 30（#30 `model_configs`）、`module_specs.missing_items`；架构基线 v1.0.2（工作树，2073 行 / 251,927 字节 / md5 `5bf27682…`）；PRD v1.4（997 行 / 205,863 字节 / md5 `3de3635e…`） |
