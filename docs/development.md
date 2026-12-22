# 星宇 AI 开发平台 · 开发详细文档

- 状态：**W1-10 已定稿（2026-12-21 提前评审签字；C1–C8 / W1-04 冻结，ADR-10 采纳）**；主笔：后羿；汇总：鲁班（前端）、张良（桌面端）、盾山（测试与质量）
- 唯一需求基线：`docs/prd.md` v1.4（2026-12-22 增补；基于 2026-12-21 v1.3 定稿，997 行 / 205,863 字节，md5 `3de3635e237d52eb4f8f5774001f446e`；E22 模型配置管理 + E23 自然对话开发最小闭环入口（对齐 C3/C7/C8-2026-12-22-01）；E21 附件状态码口径 + 定位澄清；F1 密码哈希记 P1 偏差为 Node 内置 scrypt）——**本文不修改 prd.md**
- 实现依据：`docs/architecture.md` v1.0.2（2026-12-22 契约补丁，工作树；契约变更 C7-2026-12-21-01、C8-2026-12-21-01、C3/C7/C8-2026-12-22-01；2073 行 / 251,927 字节，md5 `5bf27682d8381c8e33982d53e8f8dba9` 工作树实测）、`docs/architecture/contracts/data-model.md`（248 行 / 31,150 字节，md5 `90ea09ed4ee32e3a416db79d05d453d7`，含 C8-2026-12-21-01、C8-2026-12-22-01）、ADR-11（前端拆分）、ADR-12（Electron 桌面端）、W1 契约 C1–C8（含 C7-2026-12-21-01、C8-2026-12-21-01、C3/C7/C8-2026-12-22-01）、W1 issue 表（W1-01..27 + D-1..D-3）
- 落点：**已落库 `docs/development.md`**（已随 PR #164 合入 main）；W2 第一批 + 第二批（PR #165 合并 `a51f7c2`）实现已合入，文档同步至架构 v1.0.1 / C7-2026-12-21-01 / C8-2026-12-21-01；W3 第二批（后羿 `5c873e4` + 鲁班 `602deff`，PR #167 合并 `3a2bddd`；契约 C8 `663585c`）同步门户五态 / 动作确认 / 管理只读端点 / `pnpm gen:types` / R-1..R-3 / compose 文件卷；Q-1/Q-2/Q-5 修复 `acc4126`（PR #167 合并 `3a2bddd`：门户限流、compose api 透传 `LLM_*`、prepare 拒 `params[commentField]`），状态以仓库实际为准
- 阅读顺序：先读 §1 文档地图与 §2 仓库结构，再按角色读对应章节；§12 为跨角色一致性核对表

---

## 0. 文档定位与文档地图

> **产品定位（老板 2026-12-20 群里澄清，PRD v1.3 §1/§14 已同步）**：**平台本体（AI 开发底座 + 超级门户 + 开发链路 + 一键部署）是产品主体**；**出差申请单不是交付重点，只是 P1 用来验收整体平台的示例用例 / 测试夹具**。本文所有以出差申请单为例的代码、表、权限码、测试向量，均应理解为「平台能力的验证样例」，不是平台要为出差业务做定制。第二模块零改平台即可接入，是验收方向。

| 文档 | 作用 | 状态 |
|---|---|---|
| `docs/prd.md` v1.4 | **唯一需求基线**：做什么、为什么、验收口径 | 增补（2026-12-22；基于 v1.3 定稿 + E22–E23） |
| `docs/architecture.md` v1.0.2（曹操主笔） | 架构决策与 ADR、模块边界、数据模型、6 周计划；§7 接口契约、§8 核心流程、§6 数据架构、§16.4 跨草稿口径统一项（已定，PM 2026-12-20）；v1.0.1 契约变更 C7-2026-12-21-01（门户 execute body `{ confirmationId, comment? }`、§8.4 五态字段说明）、C8-2026-12-21-01（`action_confirmations` 增 `params` / `summary`，data-model §2.8 / §6 / §7）、C3/C7/C8-2026-12-22-01（模型配置管理 + F17 对话开发最小入口：`platform.model.manage`、`model_configs` #30、`module_specs.missing_items`、错误语义） | v1.0.2（W1-10 2026-12-21 提前评审签字 + 2026-12-22 契约补丁，工作树待提交；契约变更 `b9b8f84`、`663585c`、C3/C7/C8-2026-12-22-01） |
| 本文 | **怎么开发**：目录、环境、规范、各端实现详解、issue 映射 | 已定稿（2026-12-21 W1-10 签字） |
| W1 契约 C1–C8 | 可执行 schema、错误码、表结构、测试向量（本文引用，不重复展开） | 已冻结（2026-12-21） |
| W1 issue 表 | 任务拆分与依赖（见 §11） | 草稿 |

本文与架构文档的分工：架构回答"为什么这么切、边界在哪"，本文回答"在某个目录里写什么、怎么测、怎么提交"。两者冲突时以架构决策为准，并在 §12 登记。

---

## 1. 仓库结构与 pnpm workspace

完整目录树（架构 §12；仓库 `docs/` 现含 `prd.md` / `architecture.md` / `development.md` 等（均已落库 main），remote `https://github.com/RainManGO/xingyu-ai-platform.git`）：

```
xingyu-ai-platform/
├── LICENSE                     # MIT
├── README.md                   # 定位 + 10 分钟快速开始 + 截图 + 路线图
├── CONTRIBUTING.md / CODE_OF_CONDUCT.md / SECURITY.md / CHANGELOG.md
├── .env.example                # 只列变量名（含 LLM_BASE_URL / LLM_MODEL / LLM_API_KEY），密钥不入库
├── .github/
│   ├── workflows/ci.yml        # lint · typecheck · unit · integration · license/secret scan（e2e / 镜像构建待 W2–W3）
│   └── ISSUE_TEMPLATE/、PULL_REQUEST_TEMPLATE.md   # 待落库
├── docs/                       # prd.md、architecture.md、development.md、architecture/（contracts、adr、signoff）、qa/、deploy.md、user-guide.md 等
├── docker/                     # Dockerfile.api / app-builder / app-runtime / sandbox-test / builder-entry.sh / runtime-entry.sh / compose.yml / init-db.sql
├── apps/
│   ├── api/                    # NestJS+Fastify；入口 main.ts / worker.ts / runner.ts（RUNNER_ROLE=sandbox|deploy）；启动装配 bootstrap.ts；openapi.ts（/api/openapi.json）；scripts/（demo-reset、dump-openapi 导出 OpenAPI、write-runner-shim 生成 dist/runner.js + dist/worker.js）
│   ├── web-dev/                # 开发端（ADR-11），base /dev/
│   ├── web-portal/             # 运行端（ADR-11），base /portal/ + 应用页壳 + /login
│   └── desktop/                # Electron 壳（ADR-12），main（index/windows/security/state/pages/pure）+ 最小 preload + tests/
├── packages/
│   ├── app-sdk/                # @xingyu/app-sdk
│   ├── generator-core/         # 生成器 + CLI（xingyu-gen）
│   ├── ui/                     # 共享组件 + 主题 + PageRenderer（从 apps/web 移入）
│   └── api-types/              # src/index.ts DTO + src/openapi.d.ts（根 pnpm gen:types 生成，CI 校验无 diff），两端共用
├── templates/app-base/         # 基座模板（见 §6）
├── eval/                       # portal_golden.jsonl（≥20 条，待落库）
├── scripts/                    # template-version.mjs、build-template-images.sh、offline-images.sh、verify-offline-build.sh、fixtures/（quickstart.sh 待落库）
└── tests/e2e/                  # e2e 用例（待落库）
```

**新增部分展开（架构 §5.1，W2 第一批 + W1-16 runner + worker/outbox 已落库）**：

```
packages/app-sdk/src/         # context（withUserContext / withSystemContext）/ headers / types / audit / notify / todo / health / migrate / index
packages/generator-core/src/  # schema / validate-spec / render / artifact-validator / alias / hash / cli / index
templates/app-base/           # package.json + pnpm-lock.yaml（锁定依赖预装镜像）、tsconfig、vite.config、xingyu.app.json.tpl
                              # src/（server.ts / app.module.ts / api.controller.ts / web.controller.ts / health.controller.ts / gateway.guard.ts / common/）
                              # web/（index.html + src/）、prisma/schema.prisma、migrations/0001_init.sql.tpl
                              # tests/critical/api-guard.test.ts（固定关键用例）、tests/business/health.test.ts
apps/api/src/runner.ts        # W1-16 runner 入口（node dist/runner.js；RUNNER_ROLE=sandbox|deploy）
apps/api/src/runner/          # service.ts / docker.ts / reconcile.ts（队列 claim、docker 参数白名单、孤儿/超时对账；见 §4.6）
apps/api/src/worker.ts        # W2 worker 入口（node dist/worker.js；outbox-dispatcher 默认 5s、dev.plan.generate 消费占位、清理/对账占位；见 §4.6）
apps/api/src/queue/           # boss.ts / queues.ts / outbox-dispatcher.ts / invalid-payload-audit.ts（队列注册、outbox 扫描（含 NOT EXISTS 防重投）、非法 payload 审计）
apps/api/src/portal/          # portal.controller.ts / portal.service.ts / actions.service.ts / decision.ts / llm.ts（五态 route / menu、prepare / execute / cancel、R-7 comment、幂等 24h）
apps/api/src/admin/           # admin.controller.ts / admin.service.ts / apps.controller.ts / redact.ts（管理只读端点 §7.11、部署日志 DeploymentLogs、脱敏）
apps/api/src/capability/      # capability.ts（能力加载、参数校验、commentField / commentRequired 策略）
apps/api/src/openapi.ts       # GET /api/openapi.json（非 production 公开；production 需平台管理员会话）
apps/api/src/scripts/dump-openapi.ts  # 离线导出 OpenAPI（根 pnpm gen:types 调用）
packages/api-types/src/openapi.d.ts   # 根 pnpm gen:types 生成的 OpenAPI 类型（已落库；CI 校验无 diff）
docker/                       # 4 个 Dockerfile（api / app-builder / app-runtime / sandbox-test）+ builder-entry.sh / runtime-entry.sh + init-db.sql + compose.yml（7 服务：postgres / migrate / api / worker / sandbox-runner / deploy-runner / caddy；卷 xingyu-data；网络 xingyu-net + internal xingyu-apps）
```

生成应用**不提交进平台仓库**：CodeVersion 存 DB；F0 CLI 可输出任意目录（如 `examples/trip-request/`，可选）。

---

## 2. 开发环境与快速开始

**前提**：Linux + Docker Compose v2（`docker compose version` ≥ 2.20），主机最低 4C/8GB/40GB SSD（D3、NFR2/NFR6；沙箱峰值 ≈4–4.5GB，需实测校准）；**Node.js 22、pnpm 9（`corepack enable`）**（w1-drafts/CONTRIBUTING.md §1）；PostgreSQL 17 + pgvector + pg_trgm（P1 只用 pg_trgm 词法召回，向量召回 F25 在 P2，不建 HNSW）。

**快速开始（≤10 分钟，架构 §12）**：

```bash
git clone https://github.com/RainManGO/xingyu-ai-platform.git && cd xingyu-ai-platform
cp .env.example .env                      # 填 LLM；本地 DeepSeek 可留空走降级
docker compose up -d                      # migrate 一次性 + 种子
# 浏览器打开 http://localhost:8080 → 302 /login → demo 账号
# 演示：开发对话 → 方案确认 → 生成 → review → 测试报告 → 确认 → 部署 → 门户「我想看我的出差申请」
```

> 端口口径**已定**（PM 2026-12-20）：宿主 `8080:80`，入口 `http://localhost:8080`（`/` → 302 `/login`）；生产 HTTPS 可选 `443:443` + 证书/前置反代。正式架构文档 §5.1/§5.2/§5.3/§5.5/§5.7 已同步。

**重置与常用命令**：

```bash
pnpm install --frozen-lockfile
pnpm -r lint | typecheck | test | build   # 覆盖两应用与共享包
pnpm gen:types  # 根命令：dump-openapi 离线导出 OpenAPI → openapi-typescript 生成 packages/api-types/src/openapi.d.ts（CI 校验无 diff）
pnpm demo:reset  # 或 docker compose run --rm api node dist/scripts/demo-reset.js
scripts/quickstart.sh                     # 检查 Docker/内存/磁盘/端口
scripts/offline-images.sh save|load       # 模板镜像离线导入导出
```

**环境变量**（完整表取自 `w1-drafts/.env.example`；所有值仅为本地演示占位，生产必须替换为随机值；`GATEWAY_HMAC_SECRET` 由 deploy-runner 按应用派生后注入各应用容器，**不在平台 `.env` 配置**）：

| 分组 | 变量 | 默认值 / 占位 | 说明 |
|---|---|---|---|
| 平台基础 | `NODE_ENV` | `development` | — |
| 平台基础 | `PORT` | `3000` | — |
| 平台基础 | `LOG_LEVEL` | `info` | — |
| 平台基础 | `APP_ORIGIN` | `http://localhost:8080` | — |
| 数据库 | `DATABASE_URL` | `postgresql://xingyu_app:***@localhost:5432/xingyu` | 平台运行时角色（`NOBYPASSRLS`，非 owner） |
| 数据库 | `MIGRATE_DATABASE_URL` | `postgresql://xingyu_migrator:***@localhost:5432/xingyu` | 迁移角色（owner；仅 migrate/deploy-runner） |
| 密钥 | `SESSION_SECRET` | 占位 | ≥32 字节随机；生产用 `openssl rand -hex 32` |
| 密钥 | `GATEWAY_MASTER_SECRET` | 占位 | 仅 api 持有；派生密钥由 deploy-runner 注入应用容器 |
| 密钥 | `SECRET_ROTATE_GRACE_SECONDS` | `300` | 密钥轮换双密钥窗口（s） |
| LLM | `LLM_ENABLED` | `true` | 本地 DeepSeek，可关走降级 |
| LLM | `LLM_BASE_URL` | `http://host.docker.internal:11434/v1` | OpenAI 兼容端点 |
| LLM | `LLM_API_KEY` | `local-deepseek-key-placeholder` | — |
| LLM | `LLM_MODEL` | `deepseek-chat` | — |
| LLM | `LLM_TIMEOUT_MS` | `20000` | compose `api` 与 `worker` 均透传 5 个 `LLM_*`（Q-2；否则 compose 下门户恒 degraded） |
| LLM | `MODEL_CONFIG_SECRET` | —（契约，未落实现） | 32 字节（64 位 hex 或 base64）：加密 `model_configs.api_key_ciphertext`（AES-256-GCM，C8-2026-12-22-01）；仅 `api` / `worker` 持有；缺失 / 非法且带 `apiKey` 写入 → 503 `model_unavailable` 不落行；服务启动不因缺失失败 |
| 网关 | `GATEWAY_MAX_BODY_MB` | `20` | 请求体上限（由 Fastify 全局 body limit 承担；Caddy 未加 `request_body` 限额） |
| 网关 | `GATEWAY_CACHE_TTL_MS` | `2000` | 路由缓存 TTL |
| 网关 | `GATEWAY_PROXY_TIMEOUT_MS` | `30000` | 代理响应超时 |
| 网关 | `GATEWAY_TOOL_TIMEOUT_MS` | `5000` | 内部 tool 超时 |
| 门户/限流 | `PORTAL_RATE_LIMIT_PER_MIN` | `20` | `POST /api/v1/portal/route` 每用户（`tenantId:userId`）60s 滑窗上限；超限 429 `rate_limited`（鉴权后、业务 / LLM / DB 写之前）；空 / 非法 / ≤0 回落默认 20 |
| 门户/限流 | `PORTAL_ACTION_RATE_LIMIT_PER_MIN` | `30` | `POST /api/v1/portal/actions/execute` 每用户 60s 滑窗上限；超限 429 `rate_limited`；幂等重放也计 1 次；进程内 Map 不淘汰空闲 key（W2 多实例再优化）；`prepare` / `cancel` 暂未限流 |
| Worker/outbox | `WORKER_OUTBOX_INTERVAL_MS` | `5000` | outbox-dispatcher 定时扫描周期（ms）；空值用默认 5000；非数字 / 负数启动失败（worker 退出 1） |
| Worker/outbox | `WORKER_OUTBOX_DISABLED` | — | 设 `1` 关闭 outbox 定时扫描（worker 仍消费 `dev.plan.generate`） |
| 沙箱/部署 | `SANDBOX_ENABLED` / `SANDBOX_CONCURRENCY` | `true` / `1` | — |
| 沙箱/部署 | `SANDBOX_TOTAL_TIMEOUT_MS` / `BUILD` / `TEST` | `600000` / `240000` / `300000` | 总 10min / build 4min / test 5min |
| 沙箱/部署 | `SANDBOX_BUILD_MEM_MB` / `TEST_MEM_MB` | `2048` / `2048` | — |
| 沙箱/部署 | `SANDBOX_APP_CPUS` / `APP_MEM_MB` | `1` / `1024` | — |
| 沙箱/部署 | `SANDBOX_LOG_MAX_BYTES` | `1048576` | 日志截断 ≤1MB |
| 沙箱/部署 | `XINGYU_DATA_DIR` / `DEPLOY_BACKUP_KEEP` | `/data` / `3` | — |
| 沙箱/部署 | `RUNNER_ROLE` | 必填 `sandbox` / `deploy` | runner 角色：`sandbox` 消费 `dev.test.run`、`deploy` 消费 `app.deploy`；缺失/未知 fail closed（启动失败） |
| 沙箱/部署 | `RUNNER_RECONCILE_INTERVAL_MS` | `60000` | 启动对账 + 定时对账周期（ms）；`0` 仅启动时跑一次，非法值启动失败 |
| 沙箱/部署 | `RUNNER_RECONCILE_DISABLED` | 未设（设 `1` 关闭） | `1` 时关闭启动对账与定时对账 |
| 沙箱/部署 | `ORG` | 未设（默认 `RainManGO`） | 可选：runner 镜像白名单组织名（`ghcr.io/<ORG>/xingyu-app-{builder\|runtime\|sandbox-test}:<tag>`）；非法值回落默认 |
| 文件/附件 | `FILE_MAX_SIZE_MB` | `10` | D6 默认，env 可覆盖 |
| 文件/附件 | `FILE_MIME_ALLOWLIST` | `image/jpeg,image/png,image/webp,application/pdf` | — |
| 文件/附件 | `ATTACHMENT_MAX_COUNT_PER_REF` / `TENANT_FILE_QUOTA_MB` | `5` / `1024` | 单业务对象附件上限（通用名，不写死出差）；由 ModuleSpec / capability 可参数化 |
| 文件/附件 | `FILE_STORAGE_BACKEND` | `local` | P1 只接受 local |
| 文件/附件 | `FILE_DATA_DIR` | `/data/files` | 本地文件存储根目录（compose `api` 挂 `xingyu-data:/data/files` + `FILE_DATA_DIR=/data/files`）；管理端部署日志路径也以 `XINGYU_DATA_DIR` / `FILE_DATA_DIR` 兜底 |
| 演示/种子 | `DEMO_SEED` | `true` | 仅本地演示 |
| 演示/种子 | `DEMO_ADMIN_EMAIL` / `DEMO_ADMIN_PASSWORD` | `admin@example.local` / 占位 | — |
| 桌面端 | `XINGYU_PLATFORM_URL` | `http://localhost:8080` | Electron 壳用，存 `userData/config.json` |

**demo 种子（OS3）**：部门/用户/角色权限 + 出差申请书签（预走正常生成/部署管线得到 CodeVersion + 活跃部署 + 示例数据 + 待办/通知样例）；重置清业务与开发链表、重建种子、重新登记已部署示例；无真实数据。

---

## 3. 编码规范与工程约定

- **TypeScript**：前后端统一 TS；`pnpm -r typecheck`（`tsc --noEmit`）必过；ESLint + Prettier。（注：源文档只写了 `typecheck`，未明确 `strict: true`，落地时以仓库 `tsconfig` 为准。）命名 camelCase（字段/DTO）与 snake_case（DB 列）通过 Prisma `@map` 收敛——**DB 列 snake_case（`approval_comment`），Prisma `@map("approval_comment")` 映射到 camelCase 字段 `approvalComment`，网关不改写 body，渲染器只认 spec 字段 key、不做逐字段映射**（C2 §4 约定；`FieldDef.key` 正则已放宽为 `^[a-z][a-zA-Z0-9_]{1,40}$` 允许 camelCase，如 `startDate`）。app-sdk 只提供**可选**辅助 `camelToSnake`/`snakeToCamel`，不强制运行时转换。
- **目录边界 ESLint**：跨模块只允许通过导出的 service 接口调用，禁止直接引用对方 repository / Prisma model（架构 §2.2）。
- **平台零业务硬编码（老板 2026-12-20 定位澄清；验收方向 = 第二模块零改平台可接入）**：**平台模块（`apps/api`、`apps/worker`、两个 runner、`packages/generator-core`、`packages/app-sdk`、`packages/ui`、`packages/api-types`）不得硬编码 `trip.request` / 出差申请逻辑**——不得出现出差专用的权限码判断、状态值、表名、路由、文案或字段；平台只认 ModuleSpec / DesignPlan / capability-manifest 驱动的通用机制（权限码、状态机、字段、能力均由规约注入）。出差申请代码只允许存在于：① `templates/app-base` 生成物（由规约参数化产出）；② 示例应用种子 / `examples/`；③ demo 数据；④ 测试用例（关键用例模板、golden set、验收脚本）。**新增第二个业务模块必须零改平台代码即可走通生成→测试→部署→门户匹配**，这是 P1 验收方向，也是本约束的检查方式。
- **错误处理**：统一 RFC 7807（`application/problem+json`），22 个错误码见 C7 §2；全局异常过滤器表驱动测试覆盖全部码；错误响应不泄露堆栈/SQL/内部路径/外部模型原始返回。
- **日志与审计**：pino + `request_id`（= `X-Request-Id`）；网关访问日志记 `requestId/tenantId/userId/appKey/method/path/status/durationMs`，不记敏感体；业务审计写 `audit_events`（append-only），关键操作绑定 `actor_role` 与 artifact 版本 + `content_hash`。
- **提交规范**：DCO（`git commit -s`，PR 勾选），1–2 maintainer review；`SECURITY.md` 私密报告漏洞；许可证白名单 MIT/Apache-2.0/BSD-2/BSD-3/ISC/0BSD/Unlicense，拒 GPL/AGPL 进运行依赖。

---

## 4. 后端开发详解

> 本节由后羿主笔。依据：架构 v1.0.2 §2/§4/§6/§7/§9、C1–C8、PRD v1.4 §6/§7（含 E22–E23）。§4.2 的 25 权限码与 §4.6 的出差示例均为**平台通用机制的验证样例**（见 §0 定位与 §3 零硬编码约束），平台实现不为其定制。

### 4.1 模块边界与分层

平台 `api` 是单体 NestJS + Fastify（架构 §2.2），按**业务域**分模块，不按技术层分目录：

| 模块 | 职责 | PRD 功能 |
|---|---|---|
| `identity` | 用户/部门/角色/权限/会话/登录/退出/`/me`/CSRF | F1 |
| `capability` | 能力+版本+别名+发布/下线、`search_text`（pg_trgm）、管理 API | F3 |
| `portal` | `POST /portal/route` 五态、别名快路径、词法召回、LLM 选候选、`/portal/menu` | F4 |
| `actions` | `prepare` 一次性 token / `execute` 原子占用+幂等+同事务审计；应用 tool 代理 | F5 |
| `audit` | `audit_events` append-only、同事务写入 helper、管理端查询 | F6 |
| `dev` | F17–F24：会话/消息/规约/方案/确认门/代码版本/手改/review/测试/报告/状态机护栏 | F17–F24 |
| `apps` | 应用与部署记录、部署 API、gateway 目标解析、manifest 校验 | F16 |
| `files` | FileObject、存储适配器、上传/下载/重命名/归档/版本/配额 | F40/F32 |
| `notifications` | 站内通知、偏好、未读计数、幂等去重、权限过滤 | F33 |
| `todos` | TodoTask 打开/完成/改派/查询、权限过滤 | F39 |
| `ai` | LLM 客户端（OpenAI 兼容，超时/重试/降级）、版本化提示词；P1 不接 embedding | F17/F18/F4 |
| `gateway` | `/app/:appKey/*` 代理：会话/CSRF 校验、剥离客户端 `X-Xingyu-*`、签发上下文头、按活跃部署路由 | F16 |
| `jobs` | pg-boss 初始化、outbox-dispatcher、handler 注册、对账与清理 | F9 |

**依赖方向（评审门禁）**：`portal` 只依赖 `capability/actions/ai/audit`；`dev` 依赖 `generator-core`、`apps`（只读）、`audit`、`notifications`、`todos`、`files`；`apps` 依赖 `capability`、`audit`、`notifications`、`todos`。业务应用代码**不是**平台 Nest 模块。

模块内保持 `controller → service → repository` 薄分层：controller 只做 Zod 校验与守卫调用；service 放业务规则、状态机、护栏判定、事务边界；repository 封装 Prisma 查询。禁止在 service 里散写 raw SQL（迁移与 RLS 策略除外），只读复杂查询用 `$queryRaw` 且必须参数化。

### 4.2 鉴权、RBAC 与护栏服务

- **会话**：Cookie `xingyu_session`（HttpOnly / Secure(生产) / SameSite=Lax / Path=/），`SESSION_SECRET` 只在 api；写方法（POST/PUT/PATCH/DELETE）校验 `X-CSRF-Token`，失败 403 `csrf_failed`（C7）。
- **权限码（25 项，C3 §3；含 C3-2026-12-22-01）**：业务 5（`trip.request.create/cancel/approve/reject/read_all`）、开发 12（`dev.request.create`、`dev.spec.edit/confirm`、`dev.plan.edit/comment/confirm`、`dev.code.generate/edit/review`、`dev.test.run/confirm`、`dev.report.view`）、应用 3（`app.deploy/rollback/offline`）、平台 5（`platform.capability.write/audit.read/identity.manage/todo.reassign/model.manage`，`platform.model.manage` 仅 `platform_admin`）。权限每请求从 DB 加载，撤销立即生效；角色种子 5 个：`platform_admin` / `developer` / `requester` / `employee` / `approver`（P1 允许兼岗，动作写 `actor_role` 审计；P2 收紧角色分离）。
- **`/me`**：返回当前用户 `permissions`，前端按此做落地判定与开关显隐（§7.2.2）；前端判定只是体验，API 侧强制 403 `forbidden`。
- **模型配置管理（C3/C7/C8-2026-12-22-01；实现待落库）**：权限 `platform.model.manage`（仅 `platform_admin`；`platform.audit.read` 不满足）；`/api/v1/admin/model-configs` 系（GET 列表 / POST 新建 / PATCH / DELETE / `POST /:id/test`）；租户级 `model_configs`（#30，API key 仅 AES-256-GCM 密文、响应仅 `hasApiKey` + `apiKeyLast4`）；共享 `ModelConfigResolver` 顺序：租户启用默认配置 → env `LLM_*` → null（F4 门户 2s 上限、F17/F18 min(timeoutMs, 60000)）；F17 `POST /dev/sessions/:id/messages` 同步 LLM，失败 / 未配置 503 `model_unavailable` 不落行，`PATCH .../spec` 手工编辑，`POST .../spec/confirm` 需 `Idempotency-Key` 且 `missing_items` 非空 409 `conflict`；不新增 `SPEC_DRAFT`（`DRAFT` 即对话 + 草稿，`module_specs.status=draft`）。
- **部门模型（G-02，PM 2026-12-20 裁定）**：P1 为**单部门模型**（`users.department_id`），一个用户只属一个部门；**不支持跨部门兼职**。审批人的"本部门待审批"数据范围直接取 `users.department_id` 快照，不建多对多部门关系表。
- **护栏服务 `DevGuardService`**：服务端强制，不只靠 UI。**G2 确认前校验 DesignPlan 必填项（字段 / 状态机 / 权限矩阵）：`missingItems` 非空则标出缺项并禁止确认（422 `validation_failed` 或 409），要求重生成或补充（PRD §5.4 #16、架构 §8.1）**；未确认方案调 F20 → 409 `guard_plan_not_confirmed`；代码未通过 G3 review 进入测试 → 409 `guard_code_not_reviewed`；未过 G4 部署 → 409 `guard_test_not_confirmed`（**冻结为 409**，替代 PRD 原 403/409）；产物被篡改 → 409 `hash_mismatch` / `stale_report`。每次违反写 `dev.guard.violation` 审计。
- **错误体**：统一 RFC 7807（`application/problem+json`），22 个错误码见 C7 §2；全局异常过滤器表驱动测试覆盖全部码。

### 4.3 数据库隔离、RLS GUC 与跨进程上下文

**Q14 每应用隔离（PM 2026-12-20 采纳，排 W2 最前端、不晚于 F16）——以最新 C4 §0 为准**，架构 §2.3 第 3 条"共享 public schema + 表前缀"为旧口径，已被取代：

- 每应用一个 schema `app_<key>`（`-` 换 `_`，如 `app_trip_request`），owner = `xingyu_migrator`，`REVOKE ALL ON SCHEMA ... FROM PUBLIC`；应用自有表全部建在此 schema，平台表只在 `public`。
- 每应用运行角色 `xingyu_app_<key>`（`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`），由 deploy-runner 部署时幂等创建/更新密码，仅注入该应用容器 `DATABASE_URL`；对其他 schema（含其他应用）**无任何权限**。
- 连接串 `postgresql://xingyu_app_<key>:<pwd>@postgres:5432/xingyu?schema=app_<key>`（`?schema=` 置 `search_path`）；迁移由 deploy-runner 以 `xingyu_migrator` 连接，事务内 `SET LOCAL search_path TO app_<key>, public`，记录写 `public.app_schema_migrations`。
- 平台 `api`/`worker` 用 `xingyu_app` 仅访问 `public` 平台表。

**RLS GUC 契约（C4 §3）**：`app.tenant_id`、`app.user_id`、`app.permissions`（逗号分隔升序去重）、`app.is_system`（仅内部 job，业务请求恒不设）。一律 `set_config(..., true)` **事务本地**，禁止 session 级；无上下文时策略拒绝（0 行 / WITH CHECK 失败）而非放行。`@xingyu/app-sdk` 提供 `withUserContext` / `withSystemContext`，业务 handler 禁止使用后者（lint 规则拦截）。

**残余风险（如实记录）**：① GUC 可被应用代码 `set_config` 伪造 → P1 依赖单租户自托管，P2 每租户库/角色；② 应用间网络互访 → 每应用派生 HMAC 密钥已堵伪造头（见 §4.4），per-app 网络隔离为 W2 可选加固；③ 沙箱不注入真实密钥并加 env 断言（W2 验证）。

### 4.4 网关 HMAC（每应用派生密钥）

网关 → 应用上下文头与签名（C2 §1）：

```
appSecret = lower_hex_hmac_sha256(GATEWAY_MASTER_SECRET, "xingyu-gateway-v1:" + appKey)
canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"
signature = lower_hex_hmac_sha256(appSecret, UTF-8(canonical))
```

- `GATEWAY_MASTER_SECRET` 只在 `api`（≥32 字节随机），**不下发应用容器**；deploy-runner 只把该应用的 `appSecret` 注入该容器 env `GATEWAY_HMAC_SECRET`。应用只能签自己的上下文，无法为其他应用签头。
- **编码坑（必读）**：`appSecret` 是 64 字符 **hex 字符串**，作为 HMAC key 时直接用该字符串的 ASCII 字节（Node `createHmac('sha256', appSecretHex)` 即正确）；**禁止** `Buffer.from(appSecretHex, 'hex')` 还原成 32 字节，否则签名对不上 C2 测试向量。
- `canonical` 首行 `appKey` 防跨应用重放；验签时校验首行 == 自身 appKey；时间戳 ±60s 窗口；失败 → 401 `unauthorized`。
- 网关**先剥离全部客户端 `X-Xingyu-*` 头**（大小写不敏感）再附加签名头；转发到应用容器时**同时剥离 `Cookie` 与 `Authorization`**（应用不需要平台会话，且已有签名头携带完整上下文），防平台会话令牌暴露给生成代码。
- 密钥轮换 master 后必须**全量重部署**（已部署容器 env 仍是旧派生值）；架构 §2.3 约定双密钥窗口 5 分钟。
- **请求体上限**：由 Fastify 全局 `GATEWAY_MAX_BODY_MB`（默认 20MB）承担；**Caddy 未加 `request_body` 限额**（入口不提前截断，统一由 api 返回业务错误）。
- 沙箱不注入真实密钥，用固定 fixture `testing-gateway-master-0001`；测试向量已独立重算验证正确（附 C2 完整向量表）。

### 4.5 同事务审计 / 通知 / 待办

`@xingyu/app-sdk`（C2 §2）在 `withUserContext` 事务内提供：

- `auditRecord(tx, e)` → 写 `public.audit_events`（append-only，带 `eventType/capabilityKey/params/beforeData/afterData/confirmationId/result` 等，脱敏后写入）。
- `notify(tx, n)` → 写 `public.notifications`，`dedupe_key` 幂等（`UNIQUE(tenant_id,user_id,dedupe_key)`），按 `required_permissions` 与用户偏好过滤收件人。
- `todoOpen(tx, t)` / `todoComplete(tx, c)` → 部分唯一索引保证同一 `ref+type+user` 至多一条 open；完成按 `refType/refId/type/userIds` 匹配 open → done。
- `runMigrations({dir, migrateDatabaseUrl, appKey})` → 按字典序执行 `NNNN_*.sql`，单文件一个事务，写 `app_schema_migrations` 校验 checksum。

**铁律**：业务写 + audit + notify + todo 在**同一事务**，任一失败全部回滚（W2 集成测试模拟失败后无残留）。禁止在事务内做远程调用/发 MQ/调第三方。

**隐私口径（NFR8，DG-10）**：门户输入原文 / 业务申请事由原文**不落分析表**（只存哈希 / 长度，分析埋点 P1 用管理端查询 + 导出 CSV、不建分析表）；对话原文（`dev_messages`）脱敏存储，保留期由 `DEV_MESSAGE_RETENTION_DAYS` 可配置；审计参数脱敏后写 `audit_events`；密钥不入库不入日志（见 §3）；demo/种子数据无真实信息。

### 4.6 队列、幂等与 runners

**队列（C5 §1，pg-boss）**：

| 队列 | payload | 生产 → 消费 |
|---|---|---|
| `dev.plan.generate` | `{tenantId, sessionId, specId, planId}` | api → worker |
| `dev.test.run` | `{tenantId, testRunId}` | api → sandbox-runner |
| `app.deploy` | `{tenantId, deploymentId}` | api → deploy-runner |

- `singletonKey` = 业务主键（planId/testRunId/deploymentId），重复入队不重复执行；队列级 `retryLimit=0`（业务状态机自管重试）；worker 崩溃由 pg-boss 过期重投（expireInMinutes 沙箱 15 / 部署 20 / 方案 5）；payload 用 Zod parse，非法 → 标失败 + 审计（`queue/invalid-payload-audit.ts`：带合法 `tenantId` 时在租户事务写 `dev.step.failed` 审计、reason `internal_error`，否则仅记日志；worker 与两个 runner 共用 `onInvalidPayload` hook），不重试。
- **幂等**：写接口支持 `Idempotency-Key`（C7 §3），表 `idempotency_keys` 唯一 `(tenant_id, key)`，存 `key → (request_hash, status, response)` 24h；同 key 同 body 重放返回原响应，同 key 不同 body → **409 `conflict`**（PM 2026-12-20 裁定；C8 §2.8 备注已改）。部署另有 `pg_advisory_xact_lock` + 部分唯一索引互斥（`deploy_in_progress`）。

**API 路径（PM 2026-12-20 裁定，以 C7 §3 为准）**：部署触发 `POST /api/v1/apps/:key/deployments`（body `{codeVersionId}`）、回滚 `POST /api/v1/apps/:key/rollback`、下线 `POST /api/v1/apps/:key/offline`；门户准备 `POST /api/v1/portal/actions/prepare`、执行 `POST /api/v1/portal/actions/execute`（body `{ confirmationId, comment? }`，C7-2026-12-21-01，见下条）、确认单取消 `POST /api/v1/portal/actions/confirmations/:id/cancel`。架构 v1.1 旧写法作废。

**门户 execute 与 `comment`（C7-2026-12-21-01 / 架构 v1.0.1，2026-12-21 PM 裁决方案 a）**：`POST /api/v1/portal/actions/execute` body = `{ confirmationId: string, comment?: string }`。`comment` trim 后 ≤500 字（超长 → 422 `validation_failed`，field `comment` code `max_length`）；服务端按该能力 ModuleSpec `stateMachine.transitions[].commentField`（如 `approvalComment`）映射写入内部 tool 的 `params[commentField]`（C6 §3 内部 tool body 仍为 `{ params, confirmationId }`）；**`comment` 不参与 `params_hash`**（仍只对 `prepare` 的 `params` 计算）；`commentRequired: true`（如 reject）缺 `comment` 或空白 → 422 `validation_failed`（field `comment` code `required`），不消耗确认单；能力 / 转移未声明 `commentField` 时忽略 `comment`；`comment` 计入 `Idempotency-Key` 的 body 比较（同 key 不同 `comment` → 409 `conflict`）；除 `comment` 外不接受任何客户端改参；prepare 时若 `params` 中出现 `commentField`（如 `approvalComment`）→ 422 `validation_failed`（field `commentField` code `invalid`），execute 带 `comment` 时映射写入 tool `params[commentField]`、不带时 tool 收到的 `params` 无该字段（Q-5，不接受客户端在 prepare 预填）。`confirm_action` 响应中 `params` / `summary` / `expiresAt` 必填，`capabilityName?` / `commentRequired?` 为可选说明性字段（缺省前端按 `capabilityKey` / `JSON.stringify(params)` / 非必填降级）。

**动作确认单（F5，PM 2026-12-20 裁定）**：有效期 **5 分钟**（PRD v1.3 F5；`action_confirmations.expires_at = created_at + interval '5 minutes'`）；状态集 `pending | used | expired`——平台调用前校验 `confirmationId` 属于当前用户、动作、参数 hash 一致且 `pending` 未过期；应用只原样写入审计、不自行核销；平台在成功响应（200）后**同事务置 `used` + `used_at`**，失败不核销可重试至过期，过期由清理任务标 `expired`。内部 tool 调用 `POST /app/<appKey>/internal/tools/<capabilityKey>`（C2 §3）超时 5s，超时/网络失败标 `failed`、不自动重试（防重复执行）。

**W3 第二批后端实装（2026-12-21，`5c873e4` + 复审修复 `acc4126`，PR #167 合并 `3a2bddd` / head `458ade5`）**：

- **门户五态与确认单（已实装）**：`POST /api/v1/portal/route`（body `{ utterance }` trim 1–500 字）返回 `navigate` / `confirm_action` / `clarify` / `denied` / `fallback`（别名快路径 → LLM 选候选（2s 超时）→ 词法降级；denied 统一文案不泄露能力名）；route 不写业务数据，只建确认单 + 写 `portal.route` 审计（`candidate_keys` / `chosen_key` / `route_kind` / `confidence` / `model` / `latency_ms` / `degraded` / `utterance_hash` / `utterance_length`）；`GET /api/v1/portal/menu` 按实时权限过滤；`POST /api/v1/portal/actions/prepare`、`POST /api/v1/portal/actions/execute`、`POST /api/v1/portal/actions/confirmations/:id/cancel` 已实装。确认单建单时把 `params` / `summary` 落库（迁移 `20261221000200_action_confirmation_params`），execute 从服务端存值读取 params 并校验 `params_hash`，客户端不可改参。
- **execute 幂等与 R-7 `comment`（已实装）**：`Idempotency-Key` 必填（`[A-Za-z0-9_.:-]{1,128}`）；`comment` trim 后 ≤500 字（超长 422 `validation_failed`，field `comment` code `max_length`）；按 `stateMachine.transitions[].commentField` 写入内部 tool `params`，不入 `params_hash`，但计入请求 hash（同 key 同 body 24h 重放原响应，同 key 不同 body 409 `conflict`）；`commentRequired` 缺 / 空白 → 422 `validation_failed`（code `required`），释放幂等占位且不核销确认单；他人 / 不存在确认单 404 `not_found`；已使用 → 409 `invalid_transition`；过期（校验时发现时置 `expired`）→ 409 `invalid_transition`；成功后同事务置 `used` + `used_at`、写 `action.execute` 审计（`confirmationId` / `capabilityKey` / `commentProvided` / 可选 `upstreamAuditId`）并缓存响应 24h。`cancel`：未使用 → 置 `expired` 返回 `{ ok: true }`；已过期 → 幂等 200 `{ ok: true }`；已使用 → 409 `invalid_transition`；**偏差记录**：`cancel` 不写审计事件（C8 §5 未定义 cancel 事件，后续如需审计由契约变更补）。
- **门户 / 动作限流（Q-1，`acc4126`）**：`POST /api/v1/portal/route` 与 `POST /api/v1/portal/actions/execute` 进程内每用户（`tenantId:userId`）60s 滑窗；env `PORTAL_RATE_LIMIT_PER_MIN`（默认 20）/ `PORTAL_ACTION_RATE_LIMIT_PER_MIN`（默认 30；空 / 非法 / ≤0 回落默认，`.env.example` 只列名，compose `api` 透传）；鉴权通过后、入参校验 / 业务 / LLM / DB 写之前判定，超限 429 `rate_limited`（`application/problem+json`）；execute 幂等重放也计 1 次；进程内 Map 不淘汰空闲 key（P1 单 api 实例可接受，W2 多实例再优化）；`prepare` / `cancel` 暂未挂限流（记 §9.12 W2 待办）。
- **管理只读端点（契约 §7.11 路径，R-8，已实装）**：`GET /api/v1/admin/audit/events`（`platform.audit.read`；`actorId` / `eventType` / 游标分页；旧 `/api/v1/admin/audit-events` 已移除 → 404）、`GET /api/v1/admin/dev/sessions`（`platform.audit.read`，只读全租户）、`GET /api/v1/app-deployments/:id`（`app.deploy`；返回 `DeploymentLogs { deploymentId, items, truncated }`，日志 ≤1MB 截断 + 脱敏；`/api/v1/apps/:key/deployments/:id/logs` 仅兼容别名）、`GET /api/v1/admin/todos`（登录 + 本人 + 按待办类型过滤权限）、`GET /api/v1/admin/files`（登录 + 可访问文件规则，复用 `files.listAccessible`）、`/api/v1/admin/{users,roles,permissions,capabilities}`（只读；`platform.identity.manage` / `platform.capability.write`）、`/api/v1/apps`、`/apps/:key`、`/apps/:key/deployments`（`app.deploy`）；审计参数与部署日志经 `admin/redact.ts` 脱敏（敏感键与连接串 / Bearer / key=value 文本）。
- **OpenAPI**：`GET /api/openapi.json` 实装（`openapi.ts`）：非 production 公开 200；production 必须有平台管理员会话（`platform_admin` 或任一 `platform.*` 权限）——无 / 无效会话 401 `unauthorized`，非管理员 403 `forbidden`，`OPENAPI_ENABLED` 不绕过。根命令 `pnpm gen:types`（`dump-openapi.ts` + `openapi-typescript`）离线导出并生成 `packages/api-types/src/openapi.d.ts`；CI `quality` 增 `pnpm gen:types` + `git diff --exit-code` 无 diff 检查。
- **outbox 防重投（R-6）**：三张源表 stale 扫描加 `NOT EXISTS (pgboss.job 同 name + singleton_key 且 state ∈ created/retry/active/completed)`；`resolveJobRelation` 自动探测 job 表所在 `pgboss*` schema（兼容多 schema / 测试角色）。
- **runner 加固（R-1..R-3）**：`buildDockerRunArgs` 要求 `network` 必填（`none` 或 `xingyu-*`）、默认 `--user 1001:1001`；docker run 镜像白名单 `ghcr.io/<ORG>/xingyu-app-{builder|runtime|sandbox-test}:<tag>`（`ORG` 默认 `RainManGO`）与 `postgres:17`；`--pull never`；`FORBIDDEN_ENV_KEYS` 扩展（+ `ADMIN_DATABASE_URL` / `TEST_DATABASE_URL` / `SEED_TEST_DATABASE_URL` / `POSTGRES_PASSWORD` / `COOKIE_SECRET`，并按后缀拦 `*_MASTER_SECRET` / `*_API_KEY`，例外 `GATEWAY_HMAC_SECRET`）。
- **compose**：`api` 增 `user: 1000:1000`、挂 `xingyu-data:/data/files` + `FILE_DATA_DIR=/data/files`、透传 `LLM_ENABLED` / `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` / `LLM_TIMEOUT_MS`（与 worker 同写法，Q-2）与 `PORTAL_RATE_LIMIT_PER_MIN` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN`；`migrate` 增 `user: 1000:1000`（仍未实跑）。
- **迁移**：`20261221000200_action_confirmation_params`（`ALTER TABLE action_confirmations ADD COLUMN IF NOT EXISTS params jsonb NOT NULL DEFAULT '{}'::jsonb, ADD COLUMN IF NOT EXISTS summary text NOT NULL DEFAULT ''`；只加列，符合 C4 加法白名单；契约 C8-2026-12-21-01 已登记）。

**worker（`node dist/worker.js`，W2 骨架）**：`DATABASE_URL` 必填（缺失 fail closed 退出 1）；启动 `startPgBoss` + 幂等 `ensureQueues(ALL_QUEUES)`，`startOutboxDispatcher` 默认每 5s 扫描（`WORKER_OUTBOX_INTERVAL_MS` 可调，`WORKER_OUTBOX_DISABLED=1` 关闭；扫描短事务用系统上下文 `app.is_system=true` 解 FORCE RLS，提交后再 `boss.send`）；消费 `dev.plan.generate`（`localConcurrency=1`）；当前 `stubPlanGenerate` 占位（不改 `design_plans` 状态、不写假产物，TODO W2），清理 / 对账为占位（TODO W2）；SIGINT/SIGTERM 优雅停止退出 0。compose 中 worker 仅 `xingyu-net`、非 root（`user: 1000:1000`）、持 `DATABASE_URL` + `LLM_*`，无 `SESSION_SECRET` / `GATEWAY_MASTER_SECRET` / `MIGRATE_DATABASE_URL`，不挂 `docker.sock`。

**deploy-runner（`RUNNER_ROLE=deploy`）**：挂 `docker.sock` + `xingyu-data:/data`，持 `MIGRATE_DATABASE_URL`。流程：claim + advisory lock → 物化文件 → 离线 builder 构建（2C/2GB/4min）→ `pg_dump` 备份 + 逐文件迁移（单文件事务）→ 启动 app 容器（1C/1GB、无端口、`xingyu-apps`）→ 轮询 `/healthz`（**生产部署 60s 超时**；沙箱 30s 见 §9.3）→ **单事务**切流（healthy、旧版 superseded、`active_deployment_id`、能力注册、审计、PUBLISHED→PORTAL_MATCHABLE）→ 停旧容器。失败旧版继续服务；回滚 = 新建 `mode=rollback` 记录复用旧 `dist/`，走同一事务。

**sandbox-runner（`RUNNER_ROLE=sandbox`）**：并发=1，一次性容器组（builder/test/app/临时 PG），`--internal` 网络无外网无端口；沙箱容器不注入平台 DB 凭据/模型 key/docker.sock；关键用例由 `templates/app-base/tests/critical/` 固定维护、断言来自规约（**不由 AI 生成**）；`report.json` 判定见 C5 §2；fail closed，任意失败不产出"通过"的 TestReport；`finally` 清理 + 启动对账孤儿资源。

### 4.7 文件存储、模型调用降级与 G1–G4 护栏

- **文件（F40/F32）**：`FileStorage{put,get,delete}` 接口，P1 仅 `LocalDiskStorage`（`/data/files/<tenantId>/<rootId>/<version>`，临时文件 + rename，目录 0700，`storage_key` 服务端 uuid）；默认单文件 ≤10MB、白名单 jpg/png/webp/pdf、单业务对象 ≤5 附件（`ATTACHMENT_MAX_COUNT_PER_REF`）、租户配额 1GB（env 可覆盖）；下载鉴权后流式 + `nosniff` + `Content-Disposition: attachment` + `Cache-Control: private, no-store`，写审计。
- **LLM（F17/F18/F4）**：`LLM_BASE_URL`/`LLM_MODEL`/`LLM_API_KEY`（本地 DeepSeek 可留空走降级），OpenAI 兼容 `/chat/completions`；F17/F18 超时 60s、F4 超时 2s，重试 1 次，结构化输出 Zod 校验；**F20 零 LLM**。无模型降级：F17 手工填规约表单，F18 模板吐最小方案并标 `generatedWithoutModel`，门户走菜单兜底（模型不可用时菜单可用率 100%）。
- **G1–G4 护栏**：服务端强制（见 §4.2），审计事件 `dev.spec.confirmed`/`dev.plan.confirmed`/`dev.code.review.approved`/`dev.test.confirmed`，全部绑定 artifact 版本 + `content_hash`；冻结产物不可原地修改，改动走新版本。
- **Review 超时（G-01，PM 2026-12-20 裁定）**：P1-M 待办**常驻**（不因超时自动完成）+ 创建时发一次通知；超时**不重发、不自动通过**；超时后的重发提醒机制列 P1.5 补。
- **熔断与限流（G-06，PM 2026-12-20 裁定）**：P1-M **不设独立熔断器**；LLM 超时/失败即走降级（降级即熔断语义），F17 抽取失败返回 503 `model_unavailable` 可重试、F18 文本/门户选候选走降级不报错；限流（登录/LLM/门户）返回 429 `rate_limited`（起点值 env 可调）。

---

## 5. 数据库开发规范

> 本节由后羿主笔。依据：最新 C4（含 Q14 每应用隔离）、C8、架构 §4.2/§6.4、PRD §10。

### 5.1 Prisma 基线与迁移

- 平台自身迁移：`apps/api/prisma/migrations/`，`prisma migrate deploy`（`MIGRATE_DATABASE_URL`），与应用迁移 `app_schema_migrations` **分开**。已落 4 个迁移：`20261220000000_init`、`20261221000000_rls_indexes_grants`、`20261221000100_pgboss_schema`、`20261221000200_action_confirmation_params`（`action_confirmations` 增 `params jsonb NOT NULL DEFAULT '{}'` / `summary text NOT NULL DEFAULT ''`，W3 第二批 `5c873e4`；契约 C8-2026-12-21-01 已登记）。
- 表数口径（PRD §10、C8 §1；含 C8-2026-12-22-01）：**30 张新建/改造平台表（含 `idempotency_keys`、`model_configs`）+ 1 视图 `user_directory`（非表）+ 2 张应用自有表**（`trip_requests`/`trip_request_events`，建在 `app_<key>` schema，不计入 30）；既有未改核心表 `tenants`/`sessions` 不计入。新增表 #30 `model_configs` 与 `module_specs.missing_items` 已在 C8-2026-12-22-01 契约定义，平台迁移待落库（当前已落 4 个迁移）。
- 所有含 `tenant_id` 的业务表：`ENABLE + FORCE ROW LEVEL SECURITY` + 租户策略（`USING` + `WITH CHECK` 同断言）。
- 关键索引/约束（C8 §4）：`module_specs(session_id,version)` 唯一、`design_plans(session_id,version)` 唯一、`code_versions(session_id,version)` 唯一、`dev_confirmations(session_id,gate,artifact_id,content_hash)` 唯一（W1-10 拟改为去 `content_hash`）、`code_version_files(code_version_id,path)` 唯一、`code_reviews` 部分唯一 approved、`test_reports(test_run_id)` 唯一、`notifications(tenant_id,user_id,dedupe_key)` 唯一、`todo_tasks` 部分唯一 open、`idempotency_keys(tenant_id,key)` 唯一、`app_deployments` 部分唯一活跃、`capability_aliases(tenant_id,alias_normalized)` 唯一。

### 5.2 应用迁移：只许加法 + DDL 白名单

- 位置 `migrations/NNNN_<slug>.sql`，字典序执行；单文件一个事务（`BEGIN; SET LOCAL search_path TO app_<key>, public; <file>; INSERT INTO public.app_schema_migrations(...); COMMIT;`）。
- **只许加法**：`CREATE TABLE [IF NOT EXISTS]`、`CREATE INDEX [IF NOT EXISTS]`（禁 `CONCURRENTLY`）、`ALTER TABLE ... ADD COLUMN`（nullable 或常量默认）、`ENABLE/FORCE RLS`、`CREATE POLICY`、`GRANT`（仅本应用角色）、`COMMENT ON`。
- **禁止**：`DROP`/`ALTER COLUMN TYPE`/`SET NOT NULL`/`RENAME`/`TRUNCATE`/任何 DML/`CREATE EXTENSION`/`ALTER ROLE`/`GRANT TO PUBLIC`/事务控制语句/`SET search_path`/`DO $$` 动态 SQL（C4 §2）。破坏性变更留 P2 expand/contract。
- checksum 校验：已应用文件再次出现且 checksum 不一致 → `migrate_failed`(`checksum_mismatch`) + 审计 `app.migration.blocked`；迁移前 `pg_dump` 备份（保留最近 **3 份**，env 可调；架构 v1.1 旧稿 5 份作废，见架构文档 §16.4），备份失败不迁移。
- 角色（Q14）：`xingyu_migrator`（owner，跑平台与应用迁移）/ `xingyu_app`（平台 api/worker，仅 `public`）/ `xingyu_app_<key>`（每应用运行角色，仅 `app_<key>` 最小权限）。`docker/init-db.sql` 建角色 + `pgcrypto`/`pg_trgm` 扩展 + 默认权限。

### 5.3 种子与测试数据

`prisma/seed.ts` 落权限码（25 项，含 `platform.model.manage`）与 5 个角色种子（C3 §3），demo 2 部门 3 账号 + 出差申请书签；权限每次请求从 DB 加载，撤销立即生效。测试数据用独立 schema 或事务回滚隔离，不污染种子。

---

## 6. 生成器与模板开发

> 本节由后羿主笔。依据：架构 §5、C1/C3/C5、ADR-04。

- **generator-core**（`packages/generator-core`）：`schema.ts` 用 Zod 定义 ModuleSpec/DesignPlan（W1 冻结），`hash.ts` 实现 `canonicalJson`/`code_hash`/`diff_hash`（C3 §4，**5 个测试向量我已独立重算全部正确**，含 C2 签名向量）。CLI `xingyu-gen` 输出到任意目录。
- **F20 零 LLM**：代码生成完全由模板 + 规约驱动（LLM 只在 F17 规约抽取与 F18 方案文本）；产物映射见架构 §5.3：`schema.prisma`（只用于 `prisma generate`）、`migrations/0001_init.sql`（DDL + RLS + GRANT）、`src/modules/<module>/*.ts`（状态机→service 方法 + 条件更新 `WHERE id/status/version` 影响行数≠1→409）、`web/src/pages/*.tsx`、`tests/critical/*`、`capability-manifest.json`、`xingyu.app.json`。
- **artifact-validator**（F20/手改/重生成统一调用）：路径白名单（无 `..`/绝对路径）、扩展名白名单、禁二进制、单文件 ≤512KB/总 ≤5MB/≤200 文件、`package.json` 依赖 ⊆ 模板锁定集、禁 `child_process`/`eval`/`new Function`/npm 生命周期脚本、权限码 ⊆ 规约、非 UTF-8/空文件拒；失败 → 422 `artifact_out_of_scope` + 审计。
- **templateVersion**：`<semver>+sha256.<12hex>`，对 `templates/app-base/**` + `packages/app-sdk/**` 文件按 C3 §4.2 规则取 `code_hash` 前 12 hex；固定 2 文件 fixture `0.1.0+sha256.a4d54d27d0f1`（已验证，测试向量不变）；仓库实际模板版本随模板文件变化，以 `node scripts/template-version.mjs` 为准（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`，或当前实际模板版本）。写入 `xingyu.app.json.templateVersion`，绑定 CodeVersion/TestRun/Deployment 与镜像 tag。升级模板 = 升版本 + 重建镜像，保留最近 3 个模板版本镜像。
- **镜像依赖预烧**：`app-builder`（预装锁定 `node_modules` + Prisma 引擎，构建 `--network none`）、`app-runtime`（Node 运行时 + 生产依赖 + app-sdk，也用于生产容器）、`sandbox-test`（+ Playwright/Chromium + 测试框架）；离线脚本 `scripts/offline-images.sh save|load`。GHCR 组织 `<org>` 暂用 `RainManGO`，W2 D2 前确认 actual owner（遗留项 L1）。

---

## 7. 前端开发详解

> 本章由鲁班主笔，依据 docs/prd.md v1.3 + ADR-11 + C6/C7 + W1-04；后羿仅做接口核对与编号调整。

### 7.1 目录结构与职责边界

```
apps/
  web-dev/        # Vite base /dev/，路由 basename /dev，独立构建产物
    src/
      main.tsx  App.tsx
      router/           # 路由表 + 守卫（见 §7.2）
      pages/            # 开发工作台（F17–F24 对话/规约/方案/线框/diff/报告）+ 管理后台只读页
      api/              # 薄封装（见 §7.3）：client.ts auth.ts
  web-portal/     # Vite base /portal/，路由 /portal/* + /login
    src/
      main.tsx  App.tsx
      router/           # 含 /login 路由
      pages/            # 门户首页（⌘K + 菜单兜底 + 五态/denied/确认执行）+ 应用页壳 + 我的应用
      api/              # 薄封装（同 §7.3，各自一份）
packages/
  ui/             # shadcn/ui 原语 + 主题 + 状态组件 + Layout + PageRenderer（W1-04 渲染器）
  api-types/      # src/index.ts DTO + src/openapi.d.ts（根 `pnpm gen:types` 离线生成，CI 校验无 diff）
```

职责边界（ADR-11 D-1/D-2/D-6）：

| 归属 | 内容 |
|---|---|
| `web-dev` | 开发工作台（会话列表、对话、规约/方案只读、线框预览、diff/文件级 review、测试报告、部署/回滚/下线、审计查询、能力列表） |
| `web-portal` | 登录页 `/login`、超级门户（⌘K + 菜单兜底 + 五态含 denied + `confirm_action` 执行）、已发布业务应用入口/页壳（`/app/:appKey/*` 由网关转发，前端只做入口/导航/返回） |
| `packages/ui` | 跨端复用的一切：Button/Dialog/Table/StatusBadge/Skeleton/Notice/EmptyState/NoAccess、主题、布局原子、`PageRenderer`、落地判定 helper（§7.2） |
| `packages/api-types` | OpenAPI 生成的类型，两端共用；**不抽公共 API client 包**——两端各留薄封装（§7.3） |

依赖方向：`web-dev / web-portal → ui + api-types`，共享包不反向依赖应用。业务应用页面渲染复用 `packages/ui` 的 `PageRenderer`（与开发端 F18 方案页同一渲染器）；线框 DSL 4 类页面不变。

> **前端当前进度（2026-12-21，PR #165 合并 `a51f7c2`）**：`packages/api-types` 占位类型已替换为真实 DTO（MeResponse / LoginResponse / DevSession / FileObject / Page 等）+ C8 管理端 DTO + 门户契约类型；`web-dev` 会话列表 / 详情接真实 `/api/v1/dev/sessions`（详情 404 回退占位），管理端只读页标注 11 条待补端点（文案对齐 §7.11），G1→G5 步骤条、ReadOnlyTableCard 套 6 个只读页；`web-portal` 门户首页字段按 gateway 契约对齐（route `utterance`、五态 `type`、`ConfirmExecuteRequest` 带 `comment?`、幂等走 `Idempotency-Key` 头；当时 route / execute / confirmations 仍走 `VITE_PORTAL_MOCK`，后端未实现（W3 第二批 `5c873e4` 已实装，见下段））；W2 视觉走查对齐（A1Star 星群线稿、TableColumn.align、PageRenderer money 列右对齐、errorText 白名单不透传后端 message、EmptyState compact / NoAccess 星群、门户 429 warning 不暴露 message、Esc 取消在途请求、确认弹窗标题与 5 分钟倒计时）。测试（CI merge `a51f7c2`）：ui 3 files / 53、web-dev 3 files / 15、web-portal 3 files / 18，0 skip。
>
> **前端当前进度（2026-12-21，W3 第二批 `602deff`）**：`web-dev` 会话详情 404 →「会话不存在」错误态、不再回退 MOCK（MOCK 仅显式 `VITE_SESSION_MOCK=true`）；管理只读页全部接真实 API（`ADMIN_ENDPOINTS` 对齐契约 §7.11：admin users / roles / permissions / capabilities / audit/events / todos / files、apps、apps/:key、apps/:key/deployments、app-deployments/:id、admin/dev/sessions；新增 `AdminRolesPage`；原「11 条待补端点」占位移除）；`web-portal` 确认弹窗提交前校验 `comment`（必填缺失 / trim 后 >500 字拦截，不提交不核销）、execute 409 / 429 失败文案、`aria-live` 无障碍；`packages/api-types` 增 `DeploymentLogs` 并重新生成 `openapi.d.ts`（`gen:types`）；门户默认 `PORTAL_MOCK_DEFAULT`（`VITE_PORTAL_MOCK !== 'false'`）仍为 MOCK，可页内切换真实接口（route / menu / execute / cancel 已对接真实端点）。测试（本地 / 后羿口径，PR #167 已合并 `3a2bddd`，CI 实测待回填）：web-dev 4 files / 21（`adminEndpoints.test.ts` 4、`SessionDetailPage.test.ts` 5、`client.test.ts` 6、`adminTypes.test.ts` 6）、web-portal 3 files / 24（`PortalHome.test.ts` 8、`client.test.ts` 9、`portalMock.test.ts` 7）、ui 3 files / 53。

### 7.2 路由表与守卫

#### 7.2.1 路由表（C6 §1）

| 路径 | 归属 | 说明 |
|---|---|---|
| `/` | Caddy | 302 → `/login`（ADR-12 修订，原 `/portal/`）；浏览器与 Electron 壳同一入口 |
| `/login*` | `web-portal` | 共用登录页；页面 shell 归运行端，登录/退出/CSRF 接口在平台 API `/api/v1/auth/*` |
| `/dev/*` | `web-dev` | 静态壳 + SPA fallback `/dev/index.html`，**无服务端路径门禁** |
| `/portal/*` | `web-portal` | 静态壳 + SPA fallback `/portal/index.html`，同上 |
| `/api/v1/*` | `api` | 含 `/api/v1/me`（返回 `permissions`）、`/api/v1/auth/*` |
| `/app/:appKey/*` | 网关 → 业务应用容器 | 前端只做入口/页壳；路径不剥前缀 |

未登录访问 HTML（`/dev/*`、`/portal/*` 等）→ 302 `/login?next=<原路径>`。

#### 7.2.2 登录落地 D-A（`packages/ui` 集中判定）

单一 `/login` 页面，加载后先调 `GET /api/v1/me`：

1. 未登录（401）→ 显示登录表单；登录成功后 `Set-Cookie` 同源 `xingyu_session`（`HttpOnly; Secure(生产); SameSite=Lax; Path=/`），再按下列规则落地。
2. 已登录访问 `/login`（含 `/` → 302 `/login`）→ 不再显示表单，直接按规则落地。
3. `next` 合法（相对路径：`/` 开头且非 `//`）→ 回跳原目标 URL；否则丢弃。
4. 无合法 `next` → 有任一 `dev.*` 权限 → `/dev/`；仅业务权限 → `/portal/`；兼岗默认 `/dev/`。

`resolveLanding(permissions, next?)` 放 `packages/ui`，两端共用，避免规则漂移。Electron 壳启动不带 `next`，走默认落地。

#### 7.2.3 `next` 校验（防开放重定向）

- 合法：`startsWith('/') && !startsWith('//')`；可含查询串与 hash。
- 非法：`https://evil.example`、`//evil.example`、`\evil`、纯相对路径、`javascript:` 等 → 丢弃，走默认落地。
- 前端校验与网关 302 的 `next` 生成规则一致（C6 §2），后端不做二次信任。

#### 7.2.4 两端切换入口（D-C）与守卫

- 开发端右上「进入门户」：`permissions` 含**任一业务权限**（非 `dev.*` / `app.*` / `platform.*` 前缀）即可见，**不写死示例权限码**（鲁班用 `isBusinessPermission()` 前缀排除法 helper；端点/路由守卫不变）。
- 运行端菜单底部「开发工作台」：仅含 `dev.*` 权限可见。
- 均按 `/me` 的 `permissions` 显隐；单击整页跳对应路径，同源 Cookie 自动带过，**不换会话、不二次登录**。
- 应用内路由守卫：`/dev/*` 需任一 `dev.*` 权限；无权限 → 渲染 `NoAccess` 通用空态 + 返回可用端链接（有业务权限显示「返回门户」，否则显示退出登录）；**不返回 404，无服务端路径门禁**。API 侧仍强制 403 `forbidden`。
- `/portal/*` 需任一业务权限（同 D-C 的 `isBusinessPermission()`）；仅含 `dev.*` / 无业务权限的已登录用户访问 → 渲染 `NoAccess`（按 PRD §5.3，不展示空壳）；
- `/app/:appKey/*` 由业务应用自身鉴权，不归两端前端。

### 7.3 API 访问层（两端各自薄封装）

两端 `src/api/client.ts` 各约 50 行，不抽公共包：

```ts
fetch(url, {
  credentials: 'same-origin',              // 同源 Cookie xingyu_session
  headers: { 'X-CSRF-Token': getCsrfToken(), ... },  // 写方法必带
})
```

- **CSRF**：登录/退出/CSRF 接口在 `/api/v1/auth/*`；写方法（POST/PUT/PATCH/DELETE）带 `X-CSRF-Token`（与 session 绑定），网关校验，失败 403 `csrf_failed`；前端不重复校验。
- **类型**：请求/响应类型从 `packages/api-types/src/openapi.d.ts` 引入——根命令 `pnpm gen:types`（后端 `dump-openapi` 离线导出 + `openapi-typescript`）生成，CI `quality` 用 `git diff --exit-code` 校验无 diff；`packages/api-types/src/index.ts` 为真实 DTO + C8 管理端 DTO + 门户契约类型（含 `ConfirmExecuteRequest.comment?`、`DeploymentLogs`）。
- **RFC7807 错误映射**：错误体 `{ type, title, status, detail, code, requestId, errors? }`（`Content-Type: application/problem+json`）。封装统一解析为 `{ code, message, requestId, fieldErrors? }`：`code` 用于 §7.4 的 `notice tone=danger` 文案映射；`requestId` 与响应头 `X-Request-Id` 一致，错误提示可附带便于排查；`errors[]` 仅 422/400 展开为字段级提示。
- **401 跳转**：任一请求 401 → 跳 `/login?next=<当前 URL>`（编码后，G-03：含路径与查询串），并在登录页显示「登录已过期」提示；**未完成表单不自动保存**。避免死循环——`/login` 页自身的 `/me` 401 不跳转。
- **幂等**：部署/回滚/确认门/门户执行等写请求带 `Idempotency-Key`（**C7 §3**）；同 key 不同 body → 409 `conflict`，前端按冲突提示，不自动重试。
- **注意**：网关转发到业务应用时剥离 `Cookie` 与 `Authorization`（C6），前端写业务应用数据走网关签名头，不在前端伪造平台凭据头。

### 7.4 状态与错误组件

统一状态组件在 `packages/ui`，`PageRenderer` 按 `ctx` 切换（W1-04 §4）：

| 状态 | 触发 | 渲染 |
|---|---|---|
| 加载 | `ctx.loading === true` | 渲染器内建 Skeleton：`table` 表头 + 3 行骨架；`fields` label + 骨架值；`status-badge` 中性骨架；**不是 DSL 块** |
| 空数据 | `ctx.data` 缺省（F18 只读预览） | `table` 渲染表头 + `emptyText`；`fields` 渲染 label + `—`；`status-badge` 渲染 `—`；`comment-list`/`attachment-list` 显示空态文案；**不渲染空白或假数据** |
| 失败 | `ctx.error = { code, message }` | 统一 `notice(tone="danger")`，文案取 C7 错误码中文提示：`forbidden`→「无权限查看」、`not_found`→「不存在或无权访问」、`app_unavailable`→「应用暂不可用」；不显示内部错误细节 |
| 运行态 | `ctx.data` 存在 | 真实数据 + 分页 + `ctx.actions`/`ctx.permissions`/`ctx.state` |

`notice` 只以文本节点渲染（禁止 HTML/脚本、无 `dangerouslySetInnerHTML`）；tone 仅视觉强调，label 必须保留（徽标不靠颜色单独表意）。键盘可达：按钮与行操作可 Tab 聚焦、焦点可见（shadcn Button 默认 ring）。

### 7.5 `packages/ui` 与 `PageRenderer` / 线框 DSL 消费规则

`PageRenderer` 签名（W1-04 §4）：

```ts
render(page: WireframePage, ctx: {
  data?, actions?, state?, permissions?,
  loading?: boolean, error?: { code: string; message: string }
})
```

纯函数渲染，不接受任意组件/HTML；未知块或字段 → 渲染占位 `notice` + 生成期 `validation_failed`（C7 422）。

消费规则（W1-04 §3/§4）：

- **4 类页面**：`list`（必含 `table`）、`form`（必含 `fields`）、`detail`（必含 `fields` + `status-badge`）、`action-dialog`（必含 `fields` ≥1 + `action-bar` 提交声明；取消按钮渲染器内置）。
- **7 类块**：`fields`、`table`、`status-badge`、`action-bar`、`comment-list`、`attachment-list`、`notice`；未知块一律拒绝。
- **`fields` 与 `FieldRef`**：`fields` 非空（`.min(1)`）；`FieldRef` 仅 `{ field, label?, required?, readonly?, placeholder? }` 5 键投影自 spec `FieldDef`；`field` ∈ spec `fields[].key`（系统字段白名单可引用但不可编辑）；`label`/`required` 省略时继承 spec；枚举选项与控件类型由渲染器按 `FieldDef.type` 取，DSL 不重复。
- **`action-bar` 渲染三条件**（全满足才渲染，否则不渲染——不是禁用置灰）：(a) 当前 `status` ∈ 该 action 对应 transition 的 `from`（内置 `create`/`view`/`cancel` 不要求状态机条件）；(b) 用户权限 ⊇ 能力 `permissionCode`；(c) `ownerOnly: true` 还要求 `createdBy === 当前用户`。
- **`status-badge`**：`field === spec.stateMachine.field`；`states` 可省略（取 spec states + `STATE_TONE` 统一映射）；填写则 `value` 集合必须严格等于 `stateMachine.states`，`label`/`tone` 可覆写；不一致 → `validation_failed`。
- **`format` 映射**：`money`→`money|integer`、`date`→`date`、`datetime`→`datetime`、`user`→`userRef`、`file`→`fileRef`、`status`→`stateMachine.field`（enum）、`text`→`text|string`；未知字段/format → 占位 `—` + 生成期 `validation_failed`。
- **分页**：`table.pagination.pageSize` 默认 20，与 C7 游标分页一致。
- **DTO 转换**：C3 字段为 camelCase、数据库列为 snake_case；转换发生在 app-sdk/DTO 层（网关不改写 body），渲染器只认 spec 字段 key，**不做逐字段映射**。

### 7.6 主题 / Tailwind / shadcn 约定与构建

- **主题**：按架构师（曹操）主题配置执行；Tailwind + shadcn/ui 原语集中在 `packages/ui`，应用内不各自定义主题 token。
- **白名单组件**：`Table`、`Form/Input/Select/Textarea/DatePicker`、`Badge`、`Button`、`Card`、`Alert`、`Separator`、`Skeleton`、`Avatar`（W1-04 §4）；自定义组件不进 `PageRenderer`。
- **Vite base**：`web-dev` = `/dev/`、`web-portal` = `/portal/`；路由 basename 与 base 一致；SPA fallback 由 Caddy 返回各自 `index.html`（W1-15）。
- **开发代理**：本地 `pnpm dev` 代理 `/api` 与 `/app` 到 `api:3000`（localhost），与生产同域路径一致；不在本地用跨子域。
- **环境变量**：平台 URL 仅 Electron 壳用 `XINGYU_PLATFORM_URL`（默认 `http://localhost:8080`）；Web 两端不读 env 决定 API 地址，统一相对路径 `/api/v1/*`。
- **构建**：根脚本 `pnpm -r lint/typecheck/test/build` 覆盖两应用与共享包；多阶段构建产出两份 dist 打进单 Caddy 镜像（`/srv/web-dev`、`/srv/web-portal`），不新增 compose 服务。

### 7.7 测试

| 层级 | 内容 |
|---|---|
| 单测 | `resolveLanding` 权限/next 矩阵（4 类账号 × 合法/非法 next）；RFC7807 解析；错误码文案映射 |
| 组件测试 | `PageRenderer` 用 `examples/wireframe-trip.json` 5 页（含 `trip-approve-list`）；4 类页面 × 7 块；预览态/加载态/失败态；空 `fields` 与未知块拒绝；`action-bar` 三条件；`format` 映射表逐行；Tab 焦点可见 |
| 集成/e2e | 登录落地：`/`、`/dev/any/deep`、`/portal/any/deep` 直达；非法 `next` 丢弃；两端切换不二次登录；无权限端 NoAccess 不 404；同源 Cookie 访问 `/api/v1/me`；写请求 CSRF |
| 兼容性冒烟（NFR4，DG-08） | 桌面 Web **≥1280px**；**Chrome / Edge 最新两个版本**；**中文**；两端切换入口通用判定（`isBusinessPermission()` 前缀排除，非 `dev.*`/`app.*`/`platform.*` 前缀即业务权限）用例 |
| 与 W1-26 衔接 | W1-26 验收脚本「一条命令起平台」后追加前端冒烟：`/dev/`、`/portal/` 登录落地/切换脚本（ADR-11 W1-23 CI 草稿要求），输出纳入验收报告 |

### 7.8 常见坑

1. **同源 Cookie**：`xingyu_session` 的 `Path=/` + SameSite=Lax 是两端共享的前提；切勿给两端设不同 domain 或跨子域（ADR-11 D-3 明确不采纳），否则登录态失效且 CSRF/CORS 复杂化。
2. **CSRF**：写请求必带 `X-CSRF-Token`；前端不能靠「同源」省略；网关剥离入站平台凭据头（`Cookie`/`Authorization`），前端不得伪造 `X-Xingyu-*` 头（会被剥离）。
3. **base path**：Vite `base` 与路由 basename 必须一致（`/dev/`、`/portal/`）；Caddy SPA fallback 指向各自 `index.html`；`/login` 路由在 `web-portal`，但 URL 无 `/portal` 前缀，勿把登录页放进 `/portal/*` 路由表。
4. **非法 `next`**：只接受 `/` 开头且非 `//` 的相对路径；`https://…`、`//host`、`\host` 一律丢弃，防开放重定向；前端校验与 C6 302 生成规则同源。
5. **角色判定**：落地与切换入口按 `permissions`（`/me`）判定，不按角色名硬编码（兼岗默认开发端）；前端守卫仅体验，API 侧 403 强制。
6. **渲染器边界**：`PageRenderer` 只消费 spec 字段 key 与 DSL 白名单；未知块/字段走占位 + `validation_failed`，不崩溃、不渲染假数据；`ctx.loading`/`ctx.error` 必须传入才触发对应态。

---

## 8. 桌面端开发详解

> 本章由张良主笔。依据：PRD v1.3 + ADR-12 + C6 根路由 `/` → 302 `/login`。一句话定位：**桌面端 = 一个加载平台同域 Web 两端的 Electron 壳**，零重写 UI、零后端改动、零新 compose 服务；P1 只出 macOS + Windows 未签名内部测试包。验收清单见 §9.5。

### 8.1 目录结构与独立入口

```
apps/desktop/
├── package.json          # @xingyu/desktop 0.1.0（独立 semver）, private, productName xingyu-desktop；scripts: build/dev/dist:mac/dist:win/typecheck/test/verify:artifact
├── electron.vite.config.ts  # 只编 main + preload；不配 renderer 构建（产物 out/，打包在 release/）
├── tsconfig.json
├── electron-builder.yml     # 打包配置（§8.4）
├── build/                   # 图标：icon.icns（W2 由 assets/brand/desktop-512.png 生成）
├── docs/desktop-package-ci.draft.yml  # 打包 CI 历史草稿（77f7bcb 已落独立 workflow `.github/workflows/desktop-package.yml`）
├── scripts/check-artifact.mjs  # 产物校验：release/ 下 app.asar 仅含 out/** + package.json，无源码 / .env / source map / 密钥
├── tests/                   # node:test：pages.test.mjs / security.test.mjs / state.test.mjs / artifact.test.mjs
└── src/
    ├── main/
    │   ├── index.ts         # app 生命周期、单实例、窗口、地址/连接/重试状态机
    │   ├── windows.ts       # window.json 尺寸位置读写与夹取
    │   ├── security.ts      # D-4 安全基线（导航/权限/证书/IPC 外链）
    │   ├── pages.mjs (+ .d.mts)  # 本地地址页 / 错误页 / 证书错误页（无 Electron 依赖）
    │   ├── pure.mjs (+ .d.mts)   # origin 归一 / 导航白名单 / 外链 / 权限判定
    │   └── state.mjs (+ .d.mts)  # resolveStartupOrigin / routeAfterLoadFailure / resolveLocalRoute
    └── preload/
        └── index.ts         # 仅 contextBridge 暴露 xingyu.openExternal
```

- `electron-vite` 只编译 `main` + `preload`，**不内置 renderer、不打包任何 Web 代码/静态产物**；`web-dev`/`web-portal`/`packages/*` 零改动，不 fork。
- devDependencies 白名单：`electron`（精确锁定 `X.Y.Z`，升级视同换包重测）+ `electron-builder` + `electron-vite` + `typescript`；运行时依赖 0。**P1 不引入 `@electron/fuses`**（改写二进制，移 P1.5）。
- W1 阶段为占位目录（仅 `package.json` + README）；W2 已落最小壳（张良，`cf2065f` / `81d9aa3`）：地址页 / 错误页 / 证书错误页、导航与安全基线、窗口记忆，以及 `tests/` 3 个 `node:test` 文件（页面、安全白名单、地址/连接/重试状态机）；PR #165（`08d981a`）补主框架 HTTP 5xx → 本地 `/error`（`webRequest.onCompleted`，仅主框架 / 当前 origin / 当前窗口；4xx 与子资源不改），`state.test.mjs` +6，`node:test` 34 通过；`77f7bcb` 落桌面打包独立 workflow + `check-artifact.mjs` + `extraResources` 图标，`artifact.test.mjs` +6，`node:test` 40 通过（本地实跑 40/40）。

### 8.2 启动加载流程

1. 解析平台地址：env `XINGYU_PLATFORM_URL` → `userData/config.json`；两者都无合法 http/https origin → 首屏本地「平台地址」页（输入框预填 `http://localhost:8080`，仅预填、不自动连接）；启动阶段首次连接失败回地址页并提示，成功加载过主框架后的运行期失败 → `/error`（§8.4）。
2. 创建单窗口（`webPreferences` 见 §8.3），`loadURL(平台根 /)`。
3. 平台根 `/` 由网关 302 → `/login`（C6；原 `/portal/` 已修订，否则 dev 用户被绕到门户）。
4. 由 **Web 登录页**调 `/me` 按 D-A 落地：有任一 `dev.*` → `/dev/`；仅业务权限 → `/portal/`；兼岗默认 `/dev/`；未登录显示登录页。**壳不判权限、不记上次端、不做深链、不做 `myapp://`。**
5. 会话：Chromium 加载同源 URL，`xingyu_session` 由 Electron 默认 `session` 持久化在 `userData`；页面 `fetch`（`credentials: 'same-origin'`）与 `X-CSRF-Token` 行为同 Chrome/Edge；壳不传 token、不读/写 Cookie。两端切换沿用 Web D-C 入口；**关窗 = 退出应用**（仅进程退出，**不清会话**；未主动登出时重启仍落对应端，与 §9.5 #3、PRD §5.3-D2 一致），主动退出走 Web `POST /api/v1/auth/logout` 回 `/login`（重启后未登录，PRD §5.3-D3）。

### 8.3 安全基线 D-4 逐条实现（强制验收，缺一不过）

| # | 基线 | 实现要点 |
|---|---|---|
| 1 | `webPreferences` | `contextIsolation:true`、`nodeIntegration:false`、`sandbox:true`、`webSecurity:true`、`allowRunningInsecureContent:false`、`nodeIntegrationInSubFrames:false`、`webviewTag:false`；不用 remote；生产 `devTools:false`（`app.isPackaged` 兜底移快捷键） |
| 2 | preload 最小 API | `contextBridge.exposeInMainWorld('xingyu', { openExternal: url => ipcRenderer.invoke('xingyu:openExternal', url) })`；不暴露 `require`/`fs`/`process`/`ipcRenderer` |
| 3 | IPC 白名单 | 仅注册 1 条 `ipcMain.handle('xingyu:openExternal', …)`；校验 scheme `{http,https,mailto,tel}` 后才 `shell.openExternal`；其余拒 |
| 4 | 导航白名单 | `will-navigate`/`will-redirect` 比对 `new URL(url).origin === 平台 origin`，非同源 `preventDefault()`；`setWindowOpenHandler` 一律 `deny`，壳内不开新窗口 |
| 5 | CSP | 平台 Web 响应头单一来源（Caddy 统一注入，W2 与 C6 同落），壳不改写不放宽；本地页自带 `<meta http-equiv="Content-Security-Policy" content="default-src 'self'">` |
| 6 | 权限默认拒绝 | `setPermissionRequestHandler` 与 `setPermissionCheckHandler` 全拒（定位/摄像头/麦克风/通知/剪贴板读取）；`<input type=file>` 原生框不受影响 |
| 7 | 证书错误 | `certificate-error` 默认拒绝 + 专用提示页，**无「继续访问」一键绕过**；自签/内网 CA 加入系统信任库，不在壳内关校验 |
| 8 | 其他 | 不注入 JS（不用 `executeJavaScript`）；单实例锁（`requestSingleInstanceLock`）；不写 Cookie/Token 到文件；不写遥测；本地错误页不回显堆栈/内部 URL |

### 8.4 地址页 / 错误页 / 窗口记忆 / 构建

- **地址页**：启动时无合法 env/config 地址，或启动阶段首次连接失败 → 本地地址页（输入框预填 `http://localhost:8080` 或已尝试地址，仅预填不自动连接），仅允许 http/https、校验单一 origin，存 `userData/config.json` 后连接；跨机内部测试走 HTTPS（`Secure` Cookie 在非 localhost HTTP 下不生效），壳不降级、不提供忽略证书开关。
- **错误页**：已成功加载过主框架后的运行期失败（`did-fail-load` 非证书错误 / 超时 / 断网）→ 本地原生错误页（通用文案 +「重试」重连当前 origin +「修改地址」），不暴露堆栈/URL；证书错误走 `/certificate-error`（无绕过）；**HTTP 5xx（PR #165 `08d981a` 已落）**：平台主框架返回 `statusCode ≥ 500` 时经 `session.defaultSession.webRequest.onCompleted` 监听（仅主框架、仅当前平台 origin、仅当前窗口），状态机 `shouldShowErrorPage` 判定后加载 `xingyu-local://local/error`，保留「重试」「修改地址」双入口；4xx 与子资源不改；证书错误仍走 `/certificate-error`；P1 不做离线缓存/离线模式/本地数据库。
- **窗口记忆**：初始 `1200×800`、最小 `1024×720`、可最大化；`close` 写 `userData/window.json`（不监听 `resize`），恢复时按显示器可用区域夹取防 off-screen。

```bash
pnpm install --frozen-lockfile
pnpm --filter @xingyu/desktop build       # electron-vite build → out/
pnpm --filter @xingyu/desktop test        # node --test tests/*.test.mjs（无需 Electron）
pnpm --filter @xingyu/desktop dev         # 本地开发（可开 devtools 排障）
pnpm --filter @xingyu/desktop dist:mac    # 本地 macOS dmg + zip（arm64/x64）
pnpm --filter @xingyu/desktop dist:win    # Windows nsis（x64），本地 macOS 无需 Windows（走 CI）
pnpm --filter @xingyu/desktop verify:artifact  # node apps/desktop/scripts/check-artifact.mjs --root apps/desktop/release
```

- Electron 二进制下载不通时设 `ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/` 与 `ELECTRON_CUSTOM_DIR=31.7.7`；mac 本地打包需 `apps/desktop/build/icon.icns`（由 `sips` 从 `assets/brand/desktop-512.png` 生成）。

- `electron-builder.yml`：`appId: com.xingyu.platform.desktop`、`productName: xingyu-desktop`、`asar: true`、`artifactName: xingyu-desktop-${version}-${os}-${arch}.${ext}`；mac dmg+zip（arm64/x64）、win nsis（x64）；**未签名、不公证**。
- **图标接入（Logo A1 定稿，2026-12-21）**：资源在仓库 `assets/brand/`，桌面壳不复制、从 workspace 根引用，保持单一来源。macOS `BrowserWindow({ icon: desktop-512.png })`，dmg 所需 `build/icon.icns` 由 `desktop-512.png` 生成并在 `mac.icon` 指向；Windows `BrowserWindow({ icon: desktop.ico })` + `win.icon` 指向 `assets/brand/desktop.ico`（已含 16–256 多尺寸）；`extraResources` 将 `assets/brand/desktop-512.png` 拷到打包产物 `Contents/Resources/assets/brand/desktop-512.png`（`app.isPackaged` 时 `index.ts` 从 `process.resourcesPath` 读取）。关于页/深色标题栏用 `lockup-cn-light/dark.svg`（浅底 light、深底 dark，不混用），配色 shadcn 黑 #09090B / 白 #FAFAFA。详见 `assets/brand/README.md`。
- 打包 CI 见 §10：独立 workflow `.github/workflows/desktop-package.yml`（`77f7bcb`；`Desktop Package`，`workflow_dispatch` / tag `desktop-v*` / main 路径触发；macos-latest `dist:mac` + windows-latest `dist:win`；`CSC_IDENTITY_AUTO_DISCOVERY=false`；跑 `check-artifact.mjs`；artifact 保留 30 天）；`ci.yml` 内 `desktop-package` 骨架 job（typecheck + build + 图标存在性检查）保留；tag 挂 Release 为 W3 后期项，W4 末交付可安装包。⚠ 本地 dev 可开 devtools 便于排障，**生产包（`app.isPackaged`）devtools 必须不可用**，验收以生产包为准。

### 8.5 已知限制 / 不做项

- P1 不做：Flutter/原生重写；独立账号/权限/接口；离线/本地缓存/本地数据库；托盘/开机自启/原生通知/原生菜单；`myapp://` 深链/多窗口；自动更新；代码签名/公证/企业分发；Linux 包；移动端。
- P1.5/P3 再做：代码签名与公证、自动更新、`electronFuses` 二进制加固；对外分发需另出 ADR。接受代价：安装包约 100MB+、内存高于原生（**未实测，打包后记录**）。
- 复审触发：需要原生能力（托盘/通知/深链/本地文件）→ 单独评审并扩 preload/IPC 白名单；需要 Linux 或移动原生端 → 重评 Tauri/Flutter。

---

## 9. 测试与质量 + 验收对照

> 本章由盾山主笔。依据：PRD v1.3 + 最新 C5（盾山②修订版）+ C4/C8 + ADR-12 + 架构 §13.4。**声明**：本轮为文档静态编写，未跑任何测试、未起容器、未验证镜像/打包/RLS 行为；所有用例是待实现并可执行的验收规格，不是已通过结论。标注「需实测/需回填」的项当前无证据，不作结论。

### 9.1 测试分层与工具选型

| 层 | 范围 | 工具 / 形态 | 关键产物 | 负责人 |
|---|---|---|---|---|
| L0 静态门禁 | lint / typecheck / test / build / 许可证 / gitleaks（+ DCO） | CI `quality` job；`pnpm -r build` 含 `apps/desktop` | 全绿；许可证扫描报告 | 后羿（CI）/ 全员 |
| L1 单测 | generator-core（C3 schema/hash 向量、C1 manifest Zod、C2 签名向量、C5 payload/report Zod）、app-sdk、api 纯函数 | Vitest（node），测试向量以 C1–C5 文档为准 | 每个契约正/反样例逐条转单测 | 后羿 / 曹操（向量） |
| L2 集成 / DB + RLS | Prisma 迁移、init-db 角色、RLS 租户/跨应用隔离、同事务写入、迁移黑白名单、幂等 | Vitest + 真实 PostgreSQL（Compose），`withUserContext/withSystemContext`；`pg_class.relrowsecurity` 断言 | W1-13 集成测试套件（§9.7） | 后羿（实现）/ 盾山（用例+验收） |
| L3 API 关键用例 | 出差申请单 8 条（§9.2）、护栏直调、幂等/并发 | Vitest + supertest/Fastify inject | 8 条关键 + 3 条护栏用例 100%（W4 门禁 3） | 盾山（用例）/ 后羿（接入） |
| L4 沙箱端到端（F22） | 生成代码在一次容器组内 build→migrate→start→health→test，`report.json` 判定 | `sandbox-runner`（pg-boss `dev.test.run`），一次性容器组（总硬超时 10min，并发=1） | `test_runs` + `test_reports` + 日志；fail closed（§9.3） | 后羿（runner）/ 盾山（判定验收） |
| L5 UI 冒烟 | 1–2 条 Playwright（P1-M 降级 9） | Playwright + Chromium，跑在沙箱 test 容器 | 列表/新建/详情/审批弹窗基本流 | 鲁班（页面）/ 盾山（用例） |
| L6 门户 golden set | ≥20 条（越权/歧义/写诱导/提示注入），五态 + 降级 | 离线评估脚本 | top1 ≥90%、recall@5 ≥95%、误跳率 ≤2%、**错误执行率 = 0** | 后羿（路由）/ 大乔+盾山（语料） |
| L7 桌面端两平台 | macOS（arm64/x64）+ Windows（x64），10 条 × 两平台（§9.5） | 手动 + `electron-builder` 产物断言；CI `desktop-package` job | 两平台各一份验收记录（W4 门禁 6） | 张良（打包）/ 盾山（验收） |
| L8 全链路 / UAT | W3/W4 门禁、内部自测（团队扮演申请人/审批人/需求方） | `scripts/quickstart.sh` + `demo:reset` + W1-26 | 门禁签字表、内部自测基线 | 盾山 / 大乔+PM / 全体 |

**当前测试计数（2026-12-21，W3 第二批 PR #167 合并 `3a2bddd` / head `458ade5`，后羿 / PM 本地口径，CI 实测待回填）**：`apps/api/test/` 共 12 个 spec 文件 / 169 用例（`w3.integration.spec.ts` 19、`portal-unit.spec.ts` 19、`queue.integration.spec.ts` 16、`runner-docker.spec.ts` 50、`runner.spec.ts` 16、`rls.integration.spec.ts` 10、`queue.spec.ts` 10、`errors.spec.ts` 9、`auth-files.spec.ts` 6、`api.integration.spec.ts` 5、`seed.spec.ts` 5、`seed.integration.spec.ts` 4）；apps/desktop 40（本地 `node --test` 40/40）；packages/app-sdk 2 files / 21；packages/generator-core 5 files / 27；packages/ui 3 files / 53；apps/web-dev 4 files / 21；apps/web-portal 3 files / 24。集成测试需 PostgreSQL（CI 用 `REQUIRE_*` 强制真跑）。**历史对照**：PR #165 合并 `a51f7c2` CI run `50773955897` 实测 api 10 files / 117、desktop 34、ui 53、web-dev 3 files / 15、web-portal 3 files / 18（0 skip）。

### 9.2 关键 API 用例清单（P1-M 8 条）

前置：`demo:reset` 后种子数据（管理员/申请人/审批人，2 部门）；运行于测试库；关键用例由模板固定维护、断言来自 ModuleSpec，**不由 AI 生成**。

| ID | 用例 | 步骤 / 输入 | 期望 | 依据 |
|---|---|---|---|---|
| K01 | 未登录 401 | 无会话调审批/列表 API | 401 `unauthorized`，写请求不执行；HTML → 302 `/login?next=...` | C7 §2、C6 §2 |
| K02 | 无权限 403 | `employee` 会话调 `trip.request.approve` | 403 `forbidden`（数据范围类按 404 防探测）；门户 `denied` 不泄露能力名 | C7 §2 |
| K03 | 跨部门 0 行 / 404 | B 部门审批人直连 A 部门申请详情/列表 | 详情 404、列表 0 行，不泄露存在性 | C4 §4 |
| K04 | 跨租户 0 行 | 租户 A 上下文查租户 B（含改 GUC 重放） | 0 行；跨租户写被 WITH CHECK 拒；无 `app.tenant_id` 时 0 行 | C4 §6、W1-13 |
| K05 | 非法流转 409 / 422 | 对终态单调 approve/reject/cancel；结束<开始、负数金额、驳回未填意见 | 状态类 409 `invalid_transition`，字段类 422 `validation_failed` + `errors[]`，无副作用 | C7 §2 |
| K06 | 并发审批仅 1 成功 | 两审批人同时 approve 同一 PENDING 单 | 1 个 200，另 1 个 409 `conflict`；DB 终态 APPROVED，仅 1 条 audit `trip.approved` | C8 version 乐观锁 |
| K07 | 重复提交幂等 | 同 `Idempotency-Key` 重放提交/审批 | 同 key 同 body 返回首次结果；同 key 不同 body → 409；只 1 条业务记录 | C7 §3 |
| K08 | 字段校验 422 | 超长文本、必填缺失、非法枚举/日期/金额 | 422 `validation_failed` + `errors[]`（field/code/message） | C7 §1/§2 |

护栏直调用例（W4 门禁 2，绕过 UI 直接调 API）：

| ID | 用例 | 期望 |
|---|---|---|
| G01 | G2 未确认直接调 F20 | 409 `guard_plan_not_confirmed` + 审计 `dev.guard.violation` |
| G02 | G4 未确认直接调 F16 | 409 `guard_test_not_confirmed`（C7 冻结 409，PRD 原 403/409 已记变更） |
| G03 | G3 review 驳回版本进入测试/部署；旧报告部署新代码 | 409 `guard_code_not_reviewed`；旧报告 → 409 `stale_report` |

### 9.3 F22 沙箱测试契约（与最新 C5 逐字对齐）

**passed 公式**：

```
passed = exitCode === 0
      && critical.total > 0
      && critical.passed === critical.total
      && 无 cases[].status ∈ { "failed", "skipped" }
      && cases 中 suite === "business" 至少 1 条（且全为 passed）
```

- `skipped` 显式拒（盾山评审结论，PM 采纳）——否则关键用例全 skipped 会误判通过。
- **sandbox-runner 必须按 `cases[]` 重算 `critical.total/passed`，不信任容器自报值**；自报与重算不一致 → `no_report`，不得产出 TestReport。

**失败原因枚举（9 个）**：`build_failed | migrate_failed | app_start_failed | test_failed | timeout | no_report | template_version_mismatch | infra | runner_crash`

| 原因 | 触发条件（起点值，需实测校准） | 阶段超时归属 |
|---|---|---|
| `build_failed` | builder 退出码 ≠0，或 builder 阶段超 4min（2C/2GB，`--network none`） | 归阶段原因 |
| `migrate_failed` | 临时库迁移失败/非 0 | 同上 |
| `app_start_failed` | app 容器 30s 内 `/healthz` 未 200 或启动失败 | 同上 |
| `test_failed` | 测试进程退出码 ≠0 且报告可读（含 critical/business 失败） | 同上 |
| `timeout` | 仅总时长超 10min（runner 强杀容器组） | 只有总超时才 `timeout` |
| `no_report` | 报告缺失/不可解析/`schemaVersion`≠1/重算不自洽 | — |
| `template_version_mismatch` | `meta.templateVersion` ≠ 本次镜像 templateVersion | — |
| `infra` | 宿主/网络/临时库不可用、磁盘满、未捕获 runner 级错误 | — |
| `runner_crash` | runner 中断后启动对账发现的孤儿运行 | — |

**判定优先级**（同一 TestRun 命中多个条件取第一个）：① `no_report` → ② `template_version_mismatch` → ③ `exitCode !== 0` → `test_failed` → ④ 公式不成立 → `test_failed` → ⑤ 以上均过 → `passed`。阶段超时按表归阶段原因；仅整体 10min 硬超时且各阶段未单独归因 → `timeout`。

**报告 hash 与审计**：`test_reports.content_hash` = 对**原始 `report.json` bytes** 的 SHA-256（非 `summary` jsonb）；G4 确认时重算比对，不一致 → 409 `stale_report`/`hash_mismatch`。审计事件 `dev.test.started`/`dev.test.finished`/`dev.sandbox.failed`（带 `params.reason=<枚举>`）/`dev.step.failed`。fail closed：任意失败 → `test_runs.status=failed`，不产出"通过"的 TestReport；`finally` 清理 + 启动对账孤儿资源。

**沙箱隔离限额清单（NFR6，DG-09；与架构 §8.3 一致，`docker inspect` 逐条断言）**：

| 项 | 断言 |
|---|---|
| 网络 | `--internal` 临时网络、无外网、**不映射端口**（`PortBindings` 为空） |
| 身份 | 容器进程**非 root**（uid 1001） |
| 文件系统 | `--read-only` + tmpfs（`/tmp` 有限额）；**只读工作副本**（源码只读挂载） |
| 能力 | `--cap-drop=ALL`、`no-new-privileges` |
| 限额 | pids 256；CPU/内存按阶段（builder 2C/2GB、test 2C/2GB、app 1C/1GB、临时 PG 0.5–1C/512MB–1GB）；总硬超时 10min、并发=1 |
| 秘密 | **无秘密挂载**：不注入平台 DB 凭据 / 模型 key / `MIGRATE_DATABASE_URL` / `SESSION_SECRET`；**不挂 `docker.sock`** |
| 清理 | 跑完 `docker rm -f` 容器/卷/网络；启动对账清理带 `xingyu.sandbox.run` label 的孤儿资源（>30min） |

> 限额与超时均为起点值（**需实测校准**，W4–W6 实测 5–10 次取 P95×1.5–2）。

### 9.4 通知 / 待办 / 附件 / 改派 / RLS 隔离验收

| ID | 用例 | 步骤 / 期望 | 依据 |
|---|---|---|---|
| N01 | 通知触发与已读 | 提交/通过/驳回/撤回、G1–G4 待确认、部署成败、待办指派/改派 → 站内通知；未读角标、跳转、已读准确 | PRD §5.3 |
| N02 | 通知不泄露 | 无权限用户不收无权内容；`notify` 按 `requiredPermissions` 过滤（默认全开） | C2 §2 `NotifyInput` |
| T01 | 待办生成与自动完成 | 待审批/确认/review/部署失败进入"我的待办"；完成后自动进已办；重复触发不重复发（部分唯一 open） | C8 §2.6 |
| T02 | 改派留痕 | 改派确认单 → 原待办移除、新待办新增；审计 `dev.confirmation.reassigned`；`reassigned_from` 留痕 | C8 §2.4 |
| T03 | deploy_failure 待办闭环 | 部署失败生成待办；下次部署/回滚成功后自动完成 | PRD §5.4 |
| F01 | 附件白名单/限额 | jpg/png/webp/pdf、单文件 ≤10MB、单业务对象 ≤5 附件、租户 ≤1GB（env 可覆盖）；**非法类型 → 422 `validation_failed`；单文件超限 → 413 `file_too_large`；附件数量/租户配额超限 → 422 `quota_exceeded`**（C7 §2，PM 2026-12-20 裁定；PRD 将出 E21 同步）；路径穿越拒并审计 | C7 §2、PRD §5.4 |
| F02 | 附件鉴权下载 | 未授权下载 → 403；不可绕过鉴权直链；已归档不可下载/挂接、同名不覆盖 | PRD §5.4 |
| **R01** | **跨应用表隔离（Q14，P1 必堵）** | 应用 A（schema `app_<key>`、角色 `xingyu_app_<key>`）直连 PG 访问应用 B 的表 → 0 行/权限不足 | PRD §13 Q14、W1-13 扩展 |
| R02 | 租户/部门 RLS | 跨租户 0 行、跨部门 0 行、无 `app.tenant_id` 0 行；`xingyu_app` 非 owner 无 BYPASSRLS；`user_directory` 只返回本租户 | C4 §6、C8 §6 |
| R03 | 审计不可篡改 | `xingyu_app` 对 `audit_events` UPDATE/DELETE 被拒 | C4 §6、C8 §6 |

> **R01 风险提示**：依赖 Q14 每应用 schema/角色在 W2 最前端落地（BE 1.0–1.5 + QA 0.5 人日）。若未落地，仅靠每应用派生 HMAC 密钥无法阻止应用经共享 PG 直连互访（盾山评审 P1 阻断项，PM 已定必堵）。此用例**不得降级 P1.5**；若 W2 未实现，立即触发再砍清单 A 并报 PM/老板。

### 9.5 桌面端验收清单（10 条 × 两平台）

平台矩阵：macOS arm64 + x64、Windows x64（未签名内部测试包；Linux 不做）。产物：mac dmg/zip、win exe。

| # | 验收项 | 通过标准 |
|---|---|---|
| 1 | 打包产物断言 | 四类包存在；`asar` 内无 Web 源码/`.env`/密钥；Electron 精确锁版 |
| 2 | 安装/启动 | macOS 右键「打开」/`xattr -dr com.apple.quarantine`；Windows SmartScreen「仍要运行」；单实例 |
| 3 | 登录落地 | 未登录显示登录页；`dev.*` → `/dev/`、仅业务 → `/portal/`、兼岗 → `/dev/`；重启仍落对应端 |
| 4 | 切换与登出 | 同一窗口切两端不二次登录；退出走 Web `POST /api/v1/auth/logout` 回 `/login` |
| 5 | 业务应用 | `/app/trip-request/` 列表/新建/详情/审批弹窗、附件上传下载、写操作 CSRF 正常 |
| 6 | 外链 | 同源壳内导航；外链/mailto/tel 交系统应用；`file:`/`javascript:`/`data:` 拒；非同源导航拦截 |
| 7 | 窗口 | 初始 1200×800、最小 1024×720、可最大化；重启恢复；显示器变更后可见 |
| 8 | 错误态 | 断网/5xx/超时 → 原生错误页 + 重试，不暴露堆栈/URL；证书错误默认拒绝无绕过 |
| 9 | 安全基线 | 无 `require`/`process`/`ipcRenderer`；仅 `window.xingyu.openExternal`；权限请求拒；CSP 生效；生产包 devtools 不可用 |
| 10 | 后端零改动 | C6/C7/C2 与 `api` 无桌面端专属 diff（仅 C6 `/` → 302 `/login`） |

### 9.6 测试数据 / 缺陷流程 / CI 门禁

- **测试数据与 demo 重置**：种子 3 演示账号 + 2 部门 + 25 权限码/角色种子（C3）+ 能力种子；`pnpm demo:reset`（= `docker compose run --rm api node dist/scripts/demo-reset.js`）；每次关键用例执行前 `demo:reset` 保证幂等。
- **缺陷流程（正式口径，PM 2026-12-20 确认）**：P0 阻断（数据丢失/越权/安全破防/门禁不过）、P1 严重、P2 一般、P3 轻微；**SLA**——P0 当天修或触发再砍清单、P1 W3/W4 门禁前修、P2 本周迭代内、P3 W5–W6 缓冲；安全/越权类一律 P0 不留 P1.5。流程：发现 → 复现步骤/环境/日志/数据 → 定级 → 修复 → 回归（关联用例 ID）→ 关闭；未验证的口径明确标注。
- **CI 质量门禁**：`quality` job 全绿（lint→typecheck→test→build→许可证→gitleaks→DCO）；`desktop-package` job 未签名双平台 artifact 30 天；覆盖率分母 = 生成器产出文件行，**P1-M 只记基线不设硬门槛**。

### 9.7 W1 验收脚本（W1-26）与 W1-13 RLS 接口

- **W1-26**（盾山+后羿，0.5 人日）：一条命令起平台 → 迁移 → RLS/队列测试 → CI 文件检查 → demo 重置 → 输出验收报告（模板镜像离线构建标"W2 补"）。
- **W1-13 RLS 接口 DoD**（后羿实现+盾山用例，1.5 人日）：空库迁移到 head 幂等；`pg_class.relrowsecurity/relforcerowsecurity` 所有含 `tenant_id` 表为 true；`pg_roles.rolbypassrls`（`xingyu_app`）= false、owner = `xingyu_migrator`；跨租户查询 0 行 / 写入被 WITH CHECK 拒 / 无 `app.tenant_id` 0 行；`user_directory` 只返回本租户；`audit_events` UPDATE/DELETE 拒；权限撤销后 403/0 行；Q14 扩展跨应用 schema 访问被拒（R01）。

### 9.8.0 非功能验收口径（NFR2 性能，DG-06）

**均标「需压测/实测」**（起点目标，参考机 4C/8GB/40GB SSD、Linux + Docker Compose v2，D3）：

| 指标 | 目标 | 依据 |
|---|---|---|
| 门户路由总预算 | **p95 ≤2.5s**（确定性快路径 ≤50ms + LLM ≤2s 超时；模型不可用时走菜单兜底） | PRD §9.1、NFR2 |
| 一键部署时长 | **p95 ≤5 分钟** | PRD §9.1、NFR2 |
| 发布→门户可匹配 | **≤60s**（切换事务后 ≤2s，缓存 TTL + `pg_notify`） | PRD §9.1、架构 §6.6 |
| 沙箱 app 容器 | **1C / 1GB**；总硬超时 10min、并发=1 | C5 §5、架构 §7.3 |

### 9.8 验收对照：PRD §5.3/§5.4 → 用例/脚本/负责人

| PRD 条款 | 验收点摘要 | 对应用例 / 脚本 | 负责人 |
|---|---|---|---|
| §5.3 AI 开发全流程 | 全链路无手改 DB、每步审计与版本绑定 | B2 门禁、L8 | 盾山 / 全体 |
| §5.3 规约/方案/代码/review | 冻结语义、驳回→新版、diff+评论 | G01–G03、C3 hash 单测 | 后羿 / 小乔 |
| §5.3 测试/报告/确认 | 关键用例 100%、报告绑定 code_version、人工确认才部署 | §9.3、K 系列 + G02 | 盾山 / 后羿 |
| §5.3 护栏 | 未确认方案/报告直调被拒并留审计 | G01–G03 | 盾山 / 后羿 |
| §5.3 部署 | 一键部署、升级/回滚、互斥、失败旧版继续 | B2-W3 4/5、B2-W4 4、T03 | 后羿 / 盾山 |
| §5.3 发布→可匹配 | 自动发布+同事务注册，无二次按钮 | B2-W3 4、L6 | 后羿 / 大乔 |
| §5.3 门户与权限 | 403/404/0 行、状态机、并发、审计、五态、降级 | K01–K08、L6 | 盾山 / 后羿 / 大乔 |
| §5.3 端拆分 / 桌面端 | 登录落地、NoAccess、兼岗切换；10 条验收 | L8、§9.5 | 鲁班/张良 / 盾山 |
| §5.3 附件/通知/待办/文件 | 最小集验收 | N01/N02、T01–T03、F01/F02 | 盾山 / 后羿 |
| §5.4-1..27 异常与边界 | 无权限/非法流转/不存在/幂等/会话过期/提示注入/降级/部署边界/AI 链路/附件通知 | K01–K08、L6、G01–G03、T02、§9.3、R01–R03 | 盾山 / 后羿 / 大乔 |

### 9.9 W3 末门禁（6 条）

| # | 门禁 | 用例 / 脚本 | 判定证据 |
|---|---|---|---|
| 1 | 契约 C1–C8 与实现一致（变更留记录） | 单测向量（C1–C5）逐条通过；变更记录核对（含 §12.2 六项已定口径） | 单测报告 + 变更记录 |
| 2 | F1 身份 / RLS 跨租户、越权用例通过 | §9.7 RLS 套件、K02/K03/K04、R02/R03 | 集成测试报告 |
| 3 | F20 对出差规约产出 CodeVersion | C3 schema/hash 单测、W1-19 产物断言 | 产物 + 单测报告 |
| 4 | build→migrate→start→health→切流→能力注册→门户 navigate 到 `trip.request.list` | stub 应用端到端脚本、L6 | 部署日志 + 门户截图 |
| 5 | 回滚演练 1 次（旧版继续服务） | W4 同套脚本（W3 先演练） | 演练记录 |
| 6 | 沙箱空跑 / 镜像离线构建通过 | §9.3 空跑（当前实际模板版本，或固定 fixture `0.1.0+sha256.a4d54d27d0f1`）；`--network none` 断言 | 空跑报告 + 构建日志 |

### 9.10 W4 末门禁（6 条）

| # | 门禁 | 用例 / 脚本 | 判定证据 |
|---|---|---|---|
| 1 | 全链路 F17→G1→F18→G2→F20→G3→F22→F23→G4→F16→自动注册→门户 `confirm_action` 成功 | L8、§9.3、K 系列 | 全链路报告 |
| 2 | 三条护栏直调 API 409/403 且留审计 | G01–G03 | 测试报告 + 审计记录 |
| 3 | 沙箱隔离清单全过；关键用例 100%；fail closed | §9.3 全套（9 原因、重算、优先级、资源限额、孤儿清理） | TestRun 报告 + `docker inspect` |
| 4 | 部署失败旧版继续 + 回滚成功 | W3 4/5 脚本、T03 | 演练记录 |
| 5 | 通知/待办/附件/改派 API 冒烟 | N01/N02、T01–T03、F01/F02 | 冒烟报告 |
| 6 | 桌面端两平台未签名包可安装启动、按权限落地、两端切换、打开出差申请、安全基线全过 | §9.5 10 条 × 两平台 | 两平台验收记录 |

### 9.11 遗留 / 风险 / 未覆盖（不隐瞒）

1. **Q14 跨应用隔离（R01）**：W2 最前端落地，P1 必堵；未落地则 W4 门禁 3「沙箱隔离清单」与普适安全验收不成立，触发再砍清单 A。
2. **C5 已对齐**：最新盾山②修订版已含判定公式、优先级、9 原因与阶段超时归属，§9.3 逐条对齐；W1-10 按该版冻结即可，无回填项。
3. **未验证项**：镜像大小/启动时间、沙箱资源限额（4C/8GB 起点值）、桌面端包体/内存、Electron 版本安全基线、覆盖率基线——均「需实测」，本文不写结论。
4. **P1-M 降级不测**：**F8 门户反馈 → P1.5（P1 不设反馈入口）**、golden set 完整 e2e 矩阵、覆盖率硬门槛、任意版本回滚 UI、方案/报告导出、改派 UI、版本链 UI、完整文件管理页 → P1.5（W7–W8），不在 P1 验收范围。
5. ~~缺陷 SLA~~ **已确认**（PM 2026-12-20，§9.6 已转正式口径）。

### 9.12 W2 待办 / 缺口清单（Q 复核记录，PR #167 合并不阻塞）

1. **Q-3 R-6 残余（W2 真 handler 落地前必须处理）**：
   - a) pg-boss 12.43 默认 `deletion_seconds=7 天` / `keep_until=14 天`，completed job 7 天后被清理；`design_plans` 生成成功后 status 仍 `draft` → `NOT EXISTS` 重新成立，已生成计划会被重复投递并重复调 LLM。W2 实装需补业务侧「已生成」判据（如 `content = '{}'` 条件或 `generated_at` 列），并补「completed job 过期删除后不重投」用例。
   - b) `NOT EXISTS` 未排除 `state='failed'`（pg-boss failed 属 live、长期保留）→ W2 handler 抛错后 job failed、源行仍 stub / 未置终态，每轮 5s tick 都会重投，形成无退避重试风暴（`design_plans` / `test_runs` / `app_deployments` 同理）。建议把 `failed` 纳入排除（dead-letter，由人工 / API 重试）或改走 pg-boss retry 策略，并补「handler 抛错后只投一次」用例。
2. **Q-4 `LLM_API_KEY` 空值语义（待 PM / 后羿定口径）**：`portal/llm.ts` 当前 `!baseUrl || !apiKey || !model → null`（key 空 = 不启用 LLM，恒 degraded）；架构 §10.7 「key 可空」有两解：内网无鉴权 OpenAI 兼容端点允许空 key 且不发 `Authorization` 头，或「key 空即走降级」。需在架构写明；非阻塞。
3. **Q-6 execute 并发双调上游（记录 / 可选加固）**：同一确认单、两个不同 `Idempotency-Key` 并发 execute 可同时通过 `pending` 校验并各调一次 tool；平台条件 UPDATE 只让一个 200、另一个 409 `conflict`，重复副作用依赖应用状态机 / 乐观锁（架构 §8.4 已约定）。如需杜绝双调：tool 调用前对 `confirmationId` 取会话级 `pg_try_advisory_lock`（finally 释放）。
4. **记录项（待后续契约 / 文案评估）**：① `idempotency_keys` 唯一 `(tenant_id, key)` 不区分用户（符合现 C8 §2.8）；execute 重放不再校验确认单属主，同租户他人若使用相同 key 且 `request_hash` 相同（需知道他人 `confirmationId` UUID，不可猜）会拿到原响应 → 建议后续契约变更把 key 作用域加 `user_id` 或在服务端按用户命名空间化 key。② admin users DTO `username` 返回 `row.email`（users 表无 username 列），前端「用户名」列实际显示邮箱，后续在 DTO / 列名注明。③ `AdminDeploymentDto` 返回内部 `logsRef` 路径（仅管理页、低风险）。④ `GET /api/openapi.json`：非 production 公开 200、production 需管理员会话（401 / 403），`OPENAPI_ENABLED` 不绕过（符合 C7 §3，较 PR #165 的「内网开关」口径收紧，PM 知悉）。⑤ `files.listAccessible` 与下载一致地包含 archived 文件行（下载 404），列表展示 `status`，可接受。
5. **门户限流小项（W2）**：`POST /api/v1/portal/actions/prepare` 与 `cancel` 暂未挂限流（prepare 会写 `action_confirmations` + audit，建议 W2 视流量挂 `actionLimiter` 或单独桶，1 行）；进程内 Map 不淘汰空闲 key（与登录限流同风格，P1 单 api 实例可接受），W2 多实例部署时统一限流存储。

---

## 10. CI/CD 与发布

> 本节由后羿主笔。依据：架构 §12、`w1-drafts/.github/workflows/ci.yml`、CONTRIBUTING.md。

**CI 工作流（已落库并启用；PR #164 / #165 CI 绿；PR #165 合并 `a51f7c2` run `50773955897` 全绿；W3 第二批 PR #167 已合并 `3a2bddd`，CI 结果待回填）**：触发 push `main` / PR / `workflow_dispatch`；`permissions: contents: read, pull-requests: read`；并发组 `ci-${{ github.ref }}`（`cancel-in-progress: true`）。

| Job | 内容 |
|---|---|
| `dco` | PR 时校验每个 commit 含 `Signed-off-by: <名> <邮箱>`，否则失败（提示 `git commit -s`） |
| `secrets` | `gitleaks/gitleaks-action@v2` 全量扫描 |
| `licenses` | `license-checker-rseidelsohn --production --onlyAllow "MIT;Apache-2.0;BSD-2-Clause;BSD-3-Clause;ISC;0BSD;BlueOak-1.0.0;CC0-1.0;Unlicense;Python-2.0;Apache-2.0 WITH LLVM-exception"`，拒 GPL/AGPL 进运行依赖 |
| `quality` | `postgres:17` 服务容器；init-db 角色与扩展、`prisma migrate deploy` ×2（幂等）、Q14 夹具与独立 seed 测试库；`pnpm -r lint/typecheck`；**`pnpm gen:types` + `git diff --exit-code -- packages/api-types/src/openapi.d.ts`（无 diff 检查，`5c873e4`）**；测试（`REQUIRE_RLS_TESTS / REQUIRE_QUEUE_TESTS / REQUIRE_APP_SDK_TESTS / REQUIRE_SEED_TESTS / REQUIRE_API_TESTS=1` 强制集成测试真跑）与 `build`（工作区串行）；e2e / Playwright 待 W2–W3 接入 |
| `desktop-package` | 骨架 job（`ci.yml` 保留）：`typecheck` + `build` + 图标存在性检查（`icon.icns` / `assets/brand/desktop.ico`）。双平台打包已落独立 workflow `.github/workflows/desktop-package.yml`（`77f7bcb`，Actions 名 `Desktop Package`；`workflow_dispatch` + tag `desktop-v*` + main 路径触发；矩阵 `macos-latest` → `dist:mac` / `windows-latest` → `dist:win`；`CSC_IDENTITY_AUTO_DISCOVERY=false` 未签名；`check-artifact.mjs` 校验产物；artifact `xingyu-desktop-macos-latest` / `xingyu-desktop-windows-latest`，`retention-days: 30`；未实跑；tag 挂 Release 为 W3 后期项） |

- **fresh checkout 单测修复（2026-12-21，`121a263`）**：CI 在 build 之前跑 test，`web-dev` / `web-portal` 的 `vitest.config.ts` 将 `@xingyu/ui` 解析到源码（`packages/ui/src`），避免 `packages/ui/dist` 尚不存在时 import 失败。
- **gen:types 无 diff 门禁（2026-12-21，`5c873e4`）**：CI `quality` 在 typecheck 后执行 `pnpm gen:types`（`dump-openapi` 离线导出 → `openapi-typescript` 生成 `packages/api-types/src/openapi.d.ts`），并以 `git diff --exit-code` 断言提交的 `openapi.d.ts` 与后端路由一致。
- 构建产物（待 W2–W3 合入）：api + web-dev + web-portal（caddy 双静态镜像）+ 3 个模板镜像（app-builder/app-runtime/sandbox-test）；main/tag 推公开 GHCR；Trivy 镜像漏洞扫描（只报告不阻断 P1）。

**备份与恢复（NFR3，DG-07）**：

- 每日 `pg_dump -Fc` **全库备份** + `/data` 归档（区别于 §5.2 的部署前 `pg_dump` 备份）；PITR 通过 WAL 归档实现，**文档化即可，不强制自动上线**。
- **恢复演练每季度一次，P1 至少 1 次**，保留演练记录（验证备份可恢复、RPO/RTO 基线）。
- 业务表事实源 / outbox 补偿 / 任务幂等 / 部署失败旧版继续等一致性机制见 §4.5/§4.6，不依赖备份恢复。
- 验收：PR 触发全绿；故意引入 GPL 依赖/假密钥/缺 DCO commit 时 CI 失败；`pnpm -r build` 覆盖 web-dev/web-portal/desktop。
- **发布**：remote `RainManGO/xingyu-ai-platform`；`main` 已启用 CI（PR #164 已合并、CI 绿）；commit / push 仍由老板决定。

---

## 11. W1 issue 映射与 6 周计划

> 本节由后羿主笔。依据：W1 issue 表（`xingyu-w1-contracts-and-issues.md` §3）、PRD §8.1、架构 §13.4。

### 11.1 W1 issue 映射（W1-01..27 + D-1..D-3）

估算是粗估（人日，未验证）；P0 = W1 必做，P1 = W1 有余力则做否则 W2 顶部。

| ID | 交付物 | owner | 依赖 | 优先级/估算 | W1 状态 |
|---|---|---|---|---|---|
| W1-01 | C1 manifest schema + Zod + 样例 | 曹操+后羿 | — | P0/0.5 | 必做 |
| W1-02 | C2 签名头 + SDK 接口 + tool 协议 | 曹操+后羿 | — | P0/0.5 | 必做 |
| W1-03 | C3 Spec/Plan schema + hash + 权限种子 | 曹操（小乔/大乔/后羿） | — | P0/0.5 | 必做 |
| W1-04 | 线框 DSL 定稿（4 页+块白名单+样例） | 小乔+鲁班+曹操 | W1-03 | P0/0.5 | 必做 |
| W1-05 | C4 迁移约定 + RLS GUC + GRANT（含 SQL 模板） | 曹操+后羿 | — | P0/0.5 | 必做 |
| W1-06 | C5 payload + report.json + 失败枚举 + 镜像/templateVersion | 曹操+后羿 | — | P0/0.5 | 必做 |
| W1-07 | C6 Gateway 路由契约 | 曹操+后羿 | W1-02 | P0/0.25 | 必做 |
| W1-08 | C7 RFC7807 + 22 错误码 + OpenAPI/分页/幂等 | 后羿+曹操 | — | P0/0.5 | 必做 |
| W1-09 | C8 数据模型与枚举定稿 | 曹操+后羿（盾山） | W1-03/05 | P0/0.5 | 必做 |
| W1-10 | PM 主持 sign-off（C1–C8 + 线框 DSL） | PM（大乔记录） | W1-01..09、04、25 | P0/0.25 | 必做 |
| W1-11 | pnpm workspace 骨架 + 根脚本 + 桌面占位目录 | 后羿+鲁班+张良 | D5 | P0/0.5 | 必做 |
| W1-12 | NestJS+Fastify 基线（ValidationPipe/RFC7807/pino/health/OpenAPI） | 后羿 | W1-11、08 | P0/1 | 必做 |
| W1-13 | Prisma 基线 + init-db.sql + RLS 集成测试 | 后羿+盾山 | W1-12、05 | P0/1.5 | 必做 |
| W1-14 | pg-boss 初始化 + outbox 骨架 + 幂等测试 | 后羿 | W1-12、13 | P0/1 | 已落库（W2 2026-12-21；`worker.ts` + `outbox-dispatcher` + `invalid-payload-audit`；`dev.plan.generate` 执行器与清理 / 对账占位 TODO W2） |
| W1-15 | Compose 初版 + `.env.example`（双前端 + `/`→302 `/login`） | 后羿+曹操 | W1-12/13 | P0/1 | 必做 |
| W1-16 | runner 骨架（`RUNNER_ROLE=sandbox\|deploy`）+ compose 两服务 | 后羿 | W1-15 | P1/1 | 已落库（W2 2026-12-21；`runner.ts` + `runner/` + 2 个 spec + compose 两服务；M-1..M-6 已修） |
| W1-17 | 模板镜像骨架 + templateVersion 脚本 + 离线验证 | 后羿+盾山 | W1-11、06 | P1/1.5 | 部分落库（W2 第一批：`template-version.mjs` + 镜像 / 离线脚本；镜像构建与离线验证未实跑，待 Docker） |
| W1-18 | `@xingyu/app-sdk` 骨架 + 单测 | 后羿 | W1-02、13 | P1/1.5 | 已落库（W2 第一批 PR #164；`packages/app-sdk`，21 用例） |
| W1-19 | `templates/app-base` 骨架 | 后羿+鲁班 | W1-11、03/04 | P1/1.5 | 已落库（W2 第一批 PR #164；`templates/app-base` + critical / business 测试） |
| W1-20 | `generator-core` 骨架 + validator + CLI | 后羿 | W1-03 | P1/1.5 | 已落库（W2 第一批 PR #164；`packages/generator-core`，27 用例） |
| W1-21 | 前端骨架（双前端 + 共享包 + 落地/切换/NoAccess） | 鲁班 | W1-12 | P0/2.5 | 必做 |
| W1-22 | 种子数据骨架 + `demo:reset` | 后羿+大乔 | W1-13、03 | P1/0.5 | 已落库（W2 第一批 PR #164；`prisma/seed.ts` + `scripts/demo-reset.ts`，seed 集成 4 用例） |
| W1-23 | CI 工作流（含桌面 job 骨架） | 后羿+PM/大乔+张良 | W1-11 | P0/0.5 | 已落库（PR #164 / #165 CI 绿；双平台打包 job 待 W3） |
| W1-24 | OS1–OS8 初版 | 大乔+PM | D5 | P0/0.5 | 必做（草稿） |
| W1-25 | 交互稿第一版（双前端信息架构） | 小乔+大乔（鲁班） | — | P0/2（设计） | 必做 |
| W1-26 | W1 验收演练脚本与清单 | 盾山+后羿 | W1-12..15、23 | P0/0.5 | 必做（最小版） |
| W1-27 | 契约/Issue 落库与看板 | PM+曹操 | D5 | P0/0.25 | 已落库（契约 / ADR / issue 表已入库；PR #164 / #165 已合并） |
| D-1 | ADR-12 契约 + 安全基线 + CI job 骨架 + 桌面占位 | 张良+曹操（鲁班 review） | — | W1（张良≈0.25+曹操0.25） | W1 |
| D-2 | Electron 壳 + 安全基线 + 地址/错误页 + 打包 + 两平台 artifact | 张良 | W1-11、ADR-12、W1-21 | W2–W4，3.0–4.0（增量） | 非 W1 |
| D-3 | 桌面端两平台验收（10 条）+ 内部安装说明 | 盾山+大乔/曹操 | D-2 | W4，QA 1.0 | 非 W1 |

### 11.2 6 周计划（P1-M 实际排期，架构 §13.4）

**最小闭环（6 周必交）**：登录 → 门户/工作台 → F17 规约（G1）→ F18 方案只读（G2）→ F20 生成 CodeVersion（零 LLM）→ F21 文件级 review/手改（G3）→ F22 沙箱关键用例 + F23 报告（G4）→ F16 一键部署（build→migrate→start→health→切流→自动发布→能力注册）→ 门户别名/词法 + LLM 选候选（含 denied）→ `confirm_action` 执行 `trip.request.approve` → 失败旧版继续、回滚成功。

| 周 | 主要交付 | 门禁 |
|---|---|---|
| W1 | 契约 C1–C8 + 线框 DSL + sign-off；pnpm workspace + NestJS/Fastify + Prisma/init-db/RLS 测试 + Compose 最小 + 双前端骨架 + CI/OS 草稿 + 桌面占位 | — |
| W2 | F1 身份/CSRF/RLS；F2 起步；F40/F33/F39 基础表；F17 对话→Spec（G1）；F0/生成器起步；F16 骨架；**Q14 每应用 schema/角色（W2 最前端）**；stub 应用走通部署链 + 沙箱空跑 | — |
| W3 | F18/F19(G2)/F20(零 LLM + validator)；F3/F6/F7 只读；F32 附件、F39 待办；真实产物替换 stub；门户词法 + prepare/execute 接真实应用；桌面打包 artifact | **W3 门禁**：契约与实现一致；RLS 越权 0 行；F20 产出 CodeVersion；部署链走通 + 门户别名 navigate 到 `trip.request.list`；回滚演练 1 次；沙箱空跑/离线构建通过 |
| W4 | F21 文件级 review；F22 沙箱 + F23 报告（G4）；F24 自动发布回写；全链路联调；桌面双平台安装包 + 10 条验收 | **W4 门禁**：全链路到 `confirm_action` 成功；三条护栏直调被 409/403 且留审计；沙箱隔离清单全过、关键用例 100%、fail closed；失败旧版继续 + 回滚成功；桌面包可安装 |
| W5 | F16 完整流程/升级/回滚/互斥/日志；F3 同事务注册；F4 五态 + golden set；F5 执行；F33/F39/F40 最小集联调 | — |
| W6 | 端到端验收（§5.3/5.4/§9）；内部自测；部署/回滚演练；OS 文档与 demo；开源发布准备；缓冲 | — |

**预算（估算未验证）**：BE ≈29.25–29.75/30（余量 0.25–0.75，几乎归零）；FE 25.5–26.25 + 约 3 联调/评审 ≈28.5–29.25（余量 0.75–1.5）；QA 11.0 + 桌面 1.0 = 12.0/30。**6 周时间盒不变**；门禁未过按"再砍清单 A–E"（A=F33+F39 顺延；B=F40 仅附件；C=F21 整文件替换；D=F18 仅图；E=F16 下线/回滚 UI 顺延）依次砍，最后手段 "+1–2 周"需老板/PM 明确批准。

---

## 12. 跨角色一致性核对表与变更记录

### 12.1 已核对一致

- **Cookie/Authorization 剥离**：C6/C2 已定"网关剥离入站 `X-Xingyu-*` + 转发到应用剥离 Cookie/Authorization"，与 §7.3/§7.8 前端"不伪造平台凭据头"、§8 桌面端"壳不读/写 Cookie"一致。
- **DTO 转换层**：C2 §4 约定转换收敛在 app-sdk/Prisma `@map` 层，网关不改写 body，渲染器只认 spec 字段 key，与 §3/§7.5 一致。
- **RFC7807 字段**：`{ type, title, status, detail, code, requestId, errors? }` 与 C7 §1、§7.3/§7.4 一致。
- **幂等键**：C7 §3 `Idempotency-Key` 与 §7.3 一致（鲁班草稿原写"C7 §5"，汇总时已改为 §3）。
- **游标分页**：C7 §3 与 §7.5 `pageSize` 默认 20 一致。
- **确认门口径**：§4.7 写 G1–G4（PRD §2.3 另列 G5 部署上线动作，`app.deploy` 权限）；`dev_confirmations.gate` 取 G1–G4，部署走 G5 权限校验——两处已对齐，W1-10 可在术语表统一提法。
- **测试向量**：C2 签名 + C3 四个 hash（canonicalJson/code_hash/templateVersion/diff_hash）我已独立重算，**5 个全部正确**，§6/§1 引用无误；C2 `appSecret` 用 hex 字符串 ASCII 字节作 HMAC key 的坑已写入 §4.4。
- **表数口径**：PRD §10 / C8 §1 / §5.1 统一为 30 张平台表（含 `idempotency_keys`、`model_configs`）+ 1 视图 + 2 应用自有表（C8-2026-12-22-01）。
- **失败原因数**：C5 最新版 + §9.3 统一为 **9 个**（含我此前评审建议补的 `template_version_mismatch`，曹操已采纳）。
- **Q14 每应用隔离**：最新 C4 §0、PRD §10、架构 §13.4、§4.3/§5.2/§9.4 R01 口径一致（每应用 schema `app_<key>` + 角色 `xingyu_app_<key>`）。

### 12.2 待 W1-10 签字时确认（冲突 / 未验证）

1. ~~Caddy 端口~~ **已定**（PM 2026-12-20）：宿主 `8080:80`，入口 `http://localhost:8080`；正式架构文档已改，本文 §2 已回填。
2. ~~架构 §2.3 共享 schema 与 Q14 冲突~~ **已消解**：旧表述只在旧版《架构修订 v1.1》出现，正式《架构文档》全篇按 Q14；本文按 Q14 写无需改。
3. **Node/pnpm/TS strict**：Node 22 + pnpm 9 取自 CONTRIBUTING.md；"TS strict"源文档未明确，本文按"以仓库 tsconfig 为准"处理，需 W1-10 冻结。
4. **桌面 `XINGYU_PLATFORM_URL`**：§2 环境表列该项，§7.6 前端"Web 两端不读 env"——边界已厘清（仅 Electron 壳读），无冲突，留档备查。
5. ~~缺陷 SLA~~ **已确认**（§9.6 正式口径，不再待确认）。
6. **未实测项**：镜像大小/启动时间、沙箱资源限额（4C/8GB 起点）、桌面包体/内存、覆盖率基线——均标"需实测"，本文不写结论。
7. **R01 跨应用隔离**：P1 必堵，W2 最前端落地；若未落地触发再砍清单 A（§9.4 风险提示）。

> **与架构文档 §16.4 六项跨草稿口径的对齐（PM 2026-12-20 已裁定，不再待议）**：本文已全部按裁定口径写——① 确认单有效期 **5 分钟**（§4.6）；② 沙箱 app `/healthz` **30s**、生产部署 **60s**（§9.3 / §4.6）；③ 幂等冲突 **409 `conflict`**（§3/§4.6/§7.3）；④ 部署/动作 API 路径以 **C7 §3** 为准（§4.6 已列全，架构 v1.1 旧写法作废）；⑤ 备份保留 **3 份**（§5.2）；⑥ 确认单三态 `pending|used|expired`（成功 200 后同事务 `used`，§4.6）。（当时基线：架构 v1.0-draft.5、PRD md5 `6f4bb47e…`；当前基线：架构 v1.0.2（工作树）2073 行 / 251,927 字节 / md5 `5bf27682d8381c8e33982d53e8f8dba9`、C8 data-model 248 行 / 31,150 字节 / md5 `90ea09ed4ee32e3a416db79d05d453d7`、PRD v1.4 997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`，见文首）。

> **架构 7 条裁定（G-01..G-06，PM 2026-12-20）口径对齐**：G-01 review 超时=待办常驻+创建时通知、超时不重发不自动通过（P1.5 补重发）→ §4.7；G-02 P1 单部门模型 `users.department_id`、不支持跨部门兼职 → §4.2；G-03 401 → `/login?next=<当前 URL>`+登录过期提示、未完成表单不自动保存 → §7.3；G-04 桌面本地页 CSP `default-src 'self'`、导航白名单拦截、关窗=退出、退出走 Web `/logout` → §8.2/§8.3；G-05 `pnpm -r build` 覆盖 `apps/desktop` → §9.1/§10；G-06 P1-M 不设独立熔断器、LLM 超时/失败即降级+限流 429 → §4.7。C7 §3 补 prepare/cancel 路径（新 md5 `d71b9d698ef7c8c8cd92ee3c9c597b02`）→ §4.6 API 路径段。

### 12.3 变更记录

| 日期 | 条款 | 原因 | 影响方 |
|---|---|---|---|
| 2026-12-20 | 汇总时修正鲁班草稿"C7 §5"→ C7 §3 | 幂等节实际在 C7 §3 | 鲁班、前端 |
| 2026-12-20 | 采纳盾山 C5 ② 版 9 个失败原因（含 `template_version_mismatch`） | 与 C5 最新判定逐字对齐 | 曹操、盾山、后羿 |
| 2026-12-20 | 按 Q14 写每应用 schema/角色（架构 §2.3 旧口径待回填） | PM 采纳，排 W2 最前端 | 曹操、盾山、后羿 |
| 2026-12-20 | 确认单有效期 5 分钟、三态；API 路径以 C7 §3 为准；Caddy 端口 8080:80 | PM 2026-12-20 裁定 §16.4 六项口径 | 曹操、大乔、后羿、PM |
| 2026-12-20 | 基线 PRD md5 更新为 `0bef852e…`（§1 electronFuses 同步） | PRD v1.3 同步 | 全体 |
| 2026-12-20 | 补 G-01..G-06 七条裁定口径（review 超时/单部门/401 next/关窗退出/build 覆盖/不设熔断器） | PM 2026-12-20 裁定 | 曹操、鲁班、张良、盾山、后羿 |
| 2026-12-20 | C7 §3 补 prepare/cancel 路径，C7 新 md5 `d71b9d69…` | G-07 大乔核对发现缺项 | 大乔、曹操、后羿 |
| 2026-12-20 | §0 加产品定位（平台是主体、出差仅是验收用例）、§3 加平台零业务硬编码约束、基线 md5 → `f36d3ac1…` | 老板 2026-12-20 群定位澄清，PRD §1/§14 已同步 | 全体 |
| 2026-12-20 | 按追溯核对改 DG-01..DG-13（关窗不清会话/env 去业务前缀/门户入口通用判定/F01 状态码/missingItems/NFR2/3/4/6/8/DG-11 元信息/F8/缺陷 SLA 已确认/生产 healthz 60s）；基线 PRD → `6f4bb47e…`、架构 → `f7ae470d…` | 大乔追溯核对，PM 裁定 | 大乔、鲁班、张良、盾山、曹操、后羿 |
| 2026-12-21 | W2 文档-实现一致性同步：§1/§2 目录树（`runner/`、`bootstrap.ts`、`templates/app-base`、app-sdk、generator-core、scripts、docker）；§8 桌面端（state/pages/pure/security/tests、地址页预填不自动连、产物 `out/`、5xx 待 W3）；§10 CI 现状；需求基线 PRD md5 → `40ea8cb2…`（974 行 / 189,418 字节，F1 scrypt） | PM 2026-12-21 指示（一致性核对 + scrypt 同步） | 大乔、后羿、张良、鲁班、PM |
| 2026-12-21 | W1-16 runner 合入前同步：§2 env 补 `RUNNER_ROLE` / `RUNNER_RECONCILE_INTERVAL_MS` / `RUNNER_RECONCILE_DISABLED`、去掉 runner「工作区在途」、compose 记 7 服务；`gen:types` 改 filter 命令（根脚本待补）；§4.4 注明 Caddy 未加 `request_body` 限额（Fastify 20MB 承担）；§9.1 记 api 10 个 spec（runner 16 + runner-docker 37 用例）；§11 W1-16 标已落库 | PM 2026-12-21 handoff（W1-16 合入前 docs 同步） | 大乔、后羿、PM |
| 2026-12-21 | worker / outbox 落库同步：§1/§2 目录补 `worker.ts` / `queue/`；§2 env 补 `WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED`；§4.6 补 worker 段（outbox 5s 扫描、`dev.plan.generate` 占位、非法 payload 审计 `dev.step.failed`、compose 约束）；§11 W1-14 标已落库（8b3c41e） | PM 2026-12-21 handoff（worker/outbox 同步） | 大乔、后羿、PM |
| 2026-12-21 | PR #165 合并（`a51f7c2`）+ 架构 v1.0.1 / C7-2026-12-21-01 同步：文首 / §1 / §4.6（execute body `{ confirmationId, comment? }` 与 comment 规则）/ §7 前端进度（真实 DTO、会话接真实 API、视觉走查、门户仍 mock）/ §8 桌面 5xx 错误页 / §9.1 测试计数（api 10 files/117、desktop 34、ui 53、web-dev 15、web-portal 18 等）/ §10 CI 修复 / §11 W1-17..23、W1-27 状态 | PM 2026-12-21 handoff（PR #165 + 契约 v1.0.1 同步） | 大乔、PM、后羿、鲁班、张良、盾山 |
| 2026-12-21 | 桌面安装说明并入（G-7）+ 77f7bcb：§8 目录树补 `scripts/check-artifact.mjs` / `artifact.test.mjs` / `verify:artifact`、build 命令补 `verify:artifact` 与 `ELECTRON_MIRROR`、`extraResources` 图标、独立 workflow `.github/workflows/desktop-package.yml`；§9.1 desktop 40；§10 `desktop-package` 行更新 | PM 2026-12-21 handoff（合并张良桌面安装建议）+ `77f7bcb` | 大乔、张良、PM |
| 2026-12-21 | W3 第二批文档同步（后羿 `5c873e4` + 鲁班 `602deff`，随 PR w3-batch2）：§1/§2 目录补 `portal/` / `admin/` / `capability/` / `openapi.ts` / `dump-openapi.ts` / `openapi.d.ts`、env 补 `FILE_DATA_DIR` / `ORG`、`pnpm gen:types` 根命令；§4.6 补门户五态 / 动作确认 / R-7 comment / 幂等 / cancel 偏差 / 管理只读端点 / OpenAPI / outbox 防重投 / runner R-1..R-3 / compose / 迁移；§5.1 迁移 4 个；§7.1/§7.3 前端进度与 openapi.d.ts；§9.1 测试计数（api 12/166、web-dev 21、web-portal 24 等）；§10 gen:types 无 diff | PM 2026-12-21 handoff（W3 第二批文档同步） | 大乔、后羿、鲁班、PM |
| 2026-12-21 | 架构基线 md5 更新 + C8-2026-12-21-01（曹操 `663585c`）：`docs/architecture.md` 2037 行 / 232,317 字节 / md5 `df864d0b0a6947b5262f2f89a6add44f`（原 `63522b3a…` 过时）；`docs/architecture/contracts/data-model.md` 201 行 / 22,804 字节 / md5 `609aec6c2949d04df00afcbb7eaa2a68`（§2.8 `action_confirmations.params` / `summary`、§6 第 10 条、§7 变更记录）；文首 / §1 / §4.6 / §5.1 / §12.2 同步 | PM 2026-12-21 handoff（C8-2026-12-21-01 / data-model） | 大乔、曹操、PM |
| 2026-12-22 | PRD v1.4 增补同步：`docs/prd.md` E22 模型配置管理（开发端设置页：管理员配置 OpenAI 兼容 base_url/model/API key、测试连接、默认；BYO key；key 仅掩码 / 加密存储）+ E23 自然对话开发入口（首屏「新建会话」→ 输入需求 → AI 追问 → ModuleSpec 草稿 → G1 → F18 → G2）；文首 / §0 文档地图 / §12.2 当前基线改 v1.4（996 行 / 200,775 字节 / md5 `65a3fc380581e88a4e7ea61cb5cc67c3`） | PM 2026-12-22 handoff（PRD / user-guide 补模型配置与自然对话入口） | 大乔、PM |
| 2026-12-21 | Q-1/Q-2/Q-5 修复同步（`acc4126`，PR #167 合并 `3a2bddd` / head `458ade5`）：§2 env 补 `PORTAL_RATE_LIMIT_PER_MIN` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN` 与 LLM_* compose 透传说明；§4.6 补门户限流（每用户 60s 滑窗、429、execute 重放计数、prepare/cancel 未限流）、prepare 拒 `params[commentField]` 422（Q-5）、compose api 透传 `LLM_*` 与 `PORTAL_*`（Q-2）；§9.1 测试计数 api 12 files / 169（w3.integration 19、portal-unit 19、queue.integration 16、runner-docker 50 等；CI 待回填）；新增 §9.12 W2 待办 / 缺口清单（Q-3/Q-4/Q-6 + 记录项 + 限流小项）；§10 CI 状态更新 | PM 2026-12-21 handoff（PR #167 已合并，Q-1/Q-2/Q-5 文档同步） | 大乔、后羿、PM |
| 2026-12-22 | 对齐曹操契约补丁 C3/C7/C8-2026-12-22-01 / 架构 v1.0.2（工作树）：§4.2 权限码 24 → 25（`platform.model.manage` 仅 `platform_admin`）并补模型配置管理 / F17 端点口径（不新增 `SPEC_DRAFT`，`DRAFT` 即对话 + 草稿）；§5.1 表数 29 → 30（#30 `model_configs`、`module_specs.missing_items`，迁移待落库）；§2 env 补 `MODEL_CONFIG_SECRET`；§9.6 / §12.1 计数同步；文首 / §1 / §12.2 基线改 PRD v1.4 997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`、架构 v1.0.2（2073 行 / 251,927 字节 / md5 `5bf27682d8381c8e33982d53e8f8dba9` 工作树实测）、data-model 248 行 / 31,150 字节 / md5 `90ea09ed4ee32e3a416db79d05d453d7` | PM 2026-12-22 handoff（PRD v1.4 同步曹操契约补丁） | 大乔、曹操、后羿、PM |
