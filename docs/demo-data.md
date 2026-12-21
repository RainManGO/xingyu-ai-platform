# 演示数据与重置说明（OS3 · demo-data）

> 状态：**W2 草案 v0.5**（2026-12-21，大乔；v0.5 同步密码哈希为 Node 内置 scrypt，见 PRD F1 P1 偏差记录）。依据：PRD v1.3 §5.2 / §7.1 OS3、`docs/architecture/contracts/permissions-roles.md`（C3 §3）、`docs/architecture/contracts/data-model.md`、`docs/architecture.md` §12.5、`docs/development.md` §2 / §5.3 / §9.6。
> **与 W1-22 对齐状态**：W1-22 种子骨架已落库（`apps/api/prisma/seed.ts`、`apps/api/scripts/demo-reset.ts`、根 `pnpm demo:reset`，commit `8930f96` / `e4ee537`）；§7 核对清单仍待逐项实跑后回填（示例应用 / 应用业务数据 / 待办通知样例以实际实现为准）。

## 1. 目的与原则

- **都是测试数据**：demo 种子不含任何真实个人信息 / 真实业务数据（NFR8）；账号、部门、申请均为演示占位。
- **一条命令可重置**：`pnpm demo:reset`（= `docker compose run --rm api node dist/scripts/demo-reset.js`）→ 任意时刻可回到可演示初态。
- **幂等**：`seed` 与 `demo:reset` 重复执行结果一致（不产生重复权限码 / 角色 / 用户 / 能力 / 申请）。
- **只用于本地演示**：`DEMO_SEED=true` 仅本地默认；生产必须 `DEMO_SEED=false` 并替换 demo 账号与口令（[`deploy.md`](deploy.md) §3）。
- **每次关键用例前重置**：K01–K08 等用例执行前 `demo:reset`，保证基线一致（dev §9.6）。

## 2. 种子内容清单

### 2.1 租户 / 部门 / 账号（3 账号 · 2 部门）

| 账号 | 建议邮箱 | 角色（C3 §3） | 部门 | 登录落地 | 用途 |
|---|---|---|---|---|---|
| 管理员 | `admin@example.local`（默认，`DEMO_ADMIN_EMAIL` 可覆盖） | `platform_admin` | 部门 B（见证 / 管理视角） | `/dev/`（兼岗默认开发端，可切 `/portal/`） | 开发端对话 / G1–G4 / 部署 / 管理只读页；`read_all` 全量查看 |
| 申请人 | `employee@example.local`（建议，待 W1-22 定） | `employee` | 部门 A | `/portal/` | 提交 / 查看 / 撤回自己的出差申请；门户「我想看我的出差申请」 |
| 审批人 | `approver@example.local`（建议，待 W1-22 定） | `approver` | 部门 A（部门负责人） | `/portal/` | 待我审批；门户「通过一下这张出差申请」→ `confirm_action` |

- 口令：**只经 env 提供**（`DEMO_ADMIN_PASSWORD` 等；`prisma/seed.ts` 读 env，缺省取 `.env.example` 的本地占位；仓库不写真实口令）；以 Node 内置 scrypt 哈希入库（`apps/api/src/common/auth/password.ts`，格式 `scrypt$N$r$p$salt$hash`；P1 偏差记录见 PRD F1：PRD 原写 argon2id，因 lockfile 冻结以 Node 内置 scrypt 实现，W3 评估 argon2id）。
- 部门：2 个（建议名称「产品部」= 部门 A、`市场部` = 部门 B；最终名称待 W1-22 定）；P1 单部门模型（`users.department_id`），不做跨部门兼职。
- 跨部门用例 K03 的「B 部门审批人」：**不新增 demo 账号**（PM 2026-12-21 裁定 Q-02）——用现有 `admin`（部门 B、`read_all`、跨部门按 404 语义）直连部门 A 申请详情 → 404 / 列表 0 行；盾山 e2e 如需独立测试账号，放 `tests/e2e` 测试夹具 / 独立测试种子，不进 demo 账号列表。

### 2.2 权限码（24 个）与角色（5 个）—— 逐项等于 C3 §3

**24 权限码**

- 业务 5：`trip.request.create`、`trip.request.cancel`、`trip.request.approve`、`trip.request.reject`、`trip.request.read_all`
- 开发 12：`dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.edit`、`dev.plan.comment`、`dev.plan.confirm`、`dev.code.generate`、`dev.code.edit`、`dev.code.review`、`dev.test.run`、`dev.test.confirm`、`dev.report.view`
- 应用 3：`app.deploy`、`app.rollback`、`app.offline`
- 平台 4：`platform.capability.write`、`platform.audit.read`、`platform.identity.manage`、`platform.todo.reassign`

**5 角色种子**

| 角色 key | 中文名 | 权限 |
|---|---|---|
| `platform_admin` | 平台管理员 | 全部 `platform.*` + `app.*` + `dev.*` + 业务权限 `trip.request.*`（含 `read_all`） |
| `developer` | 开发者 / 工程师（使用方） | `dev.*` 12 项 + `app.deploy`、`app.rollback` |
| `requester` | 需求方 / 业务客户 | `dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.comment`、`dev.plan.confirm`、`dev.report.view` |
| `employee` | 申请人 | `trip.request.create`、`trip.request.cancel` |
| `approver` | 审批人 | `employee` 全部 + `trip.request.approve`、`trip.request.reject` |

- 说明：`developer` 含 `dev.code.review`、`dev.test.confirm`、`app.deploy`、`app.rollback` 是 P1 允许兼岗（每次动作记 `acting_role` 并写审计）；`trip.request.read_all`、`platform.todo.reassign` 仅 `platform_admin`。
- 角色种子 `roles.tenant_id` 归属演示租户；权限码全局唯一（`permissions.code @unique`）。
- **审批授权口径（L-02，PM 2026-12-21 裁定方案 B）**：本部门任一持 `trip.request.approve` / `trip.request.reject` 的审批人可审批本部门 PENDING 单，OR `approver_user_id` = 当前用户；`approverUserId` 作默认指派 / 展示；`trip.request.read_all` 只读（不跨部门审批，`admin` 能否审批仅按「本部门 + 审批权限」或「被指派」判断）；并发两人审批同一单仅 1 成功、另 1 个 409 `conflict`（PRD §5.4）。第二个审批人（`approver2`，部门 A、`approver` 角色）按 Q-02 走 `tests/e2e` 夹具，**不进 demo 账号**；C4 §4 `trip_requests_update` 已按此更新。

### 2.3 能力种子（7 个）

种子落能力注册表（`capabilities.source='seed'` 或由示例应用部署注册；以 W1-22 实现为准），与 `docs/architecture/contracts/examples/capability-manifest.json` 一致：

| 能力 key | 类型 | permissionCode | 别名（示例） | binding |
|---|---|---|---|---|
| `trip.request.list` | page | `trip.request.create` | 我的出差申请、出差申请列表 | `/app/trip-request/trips` |
| `trip.request.approve.list` | page | `trip.request.approve` | 待我审批、待审批的出差申请 | `/app/trip-request/trips/pending` |
| `trip.request.create` | page | `trip.request.create` | 新建出差申请、申请出差 | `/app/trip-request/trips/new` |
| `trip.request.detail` | page | `trip.request.create` | 出差申请详情 | `/app/trip-request/trips/:id` |
| `trip.request.approve` | tool | `trip.request.approve` | 通过出差申请、批准出差申请 | `/app/trip-request/internal/tools/trip.request.approve` |
| `trip.request.reject` | tool | `trip.request.reject` | 驳回出差申请 | `/app/trip-request/internal/tools/trip.request.reject` |
| `trip.request.cancel` | tool | `trip.request.cancel` | 撤回出差申请 | `/app/trip-request/internal/tools/trip.request.cancel` |

### 2.4 出差申请书签（示例应用）

- **预走正常管线**：示例应用不是手写假数据——种子（或首次启动脚本）用「标准基座模板 + 出差 ModuleSpec」经生成器（F20）产出固定 CodeVersion → 登记活跃部署（`applications` / `app_deployments`，`status=healthy`）→ 登记能力（7 个 `published`）→ 应用 schema `app_trip_request`（角色 `xingyu_app_trip_request`，表 `trip_requests` / `trip_request_events`，不计入 29 张平台表）。
- **固定夹具**：ModuleSpec = `docs/architecture/contracts/examples/module-spec-trip.json`；应用清单 `xingyu.app.json`：`key=trip-request`、`name=出差申请`、`version=1.0.0`、`templateVersion=当前实际模板版本`（由 `node scripts/template-version.mjs` 按 `templates/app-base/**` + `packages/app-sdk/**` 计算，2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`；固定 2 文件 fixture 测试向量仍为 `0.1.0+sha256.a4d54d27d0f1`）、`port=3000`、`healthcheck.path=/healthz`、`permissions=[trip.request.* 五项]`。
- **示例业务数据（建议最小集，计数待 W1-22 定）**：
  - 部门 A 申请人（`employee`）提交的 1 张 `PENDING` 申请（审批人 = `approver`）——供门户「通过一下这张出差申请」演示 / 验收；
  - 1 张 `APPROVED`（已处理样例，供「自己已处理」数据范围与详情页展示）；
  - 1 张 `WITHDRAWN`（撤回样例）；
  - 1 张部门 B 的 `PENDING` 申请（跨部门越权 K03 夹具：部门 A 审批人不可见）。
  - 每张申请带 `title / destination / startDate / endDate / estimatedCost / reason / applicantUserId / approverUserId / departmentId / status / version` 等字段（见 ModuleSpec）。
- **待办 / 通知样例**：`approver` 有 1 条 open 待办（待审批：那张 PENDING 单）+ 1 条未读通知；`admin` 有开发端相关待办样例（若需要）；`deploy_failure` 待办样例不在初始种子（由失败注入用例生成）。
- 应用访问入口：`/app/trip-request/trips`（经网关 `/app/:appKey/*`）；未部署 / 已下线时显示维护页 `app_unavailable`。

## 3. 环境变量（种子相关）

| 变量 | 默认 | 说明 |
|---|---|---|
| `DEMO_SEED` | `true` | 仅本地演示；**生产必须 `false`** |
| `DEMO_ADMIN_EMAIL` | `admin@example.local` | 管理员账号邮箱 |
| `DEMO_ADMIN_PASSWORD` | 占位（`.env.example` 留空，`prisma/seed.ts` 取本地占位 / env） | 管理员口令；申请人 / 审批人口令若需 env 覆盖，W1-22 可另加同名风格变量并在本节回填 |

- `.env.example` 只列变量名不填值；`.env` 不入库；gitleaks 扫描（OS6）。
- 种子脚本打印账号清单时**不打印口令明文**；README / 演示文档里的 demo 口令仅为本地占位。

## 4. 重置流程（`pnpm demo:reset` 目标行为）

命令：`pnpm demo:reset` = `docker compose run --rm api node dist/scripts/demo-reset.js`（[`deploy.md`](deploy.md) §5）。

1. **前置检查**：确认 `DATABASE_URL` / `DEMO_SEED` 指向本地演示实例；生产 `NODE_ENV=production` 且 `DEMO_SEED=false` 时拒绝执行并退出非 0（防止误清生产）。
2. **清空业务与开发链路数据**（按依赖顺序清；表名以 C8 为准）：`action_confirmations`、`audit_events`、`notifications`、`notification_preferences`、`todo_tasks`、`idempotency_keys`、`file_objects`、`apps_schema...`（`app_deployments`、`applications`、`app_schema_migrations`）、`capability_aliases` / `capability_versions` / `capabilities`、`dev_confirmations`、`test_reports` / `test_runs`、`code_reviews`、`code_version_files` / `code_versions`、`design_plans`、`module_specs`、`dev_messages`、`dev_sessions`、`user_roles`、`roles` / `role_permissions` / `permissions`、`users`、`departments`、`tenants`（以及应用 schema `app_trip_request` 中的 `trip_requests` / `trip_request_events`；应用 schema 本身保留 / 幂等重建）。
3. **重建种子**：§2.1–§2.4（租户 / 2 部门 / 3 账号 / 24 权限码 / 5 角色 / 7 能力 / 出差申请书签 / 示例数据 / 待办通知样例）。
4. **重新登记已部署示例**：确保示例应用 `trip-request` 处于 `active` + 活跃部署 `healthy` + 能力 `published`；示例容器 / 静态数据就绪（以 W1-22 / W2 实现为准）。
5. **输出摘要**：清理行数、种子对象计数、账号列表（不含口令）、可访问地址 `http://localhost:8080`。

- 重置期间应用容器可能短暂不可用；结束后 `GET /readyz` 正常、门户可匹配「我想看我的出差申请」。
- 幂等：连续执行两次结果一致（SEED-03）。

## 5. 演示路径与账号分工（对接 README 快速开始）

| 步骤 | 账号 | 端 | 操作 |
|---|---|---|---|
| 1 | `admin` | 开发端 `/dev/` | 新建会话 → 对话「我们要做一个出差申请单，员工能提交出差申请、看审批进度；部门负责人审批通过或驳回并填写审批意见」→ G1 确认规约 → F18 生成方案 → G2 确认 → F20 生成代码 → G3 review 通过 → F22 测试 → G4 确认报告 → 一键部署 |
| 2 | `employee` | 运行端 `/portal/` | 说「我想看我的出差申请」→ 跳列表（`trip.request.list`）；可新建申请 / 撤回自己的待审批单 |
| 3 | `approver` | 运行端 `/portal/` | 说「待我审批的出差申请」→ 跳待我审批；说「通过一下这张出差申请」→ 弹确认（5 分钟内有效）→「确认执行」→ 已通过 |

- 三个账号都可用于验证登录落地（UI-02）与两端切换（UI-04）：`admin` 兼岗 → `/dev/` 可切 `/portal/`；`employee` / `approver` 仅业务权限 → `/portal/`，无「开发工作台」入口。
- 建议的演示前动作：`pnpm demo:reset` → 打开 `http://localhost:8080` → 302 `/login`。

## 6. 与验收用例的对应

| 用例 | 依赖的种子 / 夹具 |
|---|---|
| SEED-01 | 24 权限码 + 5 角色矩阵（§2.2） |
| SEED-02 | `approver` 账号 + 可撤销的 `trip.request.approve` 授予 |
| SEED-03 | `demo:reset` 幂等（§4） |
| SEED-04 | 应用 schema `app_trip_request` + 2 张应用表（§2.4） |
| TRIP-01..07 | 部门 A 的 `PENDING` / `APPROVED` / `WITHDRAWN`、部门 B 的 `PENDING` 申请 + 3 账号；TRIP-07 另需 e2e 夹具 `approver2`（部门 A、`approver` 角色，非 demo 账号） |
| K03 / K04 | 部门 B 的 `PENDING` 申请 + 第二租户（测试内构造，不污染种子） |
| PORTAL-03..08 | 7 个能力 + 别名 + 示例话语 + `approver` / `employee` 权限差异 |
| E2E-01 | §5 演示路径全链路 |

## 7. 与 W1-22 种子骨架对齐清单（落库后逐项核对）

| # | 核对项 | 现状（2026-12-21） | W1-22 落库后 |
|---|---|---|---|
| 1 | `apps/api/prisma/seed.ts` 存在且读 `DEMO_*` env | 未落库 | ☐ |
| 2 | `demo-reset` 脚本 + `pnpm demo:reset` 根脚本 | 未落库（`scripts/` 空、`package.json` 无 `demo:reset`） | ☐ |
| 3 | 24 权限码 / 5 角色逐项等于 C3 §3（SEED-01） | 待核对 | ☐ |
| 4 | 3 账号邮箱、部门名称、示例申请条数与本文一致（或回填本文） | 待定 | ☐ |
| 5 | 7 个能力 key / alias / binding 与 `capability-manifest.json` 一致 | 待核对 | ☐ |
| 6 | 示例应用 `trip-request` / `templateVersion` = 当前实际模板版本（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`；固定 fixture `0.1.0+sha256.a4d54d27d0f1` 仅测试向量）/ 活跃部署 `healthy` | 待核对 | ☐ |
| 7 | 待办 / 通知样例；重置后 `approver` 有 1 条 open 待办 + 1 条未读通知 | 待核对 | ☐ |
| 8 | `demo:reset` 幂等 + 生产 `DEMO_SEED=false` 拒绝执行 | 待核对 | ☐ |
| 9 | Q-02：K03 的「B 部门审批人」用 `admin` 覆盖（已裁定，不新增 demo 账号） | 已定（PM 2026-12-21） | ☑ |
| 10 | L-02：审批授权方案 B（本部门持权审批人或被指派）；demo 账号不变，e2e 夹具 `approver2`（部门 A 审批人）由 `tests/e2e` 自建、不进 demo 种子 | 已定（PM 2026-12-21） | ☑ |

## 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W2 草案 v0.1 | 首版 demo 数据说明（OS3）：3 账号 / 2 部门 / 24 权限码 / 5 角色 / 7 能力 / 出差申请书签 / 重置流程 / 验收对应 / W1-22 对齐清单 |
| 2026-12-21 | v0.2 | Q-02 已裁定（K03 用 `admin` 覆盖，不新增 demo 账号；e2e 测试账号放测试夹具 / 独立测试种子） |
| 2026-12-21 | v0.3 | L-02 已裁定（方案 B）：§2.2 增审批授权口径说明；§6 TRIP-01..06 → TRIP-01..07（TRIP-07 需夹具 `approver2`）；§7 增第 10 项 |
| 2026-12-21 | v0.4 | templateVersion 口径：示例应用取当前实际模板版本（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`），固定 2 文件 fixture `0.1.0+sha256.a4d54d27d0f1` 仅作测试向量；W1-22 落库状态同步 |
| 2026-12-21 | v0.5 | 密码哈希同步 PM 2026-12-21 裁决 / PRD F1：Node 内置 scrypt（`scrypt$N$r$p$salt$hash`），argon2id 记 P1 偏差、W3 评估 |
