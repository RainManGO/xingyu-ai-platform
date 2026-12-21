-- W2 手写平台迁移：部分唯一索引（Prisma schema 无法表达）+ 平台表 RLS + user_directory 视图 + GRANT（C4 §5 / C8 §2/§4/§6）
-- 约定：表 owner = xingyu_migrator；xingyu_app 为平台运行时角色（NOBYPASSRLS，非 owner）。

-- ---------------------------------------------------------------------------
-- 1. 部分唯一索引
-- ---------------------------------------------------------------------------
-- 同一 CodeVersion 至多一条有效 approved review
CREATE UNIQUE INDEX IF NOT EXISTS code_reviews_one_effective_approved
  ON public.code_reviews (code_version_id)
  WHERE decision = 'approved' AND superseded_at IS NULL;

-- 同一应用至多一条在途部署（pending/building/migrating/starting）
CREATE UNIQUE INDEX IF NOT EXISTS app_deployments_one_active
  ON public.app_deployments (application_id)
  WHERE status IN ('pending', 'building', 'migrating', 'starting');

-- 同一 (tenant,type,ref_type,ref_id,user) 至多一条 open 待办
CREATE UNIQUE INDEX IF NOT EXISTS todo_tasks_one_open
  ON public.todo_tasks (tenant_id, type, ref_type, ref_id, user_id)
  WHERE status = 'open';

-- ---------------------------------------------------------------------------
-- 2. RLS：所有含 tenant_id 的平台表（ENABLE + FORCE；USING 与 WITH CHECK 均写租户断言）
--    系统上下文（app.is_system='true'，仅平台内部 job/认证查询）可跨租户；
--    业务请求不设 is_system，空/缺 tenant_id 一律拒绝。
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'sessions', 'users', 'departments', 'roles',
    'capabilities', 'capability_versions', 'capability_aliases',
    'action_confirmations',
    'dev_sessions', 'dev_messages', 'module_specs', 'design_plans',
    'code_versions', 'code_reviews', 'test_runs', 'test_reports', 'dev_confirmations',
    'applications', 'app_deployments',
    'notifications', 'todo_tasks', 'file_objects', 'idempotency_keys'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_tenant', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL '
      || 'USING (current_setting(''app.is_system'', true) = ''true'' '
      || '  OR tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid) '
      || 'WITH CHECK (current_setting(''app.is_system'', true) = ''true'' '
      || '  OR tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t || '_tenant', t
    );
  END LOOP;
END
$$;

-- audit_events：仅 SELECT / INSERT 策略（无 UPDATE / DELETE 策略），不可篡改
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_events_select ON public.audit_events;
CREATE POLICY audit_events_select ON public.audit_events FOR SELECT
  USING (current_setting('app.is_system', true) = 'true'
         OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
DROP POLICY IF EXISTS audit_events_insert ON public.audit_events;
CREATE POLICY audit_events_insert ON public.audit_events FOR INSERT
  WITH CHECK (current_setting('app.is_system', true) = 'true'
         OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 3. user_directory 视图（C4 §5 冻结定义：security_barrier + 租户过滤）
-- ---------------------------------------------------------------------------
CREATE VIEW public.v_users_with_department WITH (security_barrier = true) AS
  SELECT u.id, u.tenant_id, u.display_name, u.department_id, d.name AS department_name
  FROM public.users u
  LEFT JOIN public.departments d
    ON d.id = u.department_id AND d.tenant_id = u.tenant_id;

ALTER VIEW public.v_users_with_department OWNER TO xingyu_migrator;
REVOKE ALL ON public.v_users_with_department FROM PUBLIC;

CREATE VIEW public.user_directory WITH (security_barrier = true) AS
  SELECT id, tenant_id, display_name, department_id, department_name
  FROM public.v_users_with_department
  WHERE tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid;

ALTER VIEW public.user_directory OWNER TO xingyu_migrator;
REVOKE ALL ON public.user_directory FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 4. GRANT：平台运行时角色 xingyu_app（C4 §5；audit_events 仅 SELECT/INSERT；
--    app_schema_migrations 仅 migrator 读写；每应用角色 xingyu_app_<key> 由 deploy-runner 按应用授权）
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.sessions,
  public.users,
  public.departments,
  public.permissions,
  public.roles,
  public.role_permissions,
  public.user_roles,
  public.capabilities,
  public.capability_versions,
  public.capability_aliases,
  public.action_confirmations,
  public.dev_sessions,
  public.dev_messages,
  public.module_specs,
  public.design_plans,
  public.code_versions,
  public.code_version_files,
  public.code_reviews,
  public.test_runs,
  public.test_reports,
  public.dev_confirmations,
  public.applications,
  public.app_deployments,
  public.notifications,
  public.notification_preferences,
  public.todo_tasks,
  public.file_objects,
  public.idempotency_keys
TO xingyu_app;

GRANT SELECT, INSERT ON public.audit_events TO xingyu_app;
GRANT SELECT ON public.user_directory TO xingyu_app;
