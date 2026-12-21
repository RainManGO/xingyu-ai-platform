# C8 · 数据模型与枚举定稿（W1-09）

- owner：曹操 + 后羿（review：盾山；W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**；契约变更记录见 §7（1 条：C8-2026-12-21-01 `action_confirmations` 增 `params` / `summary`）
- 落点：`docs/architecture/contracts/data-model.md`；Prisma 基线：`apps/api/prisma/schema.prisma`；手写 SQL 迁移：`apps/api/prisma/migrations/`（平台自身迁移，不与应用迁移 `app_schema_migrations` 混）
- 对齐：`docs/architecture.md` v1.0（W1-10 定稿冻结） §4.2 / §9 / §10；`docs/prd.md` v1.3 §10

## 1. 表清单（P1，**共 29 张新建/改造平台表（含 `idempotency_keys`）** + 1 视图 + 2 张应用自有表）

> 口径定稿（2026-12-20 后羿/盾山核对）：下表编号 1–29 为 P1 新建/改造平台表（**含 `idempotency_keys`**，以清单编号长度为准，共 29 张）；`user_directory` 是视图不是表；`trip_requests`/`trip_request_events` 为应用自有表（建在应用 schema `app_trip_request`，由应用迁移建，不计入 29）。既有未改核心表 `tenants`、`sessions` 不计入 29。

| # | 表 | 类别 / 说明 |
|---|---|---|
| 1 | `users` | 基座 / 身份；+`department_id`、`display_name`、`status` |
| 2 | `departments` | 基座 / 身份；`id, tenant_id, name, parent_id` |
| 3 | `permissions` | 基座 / 身份；`code, name, description`（复用既有结构并落种子） |
| 4 | `roles` | 基座 / 身份；`key, name, tenant_id nullable`（落种子） |
| 5 | `role_permissions` | 基座 / 身份（落种子） |
| 6 | `user_roles` | 基座 / 身份 |
| 7 | `capabilities` | 能力 / 动作 / 审计；+`application_id, source` |
| 8 | `capability_versions` | 能力 / 动作 / 审计；+`deployment_id, code_version_id` |
| 9 | `capability_aliases` | 能力 / 动作 / 审计；别名 |
| 10 | `action_confirmations` | 能力 / 动作 / 审计；动作确认单核销（字段见 §2.8） |
| 11 | `audit_events` | 能力 / 动作 / 审计；+`session_id, spec_version, plan_version, code_version, test_run_id, deployment_id` |
| 12 | `dev_sessions` | AI 开发链路 |
| 13 | `dev_messages` | AI 开发链路 |
| 14 | `module_specs` | AI 开发链路 |
| 15 | `design_plans` | AI 开发链路 |
| 16 | `code_versions` | AI 开发链路 |
| 17 | `code_version_files` | AI 开发链路 |
| 18 | `code_reviews` | AI 开发链路；+`acting_role`、`superseded_at`（见 §2.3） |
| 19 | `test_runs` | AI 开发链路 |
| 20 | `test_reports` | AI 开发链路；+`created_at`、`report_ref`（见 §2.4） |
| 21 | `dev_confirmations` | AI 开发链路；+`acting_role`（见 §2.4） |
| 22 | `applications` | 应用 / 部署；+`active_deployment_id`、`status` |
| 23 | `app_deployments` | 应用 / 部署；+`mode, template_version, image_tag, error_code, error_message, logs_ref, started_at, finished_at` |
| 24 | `app_schema_migrations` | 应用 / 部署；迁移记录（平台 `public`） |
| 25 | `notifications` | 协作 |
| 26 | `notification_preferences` | 协作 |
| 27 | `todo_tasks` | 协作 |
| 28 | `file_objects` | 协作 |
| 29 | `idempotency_keys` | 协作 / 幂等内部表（字段见 §2.8） |

- **视图（非表）**：`user_directory`（`id, tenant_id, display_name, department_id, department_name`，定义见 C4 §5）。
- **应用自有表（不计入 29，建在 `app_trip_request` schema）**：`trip_requests`、`trip_request_events`（见 C4 §0/§4）。
- 分析埋点 P1 用管理端查询 + 导出 CSV（不建分析表）。

## 2. 关键表字段（定稿；非关键字段在实现时按这里增减需回填本表）

### 2.1 `dev_sessions`

`id uuid pk`、`tenant_id uuid`、`title text`、`state DevSessionState`、`created_by uuid`、`spec_id uuid?`、`plan_id uuid?`、`code_version_id uuid?`、`test_run_id uuid?`、`deployment_id uuid?`、`created_at`、`updated_at`。
索引：`(tenant_id, created_by, created_at desc)`、`(tenant_id, state)`。

### 2.2 `module_specs` / `design_plans`

`module_specs`：`id, tenant_id, session_id, version int, content jsonb, status ArtifactStatus, content_hash text, created_by, confirmed_by?, confirmed_at?, created_at`；唯一 `(session_id, version)`。
`design_plans`：`id, tenant_id, spec_id, spec_version int, version int, content jsonb, status ArtifactStatus, content_hash, missing_items jsonb default '[]', created_by, confirmed_by?, confirmed_at?, created_at`；唯一 `(session_id 经 spec, version)`——加 `session_id` 冗余列便于查询，唯一 `(session_id, version)`。

### 2.3 `code_versions` / `code_version_files` / `code_reviews`

`code_versions`：`id, tenant_id, session_id, plan_id, plan_version int, version int, template_version text, source CodeVersionSource, parent_code_version_id uuid?, content_hash text, diff_ref text?（当前 vs 上一版本的 unified diff 存 text 或 file 表）, artifacts jsonb（{files:[{path,hash,size}], manifest, entry, migrations}）, status CodeVersionStatus, created_by, created_at`。
`code_version_files`：`id, code_version_id, path text, content text（P1 直接存文本；二进制不走生成器）, content_hash, size, diff_ref?`；唯一 `(code_version_id, path)`。
`code_reviews`：`id, tenant_id, code_version_id, plan_version int, reviewer_id, acting_role text, decision CodeReviewDecision, comments jsonb（[{path, body, authorId, createdAt}]，P1 文件级）, diff_hash, superseded_at timestamptz?, created_at`。
- `acting_role`：兼岗留痕（大乔要求 / PM 定；如 `developer`、`reviewer`），**不进唯一键**；同值写入审计 `params.actingRole`。
- **有效 approved 至多一条（盾山 ⑧）**：`CREATE UNIQUE INDEX code_reviews_one_effective_approved ON code_reviews (code_version_id) WHERE decision = 'approved' AND superseded_at IS NULL;`。流程：新 `approved` 插入前同事务将旧 `approved` 行置 `superseded_at = now()`（或已 rejected 的行不动）；`approved → rejected → approved` 序列合法（第二次 approved 前旧行已 superseded 或本就 rejected）；验收必须覆盖该序列（§6）。

### 2.4 `test_runs` / `test_reports` / `dev_confirmations`

`test_runs`：`id, tenant_id, code_version_id, session_id, status TestRunStatus, trigger TestRunTrigger, template_version, image_version, exit_code int?, failure_reason text?, duration_ms int?, peak_resources jsonb?, results jsonb?, coverage jsonb?, logs_ref text?, report_id uuid?, started_at?, finished_at?, created_at`。
`test_reports`：`id, tenant_id, test_run_id, code_version_id, report_ref text, summary jsonb, content_hash text, created_at timestamptz not null default now(), exported_at?`。
- `report_ref`：原始报告引用（`/data/test-runs/<runId>/report.json` 或对象存储 ref），冻结写入。
- `content_hash`：**原始 `report.json` 文件字节的 `sha256_hex`**（与 C3 §4.2 `file_hash` 规则一致；不是对 summary 重新 canonical 序列化）。
- `summary`：可查询摘要（`critical`、`coverage`、`cases` 汇总、`meta`），供列表/详情查询；完整原文在 `report_ref`。
- `test_runs.report_id`：冗余列，通过时**同事务**与 `test_reports` 插入一起写入（失败运行不插 report）。
- 唯一 `test_reports(test_run_id)`。

`dev_confirmations`：`id, tenant_id, session_id, gate text（G1|G2|G3|G4）, artifact_type text, artifact_id uuid, artifact_version int, content_hash text, confirmed_by, acting_role text, confirmed_at, comment text?, reassigned_from uuid?`；**唯一键 `(session_id, gate, artifact_id)`（去掉 `content_hash`，2026-12-20 后羿/盾山对齐定稿：同一产物同一 gate 仅一条有效确认；改派留痕走更新或另起行但不得破坏该唯一键语义——改派记录写 `reassigned_from` 并更新本行 `confirmed_by`，或在 `audit_events` 留痕，另起行会冲突故不允许）**。`content_hash` 仍记录并用于护栏校验（重算比对，不一致 → 409 `stale_report`/`hash_mismatch`）。`acting_role` 不进唯一键；同值写审计 `params.actingRole`。**G3 确认来源**：`code_reviews.decision=approved`（且 `superseded_at IS NULL`）生成/对应一条 `dev_confirmations(gate=G3, artifact_type=CodeVersion)`；G4 确认由 `dev.test.confirm` 写 `dev_confirmations(gate=G4, artifact_type=TestReport, content_hash=report.content_hash)`。

### 2.5 `applications` / `app_deployments` / `app_schema_migrations`

`applications`：`id, tenant_id, key, name, status ApplicationStatus, active_deployment_id uuid?, manifest jsonb, db_password text?, created_at, updated_at`；唯一 `(tenant_id, key)`。
- `db_password`：每应用运行角色 `xingyu_app_<key>` 的口令（`deploy-runner` 首次创建角色时随机生成写入，后续部署沿用；轮换 = `ALTER ROLE` + 更新本列 + 重建该应用容器）；仅平台角色可读写（应用角色对 `public.applications` 无权限）；不得写日志 / 进入 manifest / 出现在 API 响应；明文存储为 P1 自托管接受项（C4 §0）。
- 应用 DB schema/角色由 `key` 确定性派生（`app_<key>` / `xingyu_app_<key>`，见 C4 §0），不另存列；部署时由 `deploy-runner` 幂等创建/授权。
`app_deployments`：`id, tenant_id, application_id, code_version_id, mode AppDeploymentMode, status AppDeploymentStatus, template_version, image_tag, container_id?（或 runtime jsonb {containerId, ip, port}）, error_code?, error_message?, logs_ref, started_at, finished_at, created_by, created_at`。
- 部分唯一索引互斥：`CREATE UNIQUE INDEX app_deployments_one_active ON app_deployments (application_id) WHERE status IN ('pending','building','migrating','starting')`。
- 并发保护：`pg_advisory_xact_lock(hashtext('app_deploy:'||application_id))`。
`app_schema_migrations`：`app_key, filename, checksum, applied_at, deployment_id`；主键 `(app_key, filename)`（见 C4 §1）。

### 2.6 `dev_messages`、`trip_requests`、`trip_request_events`、`notifications`、`notification_preferences`、`todo_tasks`、`file_objects`

- `dev_messages`：`id, session_id, tenant_id, role（user|assistant|system）, content text, created_at`。
- `trip_requests`：**应用自有表，建于 `app_trip_request` schema（应用迁移建，C4 §0/§4）**（`id, tenant_id, title, destination, start_date, end_date, estimated_cost, reason, applicant_user_id, approver_user_id, department_id, approval_comment, status, version, created_by, created_at, updated_at`）；`version` 乐观锁。
- `trip_request_events`：`id, tenant_id, trip_request_id, action（create|approve|reject|cancel）, from_status, to_status, comment, actor_user_id, created_at`。
- `notifications`：`id, tenant_id, user_id, type NotificationType, title, body, link?, ref_type, ref_id, dedupe_key, read_at?, created_at`；唯一 `(tenant_id, user_id, dedupe_key)`。
- `notification_preferences`：`id, user_id, type NotificationType, enabled bool`；唯一 `(user_id, type)`；缺省 = enabled（默认全开）。
- `todo_tasks`：`id, tenant_id, user_id, type TodoTaskType, ref_type, ref_id, title, source, status TodoTaskStatus, due_hint?, done_at?, reassigned_from?, created_at`；部分唯一索引：`UNIQUE (tenant_id, type, ref_type, ref_id, user_id) WHERE status = 'open'`。
- `file_objects`：`id, tenant_id, root_id uuid not null, storage_key, storage_backend（'local'）, name, mime, size bigint, version int default 1, parent_file_id?, ref_type?, ref_id?, uploaded_by, status FileObjectStatus, created_at, deleted_at?`；`root_id` 为文件对象根（首次上传生成 uuid，新版本复用）；`storage_key` = `<rootId>/<version>`（服务端生成，不含用户文件名；存储路径 `$FILE_DATA_DIR/<tenantId>/<rootId>/<version>`，与 ADR-06 / C5 §5 一致）；唯一 `(root_id, version)`；`ref_type='trip_request'` 为出差附件。

### 2.7 `capabilities` / `capability_versions` / `capability_aliases` 扩展

- `capabilities` 加 `application_id uuid?`、`source text（'seed'|'deployment'）`；`capability_versions` 加 `deployment_id uuid?`、`code_version_id uuid?`；`capability_aliases`：`id, tenant_id, capability_id, alias_normalized text, alias_raw text`；唯一 `(tenant_id, alias_normalized)`。
- 部署同事务注册：`capabilities` upsert（key 唯一）→ `capability_versions` 插 published 新版本 → 旧版本 archived → `capability_aliases` 替换本应用别名 → `audit_events` `capability.registered`。
- 下线：`capabilities.status=deprecated`（`capability_versions` archived）；**删除本应用别名行（释放别名，其他应用可再用）**；门户不再匹配（`deprecated` 不入候选）。

### 2.8 `action_confirmations` / `idempotency_keys`（后羿必改 ③）

`action_confirmations`（C2 §3 平台核销逻辑落表；一次性动作确认）：

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | uuid pk | 即 `confirmationId`（`X-Xingyu-Confirmation-Id`） |
| `tenant_id` | uuid not null | 租户 |
| `user_id` | uuid not null | 发起确认的用户（核销时必须等于当前用户） |
| `capability_key` | text not null | 动作对应能力 key |
| `params_hash` | text not null | `sha256_hex(canonicalJson(params))`（C3 §4.1） |
| `params` | jsonb not null default `'{}'` | 服务端生成的 prepare 参数快照（C8-2026-12-21-01；execute 从本列读取并调 tool，不接受客户端改参；`comment` 不入本列 / 不入 `params_hash`，见 C7 §3） |
| `summary` | text not null default `''` | 服务端生成的确认摘要（弹窗展示用；C8-2026-12-21-01） |
| `status` | enum `ActionConfirmationStatus`: `pending \| used \| expired` | 一次性；`pending → used`（成功调用后同事务核销）或 `pending → expired` |
| `expires_at` | timestamptz not null | 默认 `created_at + interval '5 minutes'`（PRD v1.3 F5；PM 2026-12-20 裁定）；过期 → 不可用（`expired`） |
| `created_at` | timestamptz not null | — |
| `used_at` | timestamptz? | 核销时间 |

索引：`(tenant_id, user_id, status)`、`(expires_at)`（清理/过期扫描）。核销规则：调用前校验 `id` 存在、`user_id`=当前用户、`capability_key` 匹配、`params_hash` 一致、`status='pending'`、未过期；调用成功（200）后**同事务**置 `used` + `used_at`；失败不核销（可重试至过期）。

`idempotency_keys`（C7 `Idempotency-Key` 存储，内部表）：

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | uuid pk | — |
| `tenant_id` | uuid not null | 租户 |
| `key` | text not null | 客户端 `Idempotency-Key`（1–128 字符，`[A-Za-z0-9_.:-]`） |
| `request_hash` | text not null | `sha256_hex(method + "\n" + path + "\n" + canonicalJson(body))`；同 key 不同请求体 → 409 `conflict`（C7 §2；PM 2026-12-20 裁定） |
| `response_status` | int? | 首次响应状态码（完成前 NULL） |
| `response_body` | jsonb? | 首次响应体（缓存重放） |
| `created_at` | timestamptz not null | — |
| `expires_at` | timestamptz not null | 默认 `created_at + interval '24 hours'`；过期清理任务删除 |

唯一键：`UNIQUE (tenant_id, key)`。

## 3. 枚举定稿

| 枚举 | 值 |
|---|---|
| `DevSessionState` | `DRAFT \| SPEC_CONFIRMED \| PLAN_GENERATED \| PLAN_CONFIRMED \| CODE_GENERATED \| CODE_REVIEWED \| TESTED \| TEST_CONFIRMED \| DEPLOYED \| PUBLISHED \| PORTAL_MATCHABLE \| CANCELLED` |
| `ArtifactStatus` | `draft \| confirmed \| superseded` |
| `CodeVersionStatus` | `generated \| review_approved \| review_rejected \| superseded` |
| `CodeVersionSource` | `generated \| edited \| regenerated` |
| `CodeReviewDecision` | `approved \| rejected` |
| `TestRunStatus` | `queued \| running \| passed \| failed` |
| `TestRunTrigger` | `auto \| rerun` |
| `ApplicationStatus` | `draft \| active \| offline` |
| `AppDeploymentStatus` | `pending \| building \| migrating \| starting \| healthy \| failed \| superseded` |
| `AppDeploymentMode` | `deploy \| rollback` |
| `CapabilityType` | `page \| tool` |
| `CapabilityStatus` | `draft \| published \| deprecated` |
| `CapabilityVersionStatus` | `draft \| published \| archived` |
| `TodoTaskStatus` | `open \| done \| reassigned` |
| `TodoTaskType` | `trip_approval \| dev.spec_confirm \| dev.plan_confirm \| dev.code_review \| dev.test_confirm \| deploy_failure \| confirmation_reassigned` |
| `NotificationType` | `trip.submitted \| trip.approved \| trip.rejected \| trip.withdrawn \| dev.gate.pending \| deploy.succeeded \| deploy.failed \| todo.assigned \| todo.reassigned` |
| `FileObjectStatus` | `active \| archived` |
| `ActionConfirmationStatus` | `pending \| used \| expired` |
| `AuditResult` | `success \| failure` |

> 状态机允许的 `DevSessionState` 转移、部署状态转移、动作/护栏矩阵：以 `docs/architecture.md` v1.0（W1-10 定稿冻结） **§8.1（状态机）/ §8.2（部署）/ §6.2（RLS）**为准，不在本文件重复。

## 4. 索引与约束（必建）

- 所有含 `tenant_id` 的业务表：`ENABLE + FORCE ROW LEVEL SECURITY` + **`USING` 与 `WITH CHECK` 两处都写租户断言**，业务可见性按命令（SELECT/INSERT/UPDATE/DELETE）拆分策略（模板见 C4 §3/§4）；应用表位于 `app_<key>` schema，由每应用角色 `xingyu_app_<key>` 访问（C4 §0/§5）。
- `dev_sessions(tenant_id, created_by, created_at desc)`；`module_specs(session_id, version)` 唯一；`design_plans(session_id, version)` 唯一；`code_versions(session_id, version)` 唯一；`dev_confirmations(session_id, gate, artifact_id)` 唯一（不含 `content_hash`）；`code_version_files(code_version_id, path)` 唯一；`code_reviews` 部分唯一索引 `code_reviews_one_effective_approved ON (code_version_id) WHERE decision='approved' AND superseded_at IS NULL`；`test_reports(test_run_id)` 唯一；`action_confirmations` 主键 `id`，索引 `(tenant_id, user_id, status)`；`idempotency_keys(tenant_id, key)` 唯一。
- `notifications(tenant_id, user_id, dedupe_key)` 唯一；`todo_tasks` 部分唯一 open；`file_objects(tenant_id, ref_type, ref_id)` 索引、`storage_key` 唯一；`app_deployments` 部分唯一活跃；`capability_aliases(tenant_id, alias_normalized)` 唯一。
- `audit_events` 仅 `INSERT/SELECT`（`xingyu_app` 无 UPDATE/DELETE），序列 `USAGE`。

## 5. 审计 / 埋点事件名（冻结清单）

- 开发链路：`dev.session.started`、`dev.spec.updated`、`dev.spec.confirmed`、`dev.plan.generated`、`dev.plan.commented`、`dev.plan.confirmed`、`dev.plan.rejected`、`dev.code.generated`、`dev.code.edited`、`dev.code.review.approved`、`dev.code.review.rejected`、`dev.test.started`、`dev.test.finished`、`dev.sandbox.failed`、`dev.test.confirmed`、`dev.deploy.unlocked`、`dev.step.failed`、`dev.confirmation.reassigned`、`dev.guard.violation`、`dev.preview.adjusted`
- 部署 / 能力：`app.deploy.started`、`app.deploy.succeeded`、`app.deploy.failed`、`app.deploy.published`、`app.rollback`、`app.deploy.rollback`、`app.migration.blocked`、`capability.registered`
- 门户 / 动作：`portal.route`、`portal.feedback`、`action.prepare`、`action.execute`
- 业务：`trip.created`、`trip.approved`、`trip.rejected`、`trip.withdrawn`
- 协作：`notify.sent`、`notify.read`、`notify.clicked`、`notify.preference.updated`、`todo.created`、`todo.completed`、`todo.reassigned`、`file.uploaded`、`file.downloaded`、`file.renamed`、`file.archived`、`file.version.created`
- `creator.generate`（保留）
- **审计 `params` 约定**：`dev.sandbox.failed` 的 `params.reason` ∈ C5 §3 的 9 个失败枚举之一（并带 `stage`）；兼岗动作（`dev.code.review.approved`/`rejected`、`dev.test.confirmed`、`dev.plan.confirmed` 等）`params.actingRole` 记录执行时所任角色；`code_reviews.acting_role`/`dev_confirmations.acting_role` 与审计同值。

## 6. 验收（W2 迁移基线 + 单测）

1. `prisma migrate deploy` 空库到 head；重复执行幂等。
2. **29 张平台表 + 1 视图（`user_directory`）存在**（与 §1 编号 1–29 一一对应），枚举值与上表逐一匹配（生成 TS 常量导出）；`trip_requests`/`trip_request_events` 不在平台 public 表清单（在 `app_trip_request` schema）。
3. 部分唯一索引：同应用并发两条 `pending` 部署插第二条失败；同 ref 同 type 同用户两条 open 待办第二条失败；同 code_version 两条有效 approved 第二条失败；**`approved → rejected → approved` 序列**：第二次 approved 前旧行已 superseded 或本就 rejected，最终仅 1 条有效 approved（`superseded_at IS NULL`），序列成功。
4. 所有含 `tenant_id` 表 RLS 开启（查询 `pg_class.relrowsecurity` + `relforcerowsecurity` 断言），`USING` 与 `WITH CHECK` 均含租户断言。
5. `xingyu_app` 无 `audit_events` UPDATE/DELETE 权限；`user_directory` 只返回本租户；`xingyu_app_trip_request` 仅能访问 `app_trip_request` + 白名单平台表（C4 §6）。
6. `dev_confirmations` 唯一 `(session_id, gate, artifact_id)`：同产物同 gate 第二次确认冲突；改派更新同行为合法；`content_hash` 仍记录并参与护栏重算比对。
7. `action_confirmations`：过期/已使用/参数 hash 不符/非本人 均不可用；成功调用后同事务 `used`；`idempotency_keys` 同 `(tenant_id, key)` 二次插入冲突、同 key 不同 request_hash 拒绝。
8. `test_reports.content_hash` = 原始 report.json 字节 sha256（单测固定样例）；`test_runs.report_id` 与 report 行同事务写入；`dev.sandbox.failed` 审计 `params.reason` ∈ 9 枚举。
9. `code_reviews.acting_role`、`dev_confirmations.acting_role` 写入并同步审计 `params.actingRole`；均不在唯一键中。
10. `action_confirmations.params` / `summary`（C8-2026-12-21-01）：prepare 写入 `params`（与 `params_hash` 自洽）与 `summary`；execute 从 `params` 读取调 tool，客户端 body 仅 `confirmationId` + 可选 `comment`（C7 §3）。

## 7. 变更记录

| 编号 | 日期 | 条款 | 原因 | 影响方 |
|---|---|---|---|---|
| C8-2026-12-21-01 | 2026-12-21 | §2.8 `action_confirmations` 增列 `params jsonb not null default '{}'`、`summary text not null default ''` | W3 门户动作确认实装（PR #166）：`execute` 只能从服务端存值读取 `params` 调 tool（F5「不接受客户端改参」），并需服务端生成摘要展示；原表仅有 `params_hash` 无原始 `params` | 平台迁移 `20261221000200_action_confirmation_params`（加法：`ADD COLUMN IF NOT EXISTS ... NOT NULL DEFAULT`，对存量行安全）；Prisma `schema.prisma` `ActionConfirmation`；`apps/api` portal actions 服务；不影响应用迁移白名单（C4 只管 `app_<key>` schema）与 RLS（沿用 `action_confirmations` 租户策略） |
