-- C4 · 平台数据库初始化（角色 / 扩展 / 平台表权限基线）
-- 由 postgres 容器首次启动时以超级用户执行（docker-entrypoint-initdb.d）。
-- 幂等：可重复执行（DO 块包裹角色创建）。

-- ---------------------------------------------------------------------------
-- 扩展
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- 门户词法召回（C4 §0 / P1 用 pg_trgm）
-- 注：gen_random_uuid() 在 PostgreSQL 13+ 为内置，无需 pgcrypto。

-- ---------------------------------------------------------------------------
-- 角色（C4 §0 / §5）
-- ---------------------------------------------------------------------------

-- 迁移 owner：跑平台与应用迁移，拥有 public 平台表与应用 schema 内表。
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'xingyu_migrator') THEN
    CREATE ROLE xingyu_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- 平台运行时角色：api/worker 使用；NOBYPASSRLS，仅访问 public 平台表。
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'xingyu_app') THEN
    CREATE ROLE xingyu_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;


-- ---------------------------------------------------------------------------
-- 数据库 / public schema 权限：xingyu_migrator 需要建平台表与每应用 schema
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE format('GRANT CREATE, CONNECT ON DATABASE %I TO xingyu_migrator', current_database());
END
$$;

-- public schema 由 migrator 拥有（Prisma migrate / 手写迁移建表）；PG15+ 默认 PUBLIC 无 CREATE。
ALTER SCHEMA public OWNER TO xingyu_migrator;
GRANT USAGE ON SCHEMA public TO xingyu_app;

-- 平台表 owner = xingyu_migrator（Prisma migrate 用 MIGRATE_DATABASE_URL 连接）。
-- 应用运行角色由 deploy-runner 在部署时幂等创建（C4 §0）：
--   CREATE ROLE xingyu_app_<key> LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
--   schema = app_<key>（appKey 的 '-' 换 '_'），owner = xingyu_migrator；
--   REVOKE ALL ON SCHEMA app_<key> FROM PUBLIC;
--   GRANT USAGE ON SCHEMA app_<key> TO xingyu_app_<key>;
--   应用表 owner = xingyu_migrator，GRANT SELECT,INSERT,UPDATE,DELETE ON <tables> TO xingyu_app_<key>。
-- 每应用 schema/role 模板见下方 §每应用模板（注释即模板，部署时由 runner 参数化执行）。

-- ---------------------------------------------------------------------------
-- 平台表权限（C4 §5 GRANT 清单）
-- ---------------------------------------------------------------------------
-- 注意：平台表由 Prisma migrate 创建；此处只声明 GRANT 约定。
-- 若表已存在（docker init 在 migrate 之前，则用 ALTER DEFAULT PRIVILEGES + 迁移后补 GRANT）：
--   ALTER DEFAULT PRIVILEGES FOR ROLE xingyu_migrator IN SCHEMA public
--     GRANT SELECT, INSERT ON TABLES TO xingyu_app;
--   ALTER DEFAULT PRIVILEGES FOR ROLE xingyu_migrator IN SCHEMA public
--     GRANT USAGE ON SEQUENCES TO xingyu_app;
-- 精确 GRANT 清单（迁移后由 deploy-runner / migrate 步骤执行）：
--   GRANT SELECT, INSERT ON public.audit_events TO xingyu_app;  -- 无 UPDATE/DELETE
--   GRANT SELECT, INSERT, UPDATE ON public.notifications,
--     public.notification_preferences, public.todo_tasks TO xingyu_app;
--   GRANT SELECT ON public.user_directory TO xingyu_app;        -- 视图，C4 §5
--   -- xingyu_app 对 public.app_schema_migrations 无权限（仅 migrator 读写）
--   -- xingyu_app 对其他应用 schema 无任何权限（默认拒绝）

-- ---------------------------------------------------------------------------
-- RLS GUC 约定（C4 §3 / C2 §4）
-- ---------------------------------------------------------------------------
-- 所有业务访问必须在事务内由 @xingyu/app-sdk 设置（事务本地，绝不 session 级）：
--   SELECT set_config('app.tenant_id', $1, true);
--   SELECT set_config('app.user_id', $2, true);
--   SELECT set_config('app.permissions', $3, true);  -- 逗号分隔升序去重；空串 = 无权限
--   -- 业务请求（withUserContext）恒不设 app.is_system；
--   -- 仅 withSystemContext（内部 job/测试）设 set_config('app.is_system', 'true', true)。
-- 无上下文时 current_setting('app.tenant_id', true) 为 NULL/空 → 策略拒绝（0 行 / WITH CHECK 失败）。
-- 含 tenant_id 的业务表必须 ENABLE + FORCE ROW LEVEL SECURITY，且 USING 与 WITH CHECK 都写租户断言：
--   USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
--   WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
-- 具体策略随应用迁移生成（C4 §4 模板），平台表策略随平台手写迁移落。

-- ---------------------------------------------------------------------------
-- 每应用模板（appKey 参数化；deploy-runner 执行，非本文件直接跑）
-- ---------------------------------------------------------------------------
-- CREATE SCHEMA app_<key> AUTHORIZATION xingyu_migrator;
-- REVOKE ALL ON SCHEMA app_<key> FROM PUBLIC;
-- CREATE ROLE xingyu_app_<key> LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
-- GRANT USAGE ON SCHEMA app_<key> TO xingyu_app_<key>;
-- -- 应用表（owner=xingyu_migrator，启用 RLS，按 C4 §4 建策略）建好后：
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app_<key> TO xingyu_app_<key>;
-- GRANT USAGE ON ALL SEQUENCES IN SCHEMA app_<key> TO xingyu_app_<key>;
-- -- 白名单平台表最小权限：
-- GRANT INSERT, SELECT ON public.audit_events TO xingyu_app_<key>;
-- GRANT SELECT, INSERT, UPDATE ON public.notifications,
--   public.notification_preferences, public.todo_tasks TO xingyu_app_<key>;
-- GRANT SELECT ON public.user_directory TO xingyu_app_<key>;
-- -- 迁记录表 app_schema_migrations 对应用角色无权限；其他 schema 默认拒绝。
