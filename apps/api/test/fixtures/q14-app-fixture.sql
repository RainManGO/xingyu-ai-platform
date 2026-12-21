-- Q14 / C4 §0 跨应用隔离测试夹具（超级用户 / ADMIN_DATABASE_URL 执行；幂等）：
-- 建应用 schema app_trip_request + 每应用角色 xingyu_app_trip_request + 表 + RLS + 最小 GRANT，
-- 以及另一个应用 schema app_other（用于验证跨应用 schema 默认拒绝）。
-- 仅测试用；生产每应用 schema/角色由 deploy-runner 在部署时创建。

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'xingyu_app_trip_request') THEN
    CREATE ROLE xingyu_app_trip_request LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS app_trip_request AUTHORIZATION xingyu_migrator;
ALTER SCHEMA app_trip_request OWNER TO xingyu_migrator;
REVOKE ALL ON SCHEMA app_trip_request FROM PUBLIC;
GRANT USAGE ON SCHEMA app_trip_request TO xingyu_app_trip_request;

CREATE SCHEMA IF NOT EXISTS app_other AUTHORIZATION xingyu_migrator;
ALTER SCHEMA app_other OWNER TO xingyu_migrator;
REVOKE ALL ON SCHEMA app_other FROM PUBLIC;

SET ROLE xingyu_migrator;

CREATE TABLE IF NOT EXISTS app_trip_request.trip_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  title text NOT NULL,
  applicant_user_id uuid NOT NULL,
  approver_user_id uuid NOT NULL,
  department_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_trip_request.trip_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_trip_request.trip_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS trip_requests_tenant ON app_trip_request.trip_requests;
CREATE POLICY trip_requests_tenant ON app_trip_request.trip_requests
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS app_other.secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  payload text NOT NULL
);
ALTER TABLE app_other.secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_other.secrets FORCE ROW LEVEL SECURITY;

RESET ROLE;

GRANT SELECT, INSERT, UPDATE, DELETE ON app_trip_request.trip_requests TO xingyu_app_trip_request;
GRANT INSERT, SELECT ON public.audit_events TO xingyu_app_trip_request;
GRANT SELECT, INSERT, UPDATE ON public.notifications, public.notification_preferences, public.todo_tasks TO xingyu_app_trip_request;
GRANT SELECT ON public.user_directory TO xingyu_app_trip_request;
