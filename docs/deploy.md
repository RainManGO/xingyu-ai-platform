# 部署与运维（deploy）

> 状态：**W1 初版（2026-12-21 随 PR #165 合并 `a51f7c2` 与架构 v1.0.1 / C7-2026-12-21-01 同步；并入桌面端安装说明 G-7；同步 W3 第二批 `5c873e4` + `acc4126` 后端：compose api/migrate 非 root 用户与文件卷、runner R-1..R-3、OpenAPI 访问规则、门户限流 env、compose api 透传 `LLM_*`）**（开源交付文档 OS7）。依据 `docs/architecture.md` §5 / §12.4（v1.0.1）与 `docs/development.md` §2 / §10。仓内 `.env.example` 已落库（只列变量名）；`docker/compose.yml` 已扩为 7 服务（含 `sandbox-runner` / `deploy-runner`，未实跑），`scripts/` 部分已落库（`quickstart.sh` 待 W3）；未实测项以「需实测」标注。

## 1. 前提

| 项 | 要求 |
|---|---|
| 主机 | 最低 **4C / 8GB / 40GB SSD**（D3 参考机；NFR2「部署 p95 ≤5 分钟、门户路由 p95 ≤2.5s」以此为准）；沙箱并发 = 1 峰值估算 ≈4–4.5GB（需实测） |
| 系统 | Linux + Docker + Docker Compose v2（`docker compose version` ≥ 2.20） |
| 端口 | 宿主 `8080 → 80`（默认入口 `http://localhost:8080`）；HTTPS 可选 `443:443` + 证书 / 前置反代 |
| 数据库 | PostgreSQL 17 + `pg_trgm`（Compose 自带，仅内部访问，不发布宿主机端口） |
| 本地开发另需 | Node.js 22、pnpm 9（`corepack enable`） |
| 模型 | OpenAI 兼容端点（`LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY`，BYO key）；**可留空走降级**（别名 / 词法 / 菜单兜底）；本地 DeepSeek 的 GPU 主机单独核算，不占平台主机 |

## 2. Compose 服务与拓扑

单机 Docker Compose，7 个服务：

| 服务 | 职责 | 网络 / 卷 / 特权 |
|---|---|---|
| `caddy` | 托管 `web-dev/dist`（`/dev/*`）与 `web-portal/dist`（`/portal/*`、`/login*`）；反代 `/api/*`、`/app/*`、`/login*`、`/healthz`、`/readyz`；统一注入安全响应头（CSP 基线）；`/` → 302 `/login` | default；无特权；宿主 `8080:80`（HTTPS 可选 `443:443`） |
| `api` | 平台 REST `/api/v1/*`；gateway 代理 `/app/:appKey/*`；会话 / CSRF；调用内部 tool；门户五态 / 动作确认；管理只读端点；`GET /api/openapi.json` | default + `xingyu-apps`；非 root（`user: 1000:1000`）；挂 `xingyu-data:/data/files`（`FILE_DATA_DIR=/data/files`）；持 `DATABASE_URL`、`GATEWAY_MASTER_SECRET`、`SESSION_SECRET`、`LLM_*` |
| `worker` | `node dist/worker.js`（W2 骨架）：outbox 定时扫描（默认 5s）、`dev.plan.generate` 消费占位（`stubPlanGenerate`）、非法 payload 审计 `dev.step.failed`；通知 / 待办 outbox 补偿、清理 / 对账、备份任务待 W2–W3 实装 | `xingyu-net`（default）；非 root（`user: 1000:1000`）；不挂 `docker.sock`；持 `DATABASE_URL`、`LLM_*`；无 `SESSION_SECRET` / `GATEWAY_MASTER_SECRET` / `MIGRATE_DATABASE_URL` |
| `migrate` | 平台迁移（`prisma migrate deploy`，4 个迁移）+ 角色 / 扩展初始化（`docker/init-db.sql`）；`restart: "no"` 一次性 | default；`MIGRATE_DATABASE_URL`；非 root（`user: 1000:1000`） |
| `deploy-runner` | 消费 `app.deploy`：物化、离线构建、迁移前备份、应用迁移、启动 / 健康检查 / 切换、回滚、下线、清理（`RUNNER_ROLE=deploy`） | `xingyu-apps` + default；挂 `/var/run/docker.sock`（已接受风险 D4）+ `xingyu-data:/data`；持 `MIGRATE_DATABASE_URL`；**不持有 `GATEWAY_MASTER_SECRET`** |
| `sandbox-runner` | 消费 `dev.test.run`：一次性沙箱容器组（builder / app / test / 临时 PG）、限额、超时、清理、报告解析与判定（`RUNNER_ROLE=sandbox`） | default；挂 `/var/run/docker.sock`（D4）+ `xingyu-data:/data/sandbox`；不持 LLM key；非 root |
| `postgres` | 平台表（`public`）+ 应用 schema（`app_<key>`）+ pg-boss schema；RLS | `pgdata` 卷；default + `xingyu-apps`；不发布宿主机端口 |

- `xingyu-apps` 为 `internal: true` 内部网络：`api`、`deploy-runner`、`postgres`、各业务应用容器；业务应用容器**无宿主机端口**，只经网关 `/app/:appKey/*` 访问。
- 沙箱每次测试另建 `--internal` 临时网络（无外网、无端口映射），builder 容器 `--network none`，跑完 `docker rm -f`。
- **runner 容器加固（W3 第二批 R-1..R-3，`5c873e4`）**：docker run 必填 `--network`（仅 `none` 或 `xingyu-*`）、默认 `--user 1001:1001`；镜像白名单仅 `ghcr.io/<ORG>/xingyu-app-{builder|runtime|sandbox-test}:<tag>`（`ORG` 默认 `RainManGO`）与 `postgres:17`；`--pull never`；`FORBIDDEN_ENV_KEYS` 拒绝 `ADMIN_DATABASE_URL` / `TEST_DATABASE_URL` / `SEED_TEST_DATABASE_URL` / `POSTGRES_PASSWORD` / `COOKIE_SECRET` 等及 `*_MASTER_SECRET` / `*_API_KEY` 后缀（例外 `GATEWAY_HMAC_SECRET`）。

## 3. 配置（`.env`）

`cp .env.example .env`；`.env.example` **只列变量名不填密钥**，`.env` 不提交仓库（CI gitleaks 扫描）。完整变量表见 `docs/development.md` §2；以下为部署关键项：

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | 平台 `api` / `worker` 连接串，角色 `xingyu_app`（`NOBYPASSRLS`，非 owner） |
| `MIGRATE_DATABASE_URL` | 迁移角色 `xingyu_migrator`；仅 `migrate` / `deploy-runner` 使用 |
| `SESSION_SECRET` | 会话 / CSRF 签名；≥32 字节随机：`openssl rand -hex 32`；仅 `api` |
| `GATEWAY_MASTER_SECRET` | 网关 HMAC 主密钥；≥32 字节随机；仅 `api` 持有，不入库不入日志；轮换后需全量重新部署（P1 不做双密钥平滑轮换） |
| `LLM_ENABLED` / `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY` / `LLM_TIMEOUT_MS` | OpenAI 兼容端点；`LLM_API_KEY` 可空（走降级；空值语义 Q-4 待定，见 development §9.12）；仅 `api` / `worker`；compose 两服务均透传（`acc4126`，Q-2）；模型解析顺序：租户启用默认 DB 配置 → env `LLM_*` → 无（C8-2026-12-22-01） |
| `MODEL_CONFIG_SECRET` | 32 字节（64 位 hex 或 base64）：加密 `model_configs.api_key_ciphertext`（AES-256-GCM，C8-2026-12-22-01）；仅 `api` / `worker` 持有；缺失 / 非法且带 `apiKey` 保存 → 503 `model_unavailable` 不落行；服务启动不因缺失失败（实现待落库） |
| `APP_ORIGIN` | 外部访问 origin，默认 `http://localhost:8080` |
| `FILE_MAX_SIZE_MB` / `FILE_MIME_ALLOWLIST` / `ATTACHMENT_MAX_COUNT_PER_REF` / `TENANT_FILE_QUOTA_MB` / `FILE_STORAGE_BACKEND` | 附件限额与白名单（默认 10MB / jpg,png,webp,pdf / 单业务对象 ≤5 / 租户 1GB / P1 仅 `local`） |
| `XINGYU_DATA_DIR` / `DEPLOY_BACKUP_KEEP` | `/data`；部署前备份保留份数默认 3 |
| `FILE_DATA_DIR` | 本地文件存储根目录，默认 `/data/files`；compose `api` 挂 `xingyu-data:/data/files` 并注入该变量 |
| `DEV_MESSAGE_RETENTION_DAYS` | 对话消息保留天数（可配置） |
| `GATEWAY_MAX_BODY_MB` | 网关请求体上限，默认 20（由 Fastify 全局 body limit 承担，超限 413 `file_too_large`；Caddy 未加 `request_body` 限额） |
| `PORTAL_RATE_LIMIT_PER_MIN` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN` | 门户限流：`POST /api/v1/portal/route` 默认 20/min、`POST /api/v1/portal/actions/execute` 默认 30/min（每用户 `tenantId:userId` 60s 滑窗；超限 429 `rate_limited`；execute 幂等重放计 1 次；进程内 Map 不淘汰、多实例 W2 再优化；空 / 非法 / ≤0 回落默认；compose `api` 透传） |
| `WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED` | worker 的 outbox 定时扫描周期，默认 5000 ms（空值用默认；非数字 / 负数启动失败）；设 `1` 关闭定时扫描（worker 仍消费 `dev.plan.generate`） |
| `RUNNER_ROLE` / `RUNNER_RECONCILE_INTERVAL_MS` / `RUNNER_RECONCILE_DISABLED` | runner 角色（`sandbox` / `deploy`，必填，缺失 fail closed）、对账周期默认 60000 ms（`0` 仅启动跑一次）、设 `1` 关闭对账 |
| `ORG` | 可选，runner 镜像白名单组织名（默认 `RainManGO`）；非法值回落默认 |
| `SANDBOX_*` | 沙箱开关、并发 = 1、超时（总 600000 / build 240000 / test 300000 ms）、CPU / 内存限额、日志截断 ≤1MB |
| `DEMO_SEED` / `DEMO_ADMIN_EMAIL` / `DEMO_ADMIN_PASSWORD` | 仅本地演示；**生产务必 `DEMO_SEED=false` 并替换 demo 账号与口令** |
| `XINGYU_PLATFORM_URL` | 仅桌面端用，默认 `http://localhost:8080` |

- `GATEWAY_HMAC_SECRET` **不在平台 `.env` 配置**：由 `deploy-runner` 按应用派生 `appSecret` 注入该应用容器；master 不下发。
- `GET /api/openapi.json`：非 production 公开；production 需平台管理员会话（无 / 无效会话 401 `unauthorized`，非管理员 403 `forbidden`），`OPENAPI_ENABLED` 不绕过。CI `quality` 以 `pnpm gen:types` + `git diff --exit-code` 校验 `packages/api-types/src/openapi.d.ts` 无 diff。
- 生产必须把所有占位值替换为随机值；密钥只经环境变量注入，不写文件、不入库、不进日志 / 审计 / 错误响应 / 前端包。

## 4. 启动

```bash
git clone https://github.com/RainManGO/xingyu-ai-platform.git && cd xingyu-ai-platform
cp .env.example .env      # 填 LLM（可留空走降级）与随机密钥
docker compose up -d      # migrate 一次性 + 种子数据
```

启动顺序：`postgres` 就绪 → `migrate` 一次性执行平台迁移与角色 / 扩展初始化 → `api` / `worker` / `deploy-runner` / `sandbox-runner` 启动 → `caddy` 就绪（宿主 8080）→ 首次种子数据（部门 / 用户 / 角色权限 + demo 数据）。

| 探针 | 用途 |
|---|---|
| `GET /healthz` | 进程存活 |
| `GET /readyz` | 就绪：DB、pg-boss、磁盘余量、沙箱基础镜像存在性；内存不足时提示 |

- 健康检查口径：沙箱 app 容器 `/healthz` **30s**；生产部署 `/healthz` **60s**（启动阶段上限 3min）。
- 打开 `http://localhost:8080` → 302 `/login` → 登录后按权限落地：有任一 `dev.*` → `/dev/`；仅业务权限 → `/portal/`；兼岗默认 `/dev/` 可切换。
- 环境检查：`scripts/quickstart.sh`（检查 Docker、Compose v2、内存、磁盘、端口）。

## 5. 演示数据与重置（OS3）

- 种子：2 部门 3 账号（管理员 / 申请人 / 审批人，**demo 数据均为测试数据**）+ 25 权限码 / 5 角色种子（含 `platform.model.manage`）+ 能力种子 + 出差申请书签（预走正常生成 / 部署管线得到 CodeVersion + 活跃部署 + 示例数据 + 待办 / 通知样例）。
- 演示路径：开发端对话开发 → G1 → G2 → 生成 → G3 review → 沙箱测试 → G4 报告确认 → 一键部署 → 运行端门户「我想看我的出差申请」→ `confirm_action` 审批。
- 重置（清业务与开发链表、重建种子、重新登记已部署示例）：

```bash
docker compose run --rm api node dist/scripts/demo-reset.js   # 或 pnpm demo:reset
```

## 6. HTTPS（可选）

- 默认 `http://localhost:8080`（`caddy` 容器 `8080:80`）。
- 生产 HTTPS：`443:443` + 证书 / 前置反代；HTTPS 启用时启用 HSTS；`xingyu_session` Cookie 为 `Secure`（跨机内部测试请走 HTTPS，`Secure` Cookie 在非 localhost HTTP 下不生效）。
- 安全响应头由 Caddy 单点下发（`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`X-Frame-Options: DENY`、CSP 基线、`frame-ancestors 'none'`），桌面壳不改写不放宽：

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none';
base-uri 'self'; form-action 'self'
```

## 7. 业务应用部署与回滚（F16，平台内操作）

部署由平台内「一键部署」触发（需 `app.deploy` 权限；必须已通过 G4 人工确认测试报告），由 `deploy-runner` 执行：

1. 物化 CodeVersion 到 `/data/apps/<appKey>/versions/<codeVersionId>/{src,dist}`；
2. 离线构建（`--network none`，builder 2C/2GB/4min；不跑 `npm install`，依赖预烧进镜像）；
3. 若有待应用迁移：先 `pg_dump -Fc` 到 `/data/backups/pre-deploy-<deploymentId>.dump`（保留最近 3 份，备份失败不迁移）→ 执行只许加法的应用迁移（DDL 白名单）；
4. 启动新应用容器（1C/1GB、无端口、`xingyu-apps`、非 root、只读根、`--cap-drop=ALL`）→ 轮询 `/healthz`（生产 60s 超时）；
5. 单事务切换：healthy、旧版 superseded、`active_deployment_id`、能力注册、审计、`PUBLISHED → PORTAL_MATCHABLE`；随后停旧容器；
6. 失败：旧版继续服务、部署标 `failed`；**回滚** = 新建 `mode=rollback` 记录复用上一成功版本，走同一事务；
7. 部署日志：`/data/logs/deploy-<deploymentId>.log`（DB `app_deployments.log_text` 截断 ≤256KB）；回滚后可经 `/data/apps/...` 的最近成功版本恢复。

> 说明：部署总超时 10min（building ≤4、migrating ≤3、starting ≤3）；每应用并发 1；P1 单 runner 全局串行。

## 8. 备份与恢复（NFR3）

- **每日**：`pg_dump -Fc` 全库备份 + `/data`（files / apps / backups / logs）归档；由备份脚本（Compose 定时 / 宿主机 cron）执行。
- **部署前**：有待应用迁移时 `pg_dump -Fc` 到 `/data/backups/pre-deploy-<deploymentId>.dump`，保留最近 3 份（`DEPLOY_BACKUP_KEEP`）。
- **PITR**：依赖 PostgreSQL WAL 归档；P1 为**文档化操作**，不强制自动上线自动归档。
- **恢复演练**：每季度一次，P1 内至少 1 次并保留演练记录（验证备份可恢复、RPO / RTO 基线）。
- 一致性不依赖备份：业务表是事实源、outbox 补偿、任务幂等、部署失败旧版继续服务。

**参考恢复步骤（落地后由脚本固化）**：

```bash
# 1) 停写：停 api / worker / caddy（保留 postgres 或重建 postgres 容器）
docker compose stop api worker caddy
# 2) 恢复数据库（示例：从最新全库 dump 导入；按实际备份文件名替换）
docker compose exec -T postgres pg_restore --clean --if-exists -U xingyu_migrator -d xingyu < backups/<daily-or-pre-deploy>.dump
# 3) 恢复 /data（files / apps / backups / logs）归档
# 4) 重新启动并验证
docker compose up -d && curl -fsS http://localhost:8080/readyz
```

> 备份文件权限 `0600`；备份目录随 `/data` 卷保存；演练记录（日期、备份文件、恢复耗时、结果）留档。

## 9. 镜像、模板版本与离线

- 镜像：`xingyu/api:<version>`（api / worker / migrate / runner 共用镜像、不同入口）；`caddy` 多阶段镜像内含 `web-dev/dist` + `web-portal/dist`；模板镜像 `ghcr.io/<org>/xingyu-app-builder:<templateVersion>`、`xingyu-app-runtime:<templateVersion>`、`xingyu-sandbox-test:<templateVersion>`（`<org>` 默认 `RainManGO`）。
- `templateVersion` 格式 `<semver>+sha256.<12hex>`，绑定 CodeVersion / TestRun / Deployment 与镜像 tag；升级模板 = 升版本 + 重建镜像，保留最近 3 个模板版本镜像。
- 离线环境：`scripts/offline-images.sh save` / `load` 导出导入模板镜像（`app-builder` / `app-runtime` / `sandbox-test`）。
- 镜像漏洞扫描：Trivy（P1 只报告不阻断）。

## 10. 桌面端（Electron，内部测试包）

- 桌面端 `apps/desktop` **不进 Compose、不新增服务、不改后端**；由独立 workflow `.github/workflows/desktop-package.yml`（Actions → `Desktop Package`；`workflow_dispatch`、tag `desktop-v*`、`main` 上 `apps/desktop/**` / `assets/brand/**` / 根配置等路径触发；矩阵 `macos-latest` → `dist:mac`、`windows-latest` → `dist:win`；`CSC_IDENTITY_AUTO_DISCOVERY=false`）构建未签名包，`upload-artifact` 保留 30 天：
  - macOS：`xingyu-desktop-0.1.0-mac-arm64.dmg` / `xingyu-desktop-0.1.0-mac-x64.dmg` 及对应 `.zip`（命名规则 `xingyu-desktop-<version>-mac-<arch>.{dmg,zip}`）；
  - Windows：`xingyu-desktop-0.1.0-win-x64.exe`（NSIS 安装器，x64）。
  - artifact 名 `xingyu-desktop-macos-latest` / `xingyu-desktop-windows-latest`；tag 自动挂 Release 属 W3 后期项；`ci.yml` 中现有 `desktop-package` 骨架 job（typecheck / build / 图标检查）保留不动。
- 本地构建（仓库根目录已装依赖）：`pnpm --filter @xingyu/desktop dist:mac`（需 macOS 主机与 `apps/desktop/build/icon.icns`，由 `sips` 从 `assets/brand/desktop-512.png` 生成）或 `dist:win`（Windows）；产物在 `apps/desktop/release/`。CI / 本地均跑 `node apps/desktop/scripts/check-artifact.mjs --root apps/desktop/release`（或 `pnpm --filter @xingyu/desktop verify:artifact`）断言 `app.asar` 仅含 `out/**` + `package.json`，无 `src/tests/docs/.env/*.map` / 密钥 / web 源码。Electron 二进制下载不通时设 `ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/` 与 `ELECTRON_CUSTOM_DIR=31.7.7`。
- 地址与错误处理：地址解析顺序 env `XINGYU_PLATFORM_URL` → `userData/config.json`（`platformUrl`）；两者均无合法 http/https origin 时首屏直接显示本地地址页（默认预填 `http://localhost:8080`，不自动连接）；启动阶段失败回地址页并提示「连接失败」；连上后运行期主框架失败或 HTTP 5xx 落本地 `/error`（「重试」/「修改地址」）；证书错误走 `/certificate-error`，不提供忽略选项（需将受信任 CA 加入系统信任库）；4xx 不拦截。
- 数据位置：`userData` 为 macOS `~/Library/Application Support/xingyu-desktop/`、Windows `%APPDATA%\xingyu-desktop\`（`config.json` 地址、`window.json` 窗口位置尺寸 1200×800 / 最小 1024×720、Chromium 会话）；同 `appId`（`com.xingyu.platform.desktop`）覆盖安装保留 `userData`；不做自动更新。
- 不做：签名 / 公证、自动更新、Linux 包、深链、托盘、离线本地数据；P1 为内部测试用，对外分发需另出 ADR。
- 图标：`assets/brand/desktop-512.png`（macOS `icon.icns` 源）与 `assets/brand/desktop.ico`（Windows）；打包后 `extraResources` 将 `assets/brand/desktop-512.png` 拷到 `Contents/Resources/assets/brand/` 供 `BrowserWindow` 图标使用；详见 `assets/brand/README.md`。
- 安装 / 放行（macOS 右键 →「打开」/ `xattr -dr com.apple.quarantine /Applications/xingyu-desktop.app`；Windows SmartScreen「更多信息」→「仍要运行」）与用户侧操作说明见 [`user-guide.md`](user-guide.md) §3.5（仅限内部测试包）。

## 11. 已知限制与风险（P1）

- 单机为 P1 已接受单点；多节点 / 高可用 / K8s 不在 P1。
- `deploy-runner` 与 `sandbox-runner` 挂 `/var/run/docker.sock`（≈ 主机 root）为已接受风险（D4）；沙箱与生产应用容器不挂 docker.sock、不注入平台密钥。
- 应用容器共享 `xingyu-apps` 内部网络（隔离靠每应用派生密钥 + 每应用 DB 角色；per-app 网络隔离为 W2 可选加固）。
- 对象存储只留接口不实现，P1 文件存本地磁盘（`/data/files`）。
- 模型：LLM 不可用时门户走菜单兜底（F17/F18 降级路径）；F20 代码生成零 LLM。
- 关键限额与超时为起点值，需实测校准（沙箱 4C/8GB 参考机、5–10 次取 P95×1.5–2）。
- 未实测：镜像大小 / 启动时间、沙箱资源峰值、桌面包体 / 内存、覆盖率基线。

## 12. 故障排查

| 现象 | 先看 |
|---|---|
| 启动后打不开 | `docker compose ps`；`curl -fsS http://localhost:8080/healthz`、`/readyz`；`migrate` 是否一次性成功退出（`restart: "no"`） |
| 端口被占 / 内存不足 | `scripts/quickstart.sh` 检查 Docker、Compose v2、内存、磁盘、端口 |
| `migrate` 失败 | `docker compose logs migrate`；`MIGRATE_DATABASE_URL` 与 postgres 健康 |
| 部署卡住 / 失败 | `app_deployments.log_text` 与 `/data/logs/deploy-<deploymentId>.log`；`/healthz` 60s 超时；备份是否成功（备份失败不迁移）；旧版应继续服务 |
| 门户 / 智能体降级 | 检查 `LLM_ENABLED` / `LLM_BASE_URL` / `LLM_API_KEY`；模型不可用时走别名 / 词法 / 菜单兜底 |
| 写操作 403 `csrf_failed` / 401 | 同源 Cookie `xingyu_session` 与 `X-CSRF-Token`；跨机测试请走 HTTPS |
| demo 数据乱了 | `pnpm demo:reset`（或 compose 跑 `demo-reset.js`） |
| 沙箱残留容器 | 启动对账清理带 `xingyu.sandbox.run` label 的孤儿资源（>30 分钟）；`docker ps -a` 核对 |
| 桌面端打包 Electron 下载失败 / 安装被拦截 | 打包设 `ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/` 与 `ELECTRON_CUSTOM_DIR=31.7.7`（产物与校验见 §10）；安装放行与证书错误见 [`user-guide.md`](user-guide.md) §3.5（未签名内部测试包） |

## 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W1 初版 | 按架构 §5 / §12.4 与开发详细文档 §2 / §10 编写（OS7）；代码与脚本落库后同步实测值 |
| 2026-12-21 | worker / outbox 同步 | `worker` 服务行补入口 `node dist/worker.js`、`user: 1000:1000`、仅 `xingyu-net`、无 `SESSION_SECRET` / `GATEWAY_MASTER_SECRET` / `MIGRATE_DATABASE_URL`、不挂 `docker.sock` 与 W2 占位说明；env 表补 `WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED` |
| 2026-12-21 | PR #165 合并（`a51f7c2`）+ 架构 v1.0.1 / C7-2026-12-21-01 同步 | 文首基线更新为架构 v1.0.1、compose 7 服务现状；部署拓扑 / env 无新增（门户 execute body `{ confirmationId, comment? }` 属应用层契约，见 `docs/architecture/contracts/errors.md` C7-2026-12-21-01） |
| 2026-12-21 | 桌面安装说明并入（G-7） | §10 补独立 workflow `.github/workflows/desktop-package.yml`（触发 / 矩阵 / artifact）、本地打包 + `check-artifact.mjs` + `ELECTRON_MIRROR`、地址与错误处理、`userData` / 覆盖安装、`extraResources` 图标，并链接 `user-guide.md` §3.5；§12 加 Electron 下载失败 / 安装被拦截排查行 |
| 2026-12-21 | W3 第二批同步（`5c873e4`） | §2 compose `api` 补 `user: 1000:1000`、挂 `xingyu-data:/data/files` + `FILE_DATA_DIR=/data/files`，`migrate` 补 `user: 1000:1000`、迁移 4 个；补 runner 加固 R-1..R-3 bullet；§3 env 补 `FILE_DATA_DIR` / `ORG`，注明 `GET /api/openapi.json` 生产访问规则与 `pnpm gen:types` CI 无 diff |
| 2026-12-21 | Q-1/Q-2 修复同步（`acc4126`，PR #167） | 文首补 `acc4126`；§3 LLM_* 行注明 compose `api` / `worker` 均透传（Q-2）与 Q-4 空值语义待定；env 表补 `PORTAL_RATE_LIMIT_PER_MIN` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN`（默认 20/30、每用户 60s 滑窗、429、execute 重放计数） |
