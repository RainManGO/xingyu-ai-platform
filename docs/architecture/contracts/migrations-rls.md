# C4 · 应用迁移约定 + 每应用隔离（schema/角色）+ RLS GUC 契约 + GRANT 清单（W1-05）

- owner：曹操 + 后羿（review：盾山；W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**（2026-12-20 会前评审：盾山 2 P0 + 6 P1 + PM 要求的 DB 跨应用隔离方案已并入）
- 落点：`docs/architecture/contracts/migrations-rls.md`；模板：`templates/app-base/migrations/0001_init.sql.tpl`；角色/扩展：`docker/init-db.sql`

## 0. DB 隔离模型（**2026-12-20 PM 决定采纳**；排进 W2 最前端，与 deploy-runner 骨架一起，不晚于 F16 实现；PM 已同步老板）

**问题**：共享 PG + 单一 `xingyu_app` 角色时，RLS 只按租户过滤不按 appKey；应用容器持有 `DATABASE_URL`，应用 A 可直连读改应用 B 的表（且 `set_config` 可被应用自行调用伪造 GUC）。

**方案（首选，PM 指定方向）：每应用 schema + 每应用运行角色**

| 项 | 约定 |
|---|---|
| schema | 每应用一个 schema：`app_<key>`（`appKey` 的 `-` 换 `_`，如 `app_trip_request`）；schema owner = `xingyu_migrator`；`REVOKE ALL ON SCHEMA ... FROM PUBLIC` |
| 表位置 | 应用自有表（`trip_requests`、`trip_request_events` 等）全部建在 `app_<key>` 内；平台表只在 `public`；应用不建 `public` 对象 |
| 运行角色 | 每应用一个 LOGIN 角色 `xingyu_app_<key>`：`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`；由 `deploy-runner` 在部署时幂等创建/更新密码（密码随机生成一次并写入 `applications.db_password`，C8 §2.5；后续部署沿用；轮换 = `ALTER ROLE` + 更新该列 + 重建该应用容器；仅注入该应用容器 `DATABASE_URL`，不得写日志 / 进入 manifest / API 响应） |
| 角色权限 | 仅：`USAGE ON SCHEMA app_<key>`；自有表 `SELECT, INSERT, UPDATE, DELETE`；自有序列 `USAGE`；平台白名单表最小权限（见 §5）。**对其他 schema（含其他应用 schema）无任何权限** |
| Prisma/连接 | 应用连接串 `postgresql://xingyu_app_<key>:<pwd>@postgres:5432/xingyu?schema=app_<key>`（`?schema=` 使 Prisma/连接 `search_path=app_<key>`；app-sdk 的 `withUserContext` 不改变 search_path） |
| 迁移 | `deploy-runner` 以 `xingyu_migrator` 连接，逐文件事务内 `SET LOCAL search_path TO app_<key>, public`（仅此两个），记录写 `public.app_schema_migrations` |
| 平台角色 | 平台 `api`/`worker` 继续用 `xingyu_app`（平台运行时角色，仅访问 `public` 平台表；不访问应用 schema）；`xingyu_migrator` 仅 `migrate`/`deploy-runner` 使用 |

**残余风险（如实记录，W1-10 记遗留）**：① RLS GUC 可被应用代码 `set_config` 伪造——租户级硬隔离在 P1 依赖单租户自托管部署，P2 可做每租户库/角色；② 应用间网络互访——每应用派生 HMAC 密钥已堵伪造头（C2），per-app 网络隔离为 W2 可选加固；③ 沙箱不注入真实密钥并加 env 断言（W2 验证）；④ `applications.db_password` 明文存于平台 DB（P1 自托管接受；应用角色对 `public.applications` 无权限；P2 可改密钥管理 / KMS）。

**工作量评估（估算，未验证；PM 2026-12-20 已定采纳，排 W2 最前端）**

| 项 | 负责 | 人日 |
|---|---|---|
| deploy-runner 角色/schema 幂等创建 + 密码注入 + 迁移 `search_path` + 失败清理 | 后羿 | 0.5–0.75 |
| 模板 / generator-core 迁移输出 schema 限定 + `DATABASE_URL ?schema=` + `user_directory` 视图兼容 | 后羿 | 0.25–0.5 |
| app-sdk（`withUserContext`/`withSystemContext` 不变 + lint 拦 `withSystemContext` 业务使用 + 空权限向量） | 后羿 | 0.25 |
| 验收：跨应用权限测试（A 角色查 B schema → permission denied）、迁移回滚/幂等、CT 脚本 | 盾山 + 后羿 | 0.5 |
| **合计** | | **BE ≈ 1.0–1.5 人日 + QA 0.5 人日** |

> 预算影响：BE 由 28.25 → **≈ 29.25–29.75 / 30 人日**（余量 0.25–0.75 人日，几乎归零）。**已采纳（PM 2026-12-20，已同步老板）**：排进 W2 最前端（与 deploy-runner 骨架一起，不晚于 F16 实现）；BE 预算 29.25–29.75/30 已更新到 W1 人力表；任何延期立即触发再砍清单 A（F33+F39 顺延，省 BE 1.5–2）。

## 1. 迁移文件约定

- 位置：产物内 `migrations/NNNN_<slug>.sql`（`0001_init.sql` 起；`NNNN` 4 位数字，从 `0001` 递增；`slug` = `[a-z0-9_]+`）。
- 执行顺序：按文件名**字典序**（= 数字序）；`xingyu.app.json` 的 `migrations[]` 列表必须与之一致且不重复。
- **单文件一个事务**：`deploy-runner` 以 `xingyu_migrator` 连接，`BEGIN; SET LOCAL search_path TO app_<key>, public; <file>; INSERT INTO public.app_schema_migrations(...); COMMIT;`；任一文件失败 → 整文件回滚，部署 `failed`（`migrate_failed`），旧版继续服务。
- 记录表 `app_schema_migrations`（平台 `public`）：

| 列 | 类型 | 说明 |
|---|---|---|
| `app_key` | text | 应用 key |
| `filename` | text | 如 `0001_init.sql` |
| `checksum` | text | `sha256_hex(file bytes)` |
| `applied_at` | timestamptz | — |
| `deployment_id` | uuid | 首次应用该文件的部署 |

  主键 `(app_key, filename)`。
- **checksum 校验**：已应用文件再次出现且 checksum 不一致 → 部署失败（`migrate_failed`，reason=`checksum_mismatch`），同时审计 `app.migration.blocked`。
- **迁移前备份**：`deploy-runner` 在首个迁移前执行 `pg_dump` → `/data/backups/pre-deploy-<deploymentId>.dump`（保留最近 3 份，env 可调）。无待应用迁移时跳过备份（可 env 强制）。

## 2. DDL 白名单 / 黑名单（artifact-validator 静态检查 + 运行时只读校验）

**白名单（穷举；未列即拒）**

- `CREATE TABLE [IF NOT EXISTS] ...`（限 `app_<key>` schema 内）
- `CREATE INDEX [IF NOT EXISTS] ...`（**禁止** `CONCURRENTLY`）
- `ALTER TABLE ... ADD COLUMN ...`（nullable 或 `DEFAULT` 为 **NULL 或字面量常量**；**禁止** `NOT NULL` 无默认、**禁止** `now()`/`gen_random_uuid()` 等函数表达式默认值）
- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` / `FORCE ROW LEVEL SECURITY`
- `CREATE POLICY ...`
- `GRANT ...`（仅限授予本应用角色 `xingyu_app_<key>`，且仅本 schema 对象）
- `COMMENT ON ...`（可选）

**黑名单（P1 零 DML；未列即拒；validator 拒 → `artifact_out_of_scope`；运行时不符 → `app.migration.blocked`）**

- **任何 DML**：`INSERT` / `UPDATE` / `DELETE` / `MERGE` / `TRUNCATE`（P1 迁移内零 DML；权限/种子由平台注册步骤/种子完成）
- `DROP TABLE/COLUMN/INDEX/POLICY/CONSTRAINT`、`ALTER COLUMN ... TYPE`、`SET NOT NULL`、`RENAME`（表/列/约束）
- 外键约束（`REFERENCES` / `FOREIGN KEY`）与 `DROP CONSTRAINT`
- `CREATE/ALTER/DROP FUNCTION`、`CREATE/ALTER/DROP TRIGGER`、`ENABLE/DISABLE TRIGGER`、`CREATE VIEW`/`MATERIALIZED VIEW`、`CREATE SEQUENCE` 之外的对象
- `CREATE EXTENSION` / `DROP EXTENSION`
- 非事务语句：`CONCURRENTLY`、`VACUUM`、`CREATE DATABASE` 等
- 角色/权限越界：`ALTER ROLE`、`CREATE ROLE`、`GRANT ... TO PUBLIC`、操作 `public` schema 下平台对象
- `SET search_path` / `SET ROLE` / `DO $$ ... $$` 动态 SQL / 多语句含事务控制（`BEGIN`/`COMMIT` 由 runner 包）

## 3. RLS GUC 契约（与 SDK 契约一致）

所有业务访问在事务内设置（`@xingyu/app-sdk` 的 `withUserContext` / `withSystemContext`）：

| GUC | 值 | 说明 |
|---|---|---|
| `app.tenant_id` | uuid 文本 | 当前租户 |
| `app.user_id` | uuid 文本 | 当前用户 |
| `app.permissions` | 逗号分隔权限码 | 升序、去重（空串 = 无权限；**空串→`[]`** 为空数组，测试向量） |
| `app.is_system` | `true` / 未设 | **语义（SDK 契约冻结）**：每事务必设 `tenant_id`、`user_id`、`permissions`；**业务请求（withUserContext）恒不得设 `is_system`**；`withSystemContext` 仅标注为内部 job/测试入口（JSDoc `@internal` + ESLint 规则拦业务 handler 调用），并设 `is_system='true'`；事务结束自动复位（`set_config(..., true)` 事务本地，不残留 session 值） |

- 设置方式：`SELECT set_config('app.tenant_id', $1, true)`（事务本地，`true`）；**禁止** session 级设置。
- 无上下文（`current_setting('app.tenant_id', true)` 为 NULL/空）→ 策略拒绝（0 行 / WITH CHECK 失败）。
- 应用所有含 `tenant_id` 的表必须：`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` + 租户策略：**`USING` 与 `WITH CHECK` 两处都写租户断言**，业务可见性按命令（SELECT/INSERT/UPDATE/DELETE）拆分策略（C8 §4 同步）。
- `xingyu_app_<key>` 必须 `NOBYPASSRLS` 且非表 owner；表 owner 为 `xingyu_migrator`。

## 4. 出差申请单 RLS 模板（生成器输出契约样例；可执行，W2 首个迁移样例回填）

```sql
-- 0001_init.sql（节选：建表 + RLS + GRANT；执行时 search_path = app_trip_request, public）
CREATE TABLE trip_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  title text NOT NULL,
  destination text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  estimated_cost numeric(12,2) NOT NULL,
  reason text,
  applicant_user_id uuid NOT NULL,
  approver_user_id uuid NOT NULL,
  department_id uuid NOT NULL,
  approval_comment text,
  status text NOT NULL DEFAULT 'PENDING',
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_requests_tenant_status_idx ON trip_requests (tenant_id, status);
CREATE INDEX trip_requests_applicant_idx ON trip_requests (tenant_id, applicant_user_id);

ALTER TABLE trip_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_requests FORCE ROW LEVEL SECURITY;

-- 租户策略：USING 与 WITH CHECK 两处都写租户断言
CREATE POLICY trip_requests_tenant ON trip_requests
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 读：system / 本人（申请人或审批人）/ 本部门审批人（持 approve 权限）/ 全局读权限
CREATE POLICY trip_requests_select ON trip_requests FOR SELECT USING (
  tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND (
    current_setting('app.is_system', true) = 'true'
    OR applicant_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR approver_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR (department_id = (SELECT department_id FROM public.user_directory
                         WHERE id = NULLIF(current_setting('app.user_id', true), '')::uuid)
        AND ('trip.request.approve' = ANY(string_to_array(current_setting('app.permissions', true), ','))
             OR 'trip.request.reject' = ANY(string_to_array(current_setting('app.permissions', true), ','))))
    OR 'trip.request.read_all' = ANY(string_to_array(current_setting('app.permissions', true), ','))
  )
);

-- 插入：只能本人申请、本租户
CREATE POLICY trip_requests_insert ON trip_requests FOR INSERT WITH CHECK (
  tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  AND applicant_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  AND 'trip.request.create' = ANY(string_to_array(current_setting('app.permissions', true), ','))
);

-- 更新：USING 判「谁能改」（仅待审批的申请本人撤回 / 审批人处理）
--       L-02 方案 B（PM 2026-12-21 裁定）：本部门任一持 trip.request.approve / reject 的审批人可审批本部门 PENDING 单，
--       OR approver_user_id = 当前用户（被指派，可跨部门）；approver_user_id 作默认指派 / 展示；
--       trip.request.read_all 只读、不含审批。并发两人审批：条件更新 status='PENDING' + version，仅一人成功，另一人 0 行 → 409 conflict（PRD §5.4）。
--       WITH CHECK 只断言不变量：tenant_id、status 合法值、归属字段不被通过 RLS 绕过；
--       归属字段不可变由应用层同事务 SELECT 旧行比对（见下）——RLS WITH CHECK 不能引用新行自比较。
CREATE POLICY trip_requests_update ON trip_requests FOR UPDATE
  USING (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND status = 'PENDING' AND (
      (applicant_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
       AND 'trip.request.cancel' = ANY(string_to_array(current_setting('app.permissions', true), ',')))
      OR (department_id = (SELECT department_id FROM public.user_directory
                           WHERE id = NULLIF(current_setting('app.user_id', true), '')::uuid)
          AND ('trip.request.approve' = ANY(string_to_array(current_setting('app.permissions', true), ','))
               OR 'trip.request.reject' = ANY(string_to_array(current_setting('app.permissions', true), ','))))
      OR (approver_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND ('trip.request.approve' = ANY(string_to_array(current_setting('app.permissions', true), ','))
               OR 'trip.request.reject' = ANY(string_to_array(current_setting('app.permissions', true), ','))))
    )
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    AND status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN')
  );

-- 删除：P1 应用表不授予 DELETE 使用（仅 GRANT 但不使用；撤回为软状态迁移）
GRANT SELECT, INSERT, UPDATE, DELETE ON trip_requests, trip_request_events TO xingyu_app_trip_request;
```

**归属字段不可变（应用层约定，W2 模板实现，必须单测）**：更新 handler 在**同一事务**内先 `SELECT applicant_user_id, approver_user_id, department_id, created_by FROM trip_requests WHERE id = $1 FOR UPDATE`（RLS 下仅可见行可选到），比对请求不改变归属字段；若变更 → 抛 422 `validation_failed`（字段 `applicantUserId`），不执行 UPDATE；再以 `version` 乐观锁更新。验收用例：**「UPDATE 改 `applicant_user_id` 被拒」**（应用层拒绝；即使 SQL 直改，WITH CHECK 也限定租户与合法 status，但归属字段保护以应用层校验为准，如实写入文档）。

**Q4 补充（后羿提议，W2 评估、盾山会签）**：W2 可评估**列级 GRANT** 防改归属字段——`REVOKE UPDATE (applicant_user_id, approver_user_id, department_id, created_by) ON trip_requests FROM xingyu_app_trip_request;`（PostgreSQL 列级 UPDATE 权限，与表级 GRANT 并用），与 WITH CHECK 只断言不变量、应用层同事务校验**并行**；仍不引入触发器。若采用，写入迁移模板与 C4 §6 验收；若不采用，以应用层校验为准并记录。

## 5. GRANT 清单（`docker/init-db.sql` + `deploy-runner` 按应用授权）

**平台角色**：`xingyu_migrator`（owner，跑平台与应用迁移）/ `xingyu_app`（平台 `api`/`worker` 运行时，`NOBYPASSRLS`，仅 `public` 平台表）/ `xingyu_app_<key>`（每应用运行角色，见 §0）。

| 对象 | 每应用角色 `xingyu_app_<key>` 权限 | 备注 |
|---|---|---|
| schema `app_<key>` | `USAGE`（owner=`xingyu_migrator`；`REVOKE ALL FROM PUBLIC`） | 仅本应用 |
| 本应用 schema 内表 | `SELECT, INSERT, UPDATE, DELETE`（迁移 `GRANT` 或 deploy-runner 按 manifest 表清单授权） | 表 owner=`xingyu_migrator` |
| 本应用 schema 内序列 | `USAGE` | 如有 |
| `public.audit_events` | `INSERT, SELECT` + 序列 `USAGE` | 不可 UPDATE/DELETE |
| `public.notifications`、`notification_preferences`、`todo_tasks` | `SELECT, INSERT, UPDATE` | 通知/待办写入走 SDK |
| `public.user_directory` | `SELECT` | 视图定义冻结见下 |
| `public.app_schema_migrations` | 无（仅 migrator 读写） | — |
| 其他 `public` 平台表 / 其他应用 schema | **无任何权限（默认拒绝）** | — |

**`user_directory` 视图冻结定义（单一写法，W1-10 会前评审盾山 ⑥）**

```sql
CREATE VIEW public.user_directory WITH (security_barrier = true) AS
  SELECT id, tenant_id, display_name, department_id, department_name
  FROM public.v_users_with_department
  WHERE tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid;
ALTER VIEW public.user_directory OWNER TO xingyu_migrator;
GRANT SELECT ON public.user_directory TO xingyu_app;  -- 平台角色
-- 每应用角色同样 GRANT SELECT ON public.user_directory TO xingyu_app_<key>；
-- 不含 WHERE id 过滤：只暴露本租户用户目录字段（id/display_name/department_id/department_name），不暴露邮箱/密码等
```

**验收（W2 单测）**：① 跨租户查询 0 行；② 员工查不到他部门用户（按部门过滤的查询/调用方策略；视图只返回本租户目录，部门级过滤由应用查询条件 + 权限判断）；③ `xingyu_app_<key>` 查其他应用 schema 表 → `permission denied`；④ `xingyu_app_<key>` 对 `audit_events` UPDATE 被拒；⑤ `xingyu_app_<key>` 无法 `SET ROLE` / 无 `BYPASSRLS`。

## 6. 验收（W2 转单测）

1. 合法迁移文件（白名单全用上）在 `app_<key>` schema 执行成功并写 `app_schema_migrations`；重复执行跳过（幂等）。
2. 同 filename 篡改内容 → checksum 不一致拒绝，部署 `failed`。
3. 黑名单样例（`DROP TABLE`、`UPDATE`、`CONCURRENTLY`、`CREATE EXTENSION`、`ADD COLUMN ... DEFAULT now()`、`REFERENCES`、`ENABLE TRIGGER`、`CREATE FUNCTION`、`DROP CONSTRAINT`）被 validator 拒。
4. 跨租户 SELECT 0 行；跨租户 INSERT/UPDATE 被 WITH CHECK 拒；无 `app.tenant_id` 时 0 行。
5. 员工 A 只能看到自己的申请与待其审批的申请；同部门审批人能看到本部门待审批；`read_all` 可见全部本租户。
6. **跨应用隔离**：`xingyu_app_trip_request` 查 `app_other` 表被拒；`xingyu_app_trip_request` 仅能访问自己 schema + 白名单平台表。
7. **归属字段不可变**：更新请求改 `applicant_user_id` 被应用层拒（422）+ 单测；`version` 乐观锁冲突 → 409。
8. `withUserContext` 断言事务内 `app.is_system` 未设；`app.permissions=''` → 空数组。
9. `xingyu_app_<key>` 对 `audit_events` UPDATE 被拒；`user_directory` 跨租户 0 行。
