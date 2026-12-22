-- W4 手写平台迁移：模型配置表 model_configs（C8 §2.9）+ module_specs.missing_items（C8 §2.2）
-- 幂等：重复执行不报错（IF NOT EXISTS / DROP POLICY IF EXISTS）。

-- ---------------------------------------------------------------------------
-- 1. model_configs（租户级 LLM 配置；仅平台角色 xingyu_app 可读写）
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.model_configs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  base_url text NOT NULL,
  model text NOT NULL,
  api_key_ciphertext text,
  api_key_last4 text,
  timeout_ms integer NOT NULL DEFAULT 30000,
  is_default boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT model_configs_pkey PRIMARY KEY (id),
  CONSTRAINT model_configs_tenant_id_name_key UNIQUE (tenant_id, name),
  CONSTRAINT model_configs_timeout_ms_check CHECK (timeout_ms BETWEEN 1000 AND 60000),
  CONSTRAINT model_configs_base_url_check CHECK (base_url ~ '^https?://')
);

CREATE UNIQUE INDEX IF NOT EXISTS model_configs_one_default
  ON public.model_configs (tenant_id)
  WHERE is_default = true;

CREATE INDEX IF NOT EXISTS model_configs_tenant_created_idx
  ON public.model_configs (tenant_id, created_at DESC, id DESC);

ALTER TABLE public.model_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_configs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS model_configs_tenant ON public.model_configs;
CREATE POLICY model_configs_tenant ON public.model_configs FOR ALL
  USING (current_setting('app.is_system', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_system', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 仅平台运行时角色可读写；不加入每应用角色 xingyu_app_<key> 白名单。
GRANT SELECT, INSERT, UPDATE, DELETE ON public.model_configs TO xingyu_app;

-- ---------------------------------------------------------------------------
-- 2. module_specs.missing_items（C8 §2.2）
-- ---------------------------------------------------------------------------
ALTER TABLE public.module_specs
  ADD COLUMN IF NOT EXISTS missing_items jsonb NOT NULL DEFAULT '[]'::jsonb;
