-- 应用初始化迁移模板（C4 §1 / §4）：执行时 search_path = app_<key>, public。
-- generator-core 按 ModuleSpec 渲染业务表 DDL + RLS 策略 + GRANT；本占位表演示 RLS 基线。
-- 占位符：{{APP_KEY}}（应用 key）、{{APP_ROLE}}（每应用运行角色 xingyu_app_<key>）。

CREATE TABLE IF NOT EXISTS app_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  title text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS app_records_tenant_idx ON app_records (tenant_id);

ALTER TABLE app_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_records FORCE ROW LEVEL SECURITY;

CREATE POLICY app_records_tenant ON app_records
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON app_records TO {{APP_ROLE}};
