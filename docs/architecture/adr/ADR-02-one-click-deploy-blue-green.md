# ADR-02 · 一键部署：健康检查通过切活跃指针即自动发布 + 注册能力（同事务）

- 状态：**已采纳（PM 2026-12-20 D2 定稿；6 项跨草稿口径 2026-12-20 已定）**
- 主笔：曹操；相关：后羿（deploy-runner / api / worker）、盾山（降级与审计验收）、PM
- 落点：`docs/architecture/adr/ADR-02-one-click-deploy-blue-green.md`；契约：C5 `docs/architecture/contracts/jobs-and-images.md`、C6 `gateway.md`、C7 `errors.md`；架构 §8.2 / §13.1 D2

## 1. 背景与约束

- 无外部镜像仓库 / CI 可用（客户单机）；需在 5 分钟 p95 内完成构建、迁移、启动、健康检查；失败时旧版本继续服务；并发互斥。
- 发布不能有二次人工发布按钮（PRD 要求部署成功即自动发布并注册能力，同事务避免「已部署但门户搜不到」或「能力已注册但未部署」的中间态）。
- 约束：单机 Compose；应用制品在平台 DB（ADR-03）；依赖预烧镜像（无 `npm install`、离线）；只许加法迁移（C4）。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **制品与物化** | 部署源为 `code_version_files`；`deploy-runner` 物化到 `/data/apps/<appKey>/versions/<codeVersionId>/src`，产物 `dist/` 落同目录（沙箱复用临时副本）；不执行 `docker build` 与 `npm install`（依赖预烧 `app-builder:<templateVersion>` / `app-runtime:<templateVersion>`，离线构建 ≤4min） |
| D-2 | **状态机** | `app_deployments.status`: `pending → building → migrating → starting → healthy`；任一步失败 → `failed`；切换后旧活跃 → `superseded`；`applications.active_deployment_id` 指向当前服务部署；部署总超时 10 分钟 |
| D-3 | **互斥** | 部分唯一索引 `(application_id) WHERE status IN ('pending','building','migrating','starting')` + `pg_try_advisory_lock(hashtext('app_deploy:' \|\| app_key))`；已有进行中部署 → 409 `deploy_in_progress` |
| D-4 | **迁移** | 只允许加法迁移（expand-only）；按 `xingyu.app.json.migrations[]` 顺序逐文件单事务执行并记录 `app_schema_migrations(app_key, filename, checksum, applied_at, deployment_id)`；首个待应用迁移前 `pg_dump -Fc` → `/data/backups/pre-deploy-<deploymentId>.dump`（**保留最近 3 份，env 可调**；备份失败不迁移）；checksum 不一致 / 失败 → `failed`（`migrate_failed`，审计 `app.migration.blocked`） |
| D-5 | **健康检查** | 新容器 `GET /healthz` 轮询（间隔 1s、**生产总超时 60s**、`starting` 上限 3 分钟）；沙箱 app `/healthz` 30s 不变；通过才进入切换事务 |
| D-6 | **切换事务 + 自动发布（D2）** | 单事务：校验新部署 `healthy` → 旧活跃 `superseded` → `active_deployment_id = 新` → 按新 manifest 注册 / 更新能力与别名（旧 published → `deprecated`、删旧别名）→ 审计与事件 → `DEPLOYED → PUBLISHED → PORTAL_MATCHABLE` 同事务；提交后 `pg_notify('app_active_changed', appKey)`；**不设二次发布按钮**；保证不出现半新半旧 |
| D-7 | **回滚** | `POST /api/v1/apps/:key/rollback { toDeploymentId? }`（`app.rollback`；`Idempotency-Key` 必填）；缺省 = **切回上一成功版本**（P1-M 降级：不做任意历史版本选择 UI）；新建 `app_deployments(mode=rollback)` 复用旧制品 / 旧版本目录与旧镜像 tag（不重新构建、不跑迁移）→ 起旧版容器 → `/healthz` → 同一切换事务 + 能力回退 → 审计 `app.rollback`；不复活旧记录 |
| D-8 | **下线与管理动作** | `POST /api/v1/apps/:key/offline`（`app.offline`）：`applications.status = offline`、`active_deployment_id = null`、能力全部 `deprecated`、别名移除；`/app/:appKey/*` → 503 `app_unavailable`；停容器（版本目录保留）；重新上线需再次部署 |
| D-9 | **失败补偿与对账** | 失败 → `failed` + 日志（≤256KB 写 `log_text`，完整日志 `/data/logs/deploy-<id>.log`）+ 通知有 `app.deploy` 权限者 + `deploy_failure` 待办（下次部署 / 回滚成功后自动 complete，D6）；清理半成品容器 / 临时目录；**旧部署保持活跃**；runner 崩溃：`running` 超 15 分钟 → `failed`（`runner_crash`），按 label 清理孤儿容器，不自动重试 |
| D-10 | **API 与幂等** | `POST /api/v1/apps/:key/deployments { codeVersionId }`（`app.deploy`，必须带 `Idempotency-Key`）；同 key 同 body 重放原响应，同 key 不同 body → 409 `conflict`；重试 = 新建一条部署记录（同一 CodeVersion），保留上次失败日志 |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 成本 | 风险 | 结论 |
|---|---|---|---|---|
| ① 每次部署 `docker build` + `npm install` | 中 | 高：需外网 / 缓存、构建慢且不确定（超 4min 限额） | 客户单机无外网；构建不可复现 | 不采纳（依赖预烧镜像） |
| ② 停旧容器再起新容器（停机部署） | 低：失败时业务中断，违背「部署失败旧版继续」 | 低 | 违反 PRD F16 验收 | 不采纳 |
| ③ 部署后再手动点「发布」（二次发布） | 中 | 低 | 中间态：已部署未发布 / 能力与部署不一致；增加误操作面 | 不采纳（D2：切流即自动发布 + 注册能力同事务） |
| **④ 版本目录制品 + 蓝绿切换 + 单事务切活跃指针（采纳）** | 高：失败旧版继续、自动发布、可回滚 | 中：runner、备份、能力同步、对账 | runner 挂 `docker.sock`（D4 已接受）；构建时长需实测 | **采纳** |
| ⑤ 回滚 = 原地重启旧记录 / 恢复备份 | 中 | 低 | 复活旧记录破坏线性审计；恢复备份丢数据 | 不采纳（回滚 = 新 `mode=rollback` 部署，复用旧制品） |

## 4. 代价与风险

**代价**：需实现容器编排 runner（docker API/CLI）、版本目录管理、迁移前备份、网关热切换、能力 / 别名同步；约 9–11 人日 BE（估算，未验证）；迁移前备份占本地盘（保留 3 份）。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 迁移破坏旧版 | 只许加法迁移 + 生成器只产出加法 DDL + 迁移前备份 3 份 + 演练；回滚依赖旧代码兼容当前 schema |
| 构建超 2C / 2GB / 4min | 无 npm install，只做 `tsc` + `vite build`（预计 30–90s，需实测）；超时 → `timeout` |
| 健康检查通过后切换事务失败 | 事务回滚 → 新部署 `failed`（`switch_failed`）、清理新容器、旧活跃保持 |
| runner 崩溃 / 孤儿容器 | 启动对账：`running` 超 15 分钟 → `failed`（`runner_crash`）；按 labels 清理孤儿；不自动重试 |
| 能力 / 别名冲突 | 切换事务内校验 `capability_aliases` 唯一 `(tenant_id, alias_normalized)`，冲突 → `failed`（`alias_conflict`），旧活跃不变 |
| 重复点击 / 并发部署 | 部分唯一索引 + advisory lock + 409 `deploy_in_progress` + `Idempotency-Key` |
| 部署时长超 5 分钟 p95 | 触发复审（构建缓存 / 并行），当前不自动重试 |

## 5. 落地与验收

- **契约**：C5（`app.deploy` payload、`report.json` / 镜像 / templateVersion）、C6（活跃指针缓存 ≤2s / `pg_notify` / 503 语义）、C7（错误码 `deploy_in_progress` / `conflict` 等）、C4（迁移规则）。
- **实现 / issue**：W1-06（C5）、W1-13（Prisma / 迁移入口）、W1-15（Compose）、W1-16 / W1-17（runner / 镜像）；W2 deploy-runner 主流程；W3 门禁 ④⑤（切流 + 能力注册 + 回滚演练 1 次）；W4 门禁 ④（部署失败旧版继续 + 回滚成功）。
- **验收**：
  - deploy → build → migrate → start → health → 切流 → 自动发布 + 能力注册单事务（W3 门禁 ④）；
  - 任一步失败（`build_failed` / `backup_failed` / `migrate_failed` / `start_failed` / `health_timeout` / `switch_failed`）→ 旧版本继续服务 + `deploy_failure` 待办；
  - 回滚（上一成功版本）成功且能力同步回退；下线后 `/app/:appKey/*` → 503 `app_unavailable`。

## 6. 复审条件

- p95 部署时长 > 5 分钟或需优化构建缓存 / 并行 → 复审；
- 多应用并发部署需求出现 → 评估按应用独立 runner 或 K8s；
- 需要任意历史版本回滚 UI / 非加法迁移（expand-contract）→ 另出 ADR 并升级 P1-M 降级口径。
