/**
 * W4 集成测试（真实 Postgres + xingyu_app + RLS）：模型配置管理（C8 §2.9）+ 共享 resolver + F17 对话最小链路。
 * 运行：REQUIRE_API_TESTS=1 + TEST_DATABASE_URL/MIGRATE_DATABASE_URL（缺前置直接抛错，不 skip）。
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LightMyRequestResponse } from 'fastify';
import { Client, Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApp, createFastifyAdapter } from '../src/bootstrap';
import { DEFAULT_DEMO_PASSWORD, SEED_TENANT_ID, USERS, seedDatabase } from '../prisma/seed';
import { canonicalJson, sha256Hex } from '../src/common/canonical-json';
import { hashPassword } from '../src/common/auth/password';
import { ModelConfigService } from '../src/model-configs/model-configs.service';
import { DevSessionsService } from '../src/dev-sessions/dev-sessions.service';

const TEST_URL = process.env.TEST_DATABASE_URL;
const MIGRATOR_URL = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
if (process.env.REQUIRE_API_TESTS === '1' && (!TEST_URL || !MIGRATOR_URL)) {
  throw new Error('REQUIRE_API_TESTS=1 需注入 TEST_DATABASE_URL 与 MIGRATE_DATABASE_URL');
}
const describePg = TEST_URL && MIGRATOR_URL ? describe : describe.skip;

const ADMIN_ID = USERS.find((u) => u.roleKey === 'platform_admin')!.id;
const RUN = randomUUID().slice(0, 8);
const OTHER_TENANT = randomUUID();
const SECRET_HEX = '11'.repeat(32);
const SECRET_HEX_ALT = '22'.repeat(32);
const TRIP_SPEC = JSON.parse(
  readFileSync(resolve(__dirname, '../../../docs/architecture/contracts/examples/module-spec-trip.json'), 'utf8'),
) as Record<string, unknown>;
const ALLOWED_MODEL_AUDIT_KEYS = new Set([
  'modelConfigId',
  'name',
  'baseUrl',
  'model',
  'timeoutMs',
  'isDefault',
  'enabled',
  'changedFields',
  'apiKeyLast4',
  'ok',
  'latencyMs',
]);

interface LoginInfo {
  cookie: string;
  csrf: string;
  body: Record<string, unknown>;
  userId: string;
}

function extractCookies(res: LightMyRequestResponse): { session?: string; csrf?: string } {
  const raw = res.headers['set-cookie'];
  const list = !raw ? [] : Array.isArray(raw) ? raw : [raw];
  const session = list.find((c) => c.startsWith('xingyu_session='));
  const csrf = list.find((c) => c.startsWith('xingyu_csrf='));
  return {
    session: session ? session.split(';')[0].split('=')[1] : undefined,
    csrf: csrf ? csrf.split(';')[0].split('=')[1] : undefined,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function f17Content(obj: unknown): Response {
  return jsonResponse({ choices: [{ message: { content: JSON.stringify(obj) } }] });
}

describePg('W4 模型配置管理 + resolver + F17 对话（真实 Postgres）', () => {
  let app: NestFastifyApplication;
  let fastify: { inject: (opts: Record<string, unknown>) => Promise<LightMyRequestResponse>; ready: () => Promise<unknown> };
  let adminPool: Pool;
  const createdSessions: string[] = [];
  const createdModelConfigs: string[] = [];
  const createdUsers: string[] = [];
  const createdRoles: string[] = [];
  const savedGlobalFetch = globalThis.fetch;
  let savedNodeEnv: string | undefined;

  const savedEnv: Record<string, string | undefined> = {
    MODEL_CONFIG_SECRET: process.env.MODEL_CONFIG_SECRET,
    LLM_ENABLED: process.env.LLM_ENABLED,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_TIMEOUT_MS: process.env.LLM_TIMEOUT_MS,
  };

  async function querySystem<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const client = await adminPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_system', 'true', true)");
      const { rows } = await client.query<T>(sql, params);
      await client.query('COMMIT');
      return rows;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async function login(username: string): Promise<LoginInfo> {
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password: DEFAULT_DEMO_PASSWORD },
    });
    expect(res.statusCode, `login ${username}`).toBe(200);
    const cookies = extractCookies(res);
    const body = res.json() as Record<string, unknown>;
    return {
      cookie: `xingyu_session=${cookies.session}; xingyu_csrf=${cookies.csrf}`,
      csrf: cookies.csrf ?? '',
      body,
      userId: body.userId as string,
    };
  }

  async function get(url: string, who?: LoginInfo): Promise<LightMyRequestResponse> {
    return fastify.inject({ method: 'GET', url, headers: who ? { cookie: who.cookie } : {} });
  }

  async function send(
    method: 'POST' | 'PATCH' | 'DELETE',
    url: string,
    who: LoginInfo,
    payload?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<LightMyRequestResponse> {
    return fastify.inject({
      method,
      url,
      headers: { cookie: who.cookie, 'x-csrf-token': who.csrf, ...extraHeaders },
      ...(payload !== undefined ? { payload } : {}),
    });
  }

  async function createUserWithRoles(slug: string, roleKeys: string[]): Promise<{ id: string; email: string }> {
    const id = randomUUID();
    const email = `w4-${slug}-${RUN}@example.local`;
    await querySystem(
      `INSERT INTO users (id, tenant_id, email, password_hash, display_name, department_id, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NULL, 'active', now(), now())`,
      [id, SEED_TENANT_ID, email, hashPassword(DEFAULT_DEMO_PASSWORD), `W4 ${slug}`],
    );
    createdUsers.push(id);
    for (const roleKey of roleKeys) {
      const roleRows = await querySystem<{ id: string }>(
        'SELECT id FROM roles WHERE tenant_id = $1 AND key = $2',
        [SEED_TENANT_ID, roleKey],
      );
      expect(roleRows[0], `role ${roleKey}`).toBeTruthy();
      await querySystem('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        id,
        roleRows[0].id,
      ]);
    }
    return { id, email };
  }

  async function createRoleWithPermissions(key: string, codes: string[]): Promise<{ id: string; key: string }> {
    const id = randomUUID();
    await querySystem(
      `INSERT INTO roles (id, key, name, tenant_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, now(), now())`,
      [id, key, `W4 Role ${key}`, SEED_TENANT_ID],
    );
    createdRoles.push(id);
    for (const code of codes) {
      const perms = await querySystem<{ id: string }>('SELECT id FROM permissions WHERE code = $1', [code]);
      expect(perms[0], `permission ${code}`).toBeTruthy();
      await querySystem('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        id,
        perms[0].id,
      ]);
    }
    return { id, key };
  }

  async function createModelConfig(
    admin: LoginInfo,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const res = await send('POST', '/api/v1/admin/model-configs', admin, body);
    expect(res.statusCode, `create model config ${JSON.stringify(body)} -> ${res.body}`).toBe(201);
    const created = res.json() as Record<string, unknown>;
    createdModelConfigs.push(created.id as string);
    return created;
  }

  async function createSession(who: LoginInfo, title = `w4 ${RUN}`): Promise<string> {
    const res = await send('POST', '/api/v1/dev/sessions', who, { title });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: string }).id;
    createdSessions.push(id);
    return id;
  }

  async function latestAudit(
    eventType: string,
    extraWhere = '',
    params: unknown[] = [],
  ): Promise<Array<{ params: Record<string, unknown>; result: string | null }>> {
    return querySystem<{ params: Record<string, unknown>; result: string | null }>(
      `SELECT params, result FROM audit_events
       WHERE tenant_id = $1 AND event_type = $2 ${extraWhere}
       ORDER BY created_at DESC LIMIT 5`,
      [SEED_TENANT_ID, eventType, ...params],
    );
  }

  beforeAll(async () => {
    adminPool = new Pool({ connectionString: MIGRATOR_URL });
    await seedDatabase(adminPool, { DEMO_SEED: 'true' });
    await querySystem("INSERT INTO tenants (id, name, created_at, updated_at) VALUES ($1, 'W4 Other Tenant', now(), now()) ON CONFLICT (id) DO NOTHING", [OTHER_TENANT]);
    // 清理本测试可能遗留的 model_configs（幂等重跑）
    await querySystem('DELETE FROM model_configs WHERE tenant_id IN ($1, $2)', [SEED_TENANT_ID, OTHER_TENANT]);

    process.env.DATABASE_URL = TEST_URL;
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
    process.env.LLM_ENABLED = '0';
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;
    delete process.env.LLM_TIMEOUT_MS;
    savedNodeEnv = process.env.NODE_ENV;

    app = await NestFactory.create<NestFastifyApplication>(AppModule, createFastifyAdapter(), { logger: false });
    configureApp(app);
    await app.init();
    fastify = app.getHttpAdapter().getInstance() as unknown as typeof fastify;
    await fastify.ready();
  });

  afterEach(() => {
    globalThis.fetch = savedGlobalFetch;
    const svc = app.get(DevSessionsService);
    svc.fetchImpl = (input, init) => globalThis.fetch(input, init);
    const mc = app.get(ModelConfigService);
    mc.fetchImpl = (input, init) => globalThis.fetch(input, init);
    if (savedEnv.MODEL_CONFIG_SECRET === undefined) delete process.env.MODEL_CONFIG_SECRET;
    else process.env.MODEL_CONFIG_SECRET = savedEnv.MODEL_CONFIG_SECRET;
  });

  afterAll(async () => {
    await app?.close();
    if (adminPool) {
      for (const id of createdSessions) {
        await querySystem('DELETE FROM dev_confirmations WHERE session_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM module_specs WHERE session_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM dev_messages WHERE session_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM dev_sessions WHERE id = $1', [id]).catch(() => undefined);
      }
      await querySystem('DELETE FROM idempotency_keys WHERE key LIKE $1', [`w4-${RUN}%`]).catch(() => undefined);
      await querySystem('DELETE FROM model_configs WHERE tenant_id IN ($1, $2)', [SEED_TENANT_ID, OTHER_TENANT]).catch(() => undefined);
      for (const id of createdUsers) {
        await querySystem('DELETE FROM user_roles WHERE user_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM users WHERE id = $1', [id]).catch(() => undefined);
      }
      for (const id of createdRoles) {
        await querySystem('DELETE FROM role_permissions WHERE role_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM roles WHERE id = $1', [id]).catch(() => undefined);
      }
      await querySystem('DELETE FROM dev_sessions WHERE tenant_id = $1', [OTHER_TENANT]).catch(() => undefined);
      await querySystem('DELETE FROM tenants WHERE id = $1', [OTHER_TENANT]).catch(() => undefined);
      await adminPool.end();
    }
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  // ---------------------------------------------------------------------------

  it('权限/迁移/RLS/GRANT：25 码含 platform.model.manage 仅 platform_admin；表约束/缺失列/RLS/GRANT 正确', async () => {
    const perms = await querySystem<{ code: string }>('SELECT code FROM permissions');
    expect(perms).toHaveLength(25);
    expect(perms.some((p) => p.code === 'platform.model.manage')).toBe(true);
    const admin = await login('admin@example.local');
    expect((admin.body.permissions as string[])).toContain('platform.model.manage');
    const holders = await querySystem<{ key: string }>(
      `SELECT r.key FROM role_permissions rp
       JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
       WHERE p.code = 'platform.model.manage' ORDER BY r.key`,
    );
    expect(holders.map((h) => h.key)).toEqual(['platform_admin']);

    const cols = await querySystem<{ column_name: string; is_nullable: string; column_default: string | null }>(
      `SELECT column_name, is_nullable, column_default FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'model_configs' ORDER BY ordinal_position`,
    );
    const names = cols.map((c) => c.column_name);
    for (const expected of [
      'id', 'tenant_id', 'name', 'base_url', 'model', 'api_key_ciphertext', 'api_key_last4',
      'timeout_ms', 'is_default', 'enabled', 'created_by', 'updated_by', 'created_at', 'updated_at',
    ]) {
      expect(names).toContain(expected);
    }
    const missingCol = await querySystem<{ column_name: string; data_type: string; column_default: string }>(
      `SELECT column_name, data_type, column_default FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'module_specs' AND column_name = 'missing_items'`,
    );
    expect(missingCol[0]).toMatchObject({ column_name: 'missing_items', data_type: 'jsonb' });
    expect(missingCol[0].column_default).toContain('[]');

    const idx = await querySystem<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'model_configs'`,
    );
    const oneDefault = idx.find((i) => i.indexname === 'model_configs_one_default');
    expect(oneDefault?.indexdef).toMatch(/UNIQUE/i);
    expect(oneDefault?.indexdef).toMatch(/WHERE \(is_default = true\)|WHERE is_default = true/i);
    const listIdx = idx.find((i) => i.indexname === 'model_configs_tenant_created_idx');
    expect(listIdx?.indexdef).toMatch(/tenant_id, created_at DESC, id DESC/i);

    const constraints = await querySystem<{ conname: string; pg_get_constraintdef: string }>(
      `SELECT conname, pg_get_constraintdef(oid) AS pg_get_constraintdef FROM pg_constraint
       WHERE conrelid = 'public.model_configs'::regclass`,
    );
    const defs = constraints.map((c) => `${c.conname}:${c.pg_get_constraintdef}`).join('\n');
    expect(defs).toMatch(/UNIQUE \(tenant_id, name\)/);
    expect(defs).toMatch(/timeout_ms/);
    expect(defs).toMatch(/1000/);
    expect(defs).toMatch(/60000/);
    expect(defs).toMatch(/base_url/);
    expect(defs).toMatch(/\^https\?:\/\//);

    const rls = await querySystem<{ relrowsecurity: boolean; relforcerowsecurity: boolean; tableowner: string }>(
      `SELECT c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) AS tableowner
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = 'model_configs'`,
    );
    expect(rls[0]).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true, tableowner: 'xingyu_migrator' });

    const grants = await querySystem<{ sel: boolean; ins: boolean; upd: boolean; del: boolean }>(
      `SELECT has_table_privilege('xingyu_app','public.model_configs','SELECT') AS sel,
              has_table_privilege('xingyu_app','public.model_configs','INSERT') AS ins,
              has_table_privilege('xingyu_app','public.model_configs','UPDATE') AS upd,
              has_table_privilege('xingyu_app','public.model_configs','DELETE') AS del`,
    );
    expect(grants[0]).toEqual({ sel: true, ins: true, upd: true, del: true });
    const appRoleExists = await querySystem<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'xingyu_app_trip_request') AS exists",
    );
    if (appRoleExists[0].exists) {
      const appGrant = await querySystem<{ any_priv: boolean }>(
        `SELECT (has_table_privilege('xingyu_app_trip_request','public.model_configs','SELECT')
              OR has_table_privilege('xingyu_app_trip_request','public.model_configs','INSERT')
              OR has_table_privilege('xingyu_app_trip_request','public.model_configs','UPDATE')
              OR has_table_privilege('xingyu_app_trip_request','public.model_configs','DELETE')) AS any_priv`,
      );
      expect(appGrant[0].any_priv).toBe(false);
    }

    // 跨租户 RLS 隔离（xingyu_app 运行角色）
    const otherId = randomUUID();
    await querySystem(
      `INSERT INTO model_configs (id, tenant_id, name, base_url, model, created_by, updated_by)
       VALUES ($1, $2, 'Other Tenant Config', 'https://other.llm/v1', 'other-model', $3, $3)`,
      [otherId, OTHER_TENANT, ADMIN_ID],
    );
    createdModelConfigs.push(otherId);
    await querySystem(
      `INSERT INTO model_configs (id, tenant_id, name, base_url, model, created_by, updated_by)
       VALUES ($1, $2, 'Seed Tenant Config', 'https://seed.llm/v1', 'seed-model', $3, $3)`,
      [randomUUID(), SEED_TENANT_ID, ADMIN_ID],
    );
    const client = new Client({ connectionString: TEST_URL });
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [SEED_TENANT_ID]);
      const seenOther = await client.query('SELECT id FROM model_configs WHERE id = $1', [otherId]);
      expect(seenOther.rowCount).toBe(0);
      const own = await client.query('SELECT id FROM model_configs WHERE tenant_id = $1 AND name = $2', [
        SEED_TENANT_ID,
        'Seed Tenant Config',
      ]);
      expect(own.rowCount).toBe(1);
      await client.query('ROLLBACK');
    } finally {
      await client.end();
    }
    await querySystem('DELETE FROM model_configs WHERE tenant_id = $1', [SEED_TENANT_ID]);
  });

  it('model-configs 权限：未登录 401；employee 与仅有 platform.audit.read 的用户 403（含 POST/PATCH/DELETE/test）', async () => {
    const employee = await login('employee@example.local');
    const auditRole = await createRoleWithPermissions(`w4_audit_${RUN}`, ['platform.audit.read']);
    const auditUser = await createUserWithRoles('audit', [auditRole.key]);
    const auditOnly = await login(auditUser.email);
    expect(auditOnly.body.permissions).toEqual(['platform.audit.read']);

    const admin = await login('admin@example.local');
    const config = await createModelConfig(admin, {
      name: `W4 Perm ${RUN}`,
      baseUrl: 'https://perm.llm/v1',
      model: 'perm-model',
    });
    const testId = config.id as string;

    expect((await get('/api/v1/admin/model-configs')).statusCode).toBe(401);
    for (const who of [employee, auditOnly]) {
      const list = await get('/api/v1/admin/model-configs', who);
      expect(list.statusCode).toBe(403);
      expect(list.json()).toMatchObject({ code: 'forbidden' });
      const post = await send('POST', '/api/v1/admin/model-configs', who, {
        name: `W4 Denied ${RUN}`,
        baseUrl: 'https://denied.llm/v1',
        model: 'm',
      });
      expect(post.statusCode).toBe(403);
      const patch = await send('PATCH', `/api/v1/admin/model-configs/${testId}`, who, { name: 'x' });
      expect(patch.statusCode).toBe(403);
      const del = await send('DELETE', `/api/v1/admin/model-configs/${testId}`, who);
      expect(del.statusCode).toBe(403);
      const test = await send('POST', `/api/v1/admin/model-configs/${testId}/test`, who, {});
      expect(test.statusCode).toBe(403);
    }
  });

  it('model-configs CRUD：严格校验、加密/掩码、默认切换、名称冲突、409/404/422、审计脱敏', async () => {
    const admin = await login('admin@example.local');
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;

    const created = await createModelConfig(admin, {
      name: `  W4 Main ${RUN}  `,
      baseUrl: 'https://main.llm/v1///',
      model: 'main-model',
      apiKey: 'sk-secret-1234',
      isDefault: true,
    });
    expect(created).toMatchObject({
      name: `W4 Main ${RUN}`,
      baseUrl: 'https://main.llm/v1',
      model: 'main-model',
      hasApiKey: true,
      apiKeyLast4: '1234',
      timeoutMs: 30000,
      isDefault: true,
      enabled: true,
      createdBy: ADMIN_ID,
      updatedBy: ADMIN_ID,
    });
    const serialized = JSON.stringify(created);
    expect(serialized).not.toContain('sk-secret-1234');
    expect('apiKey' in created).toBe(false);
    expect('apiKeyMasked' in created).toBe(false);
    expect('apiKeyCiphertext' in created).toBe(false);

    const dbRows = await querySystem<{
      api_key_ciphertext: string | null;
      api_key_last4: string | null;
      base_url: string;
      timeout_ms: number;
      is_default: boolean;
    }>('SELECT api_key_ciphertext, api_key_last4, base_url, timeout_ms, is_default FROM model_configs WHERE id = $1', [
      created.id,
    ]);
    expect(dbRows[0].api_key_ciphertext).toMatch(/^v1:/);
    expect(dbRows[0].api_key_ciphertext).not.toContain('sk-secret-1234');
    expect(dbRows[0].api_key_last4).toBe('1234');
    expect(dbRows[0]).toMatchObject({ base_url: 'https://main.llm/v1', timeout_ms: 30000, is_default: true });

    const createAudits = await latestAudit('model_config.create', "AND params->>'modelConfigId' = $3", [created.id]);
    expect(createAudits).toHaveLength(1);
    expect(createAudits[0].result).toBe('success');
    expect(createAudits[0].params).toMatchObject({
      modelConfigId: created.id,
      name: `W4 Main ${RUN}`,
      baseUrl: 'https://main.llm/v1',
      model: 'main-model',
      timeoutMs: 30000,
      isDefault: true,
      enabled: true,
      apiKeyLast4: '1234',
    });
    for (const key of Object.keys(createAudits[0].params)) expect(ALLOWED_MODEL_AUDIT_KEYS.has(key), key).toBe(true);
    expect(JSON.stringify(createAudits[0].params)).not.toContain('sk-secret-1234');
    expect(JSON.stringify(createAudits[0].params)).not.toContain(dbRows[0].api_key_ciphertext as string);

    const second = await createModelConfig(admin, {
      name: `W4 Second ${RUN}`,
      baseUrl: 'https://second.llm/v1',
      model: 'second-model',
      timeoutMs: 15000,
      isDefault: true,
      enabled: false,
    });
    expect(second).toMatchObject({ hasApiKey: false, apiKeyLast4: null, timeoutMs: 15000, isDefault: true, enabled: false });
    const defaults = await querySystem<{ id: string; is_default: boolean }>(
      'SELECT id, is_default FROM model_configs WHERE tenant_id = $1 AND is_default = true',
      [SEED_TENANT_ID],
    );
    expect(defaults.map((d) => d.id)).toEqual([second.id]);

    // 重复 name → 409 conflict
    const dup = await send('POST', '/api/v1/admin/model-configs', admin, {
      name: `W4 Main ${RUN}`,
      baseUrl: 'https://dup.llm/v1',
      model: 'dup',
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ code: 'conflict' });

    // 短 key (<4) → apiKeyLast4 null
    const shortKey = await createModelConfig(admin, {
      name: `W4 Short ${RUN}`,
      baseUrl: 'https://short.llm/v1',
      model: 'short-model',
      apiKey: 'abc',
    });
    expect(shortKey).toMatchObject({ hasApiKey: true, apiKeyLast4: null });

    // 校验：strict / baseUrl / timeout / 空 apiKey / 空 patch body
    for (const badBody of [
      { name: '', baseUrl: 'https://x/v1', model: 'm' },
      { name: 'ok', baseUrl: 'ftp://x/v1', model: 'm' },
      { name: 'ok', baseUrl: 'https://x/v1', model: 'm', timeoutMs: 500 },
      { name: 'ok', baseUrl: 'https://x/v1', model: 'm', timeoutMs: 60001 },
      { name: 'ok', baseUrl: 'https://x/v1', model: 'm', apiKey: '   ' },
      { name: 'ok', baseUrl: 'https://x/v1', model: 'm', extra: 1 },
    ]) {
      const res = await send('POST', '/api/v1/admin/model-configs', admin, badBody);
      expect(res.statusCode, JSON.stringify(badBody)).toBe(422);
      expect(res.json()).toMatchObject({ code: 'validation_failed' });
    }
    const emptyPatch = await send('PATCH', `/api/v1/admin/model-configs/${created.id}`, admin, {});
    expect(emptyPatch.statusCode).toBe(422);

    // 分页（created_at desc, id desc）
    const third = await createModelConfig(admin, {
      name: `W4 Third ${RUN}`,
      baseUrl: 'https://third.llm/v1',
      model: 'third-model',
    });
    const seen: Array<{ id: string; createdAt: string }> = [];
    let cursor: string | null = null;
    for (let i = 0; i < 20; i += 1) {
      const url = `/api/v1/admin/model-configs?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const res = await get(url, admin);
      expect(res.statusCode).toBe(200);
      const body = res.json() as { items: Array<{ id: string; createdAt: string }>; nextCursor: string | null };
      seen.push(...body.items.map((item) => ({ id: item.id, createdAt: item.createdAt })));
      cursor = body.nextCursor;
      if (!cursor) break;
    }
    expect(cursor).toBeNull();
    const seenIds = seen.map((s) => s.id);
    for (const id of [created.id, second.id, shortKey.id, third.id]) expect(seenIds).toContain(id);
    expect(new Set(seenIds).size).toBe(seenIds.length);
    for (let i = 1; i < seen.length; i += 1) {
      const prev = seen[i - 1];
      const curr = seen[i];
      const ordered =
        prev.createdAt > curr.createdAt || (prev.createdAt === curr.createdAt && prev.id > curr.id);
      expect(ordered, `${prev.createdAt}/${prev.id} >= ${curr.createdAt}/${curr.id}`).toBe(true);
    }

    // PATCH：省略 apiKey 不变；空 apiKey 422；新 apiKey 重加密覆盖；重名 409；默认切换
    const beforePatch = await querySystem<{ api_key_ciphertext: string | null; api_key_last4: string | null }>(
      'SELECT api_key_ciphertext, api_key_last4 FROM model_configs WHERE id = $1',
      [created.id],
    );
    const renamed = await send('PATCH', `/api/v1/admin/model-configs/${created.id}`, admin, {
      name: `W4 Main Renamed ${RUN}`,
      model: 'main-model-2',
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({ name: `W4 Main Renamed ${RUN}`, model: 'main-model-2', apiKeyLast4: '1234', updatedBy: ADMIN_ID });
    const afterRename = await querySystem<{ api_key_ciphertext: string | null; updated_at: Date; created_at: Date }>(
      'SELECT api_key_ciphertext, updated_at, created_at FROM model_configs WHERE id = $1',
      [created.id],
    );
    expect(afterRename[0].api_key_ciphertext).toBe(beforePatch[0].api_key_ciphertext);
    const updateAudit = await latestAudit('model_config.update', "AND params->>'modelConfigId' = $3", [created.id]);
    expect(updateAudit[0].params).toMatchObject({ changedFields: expect.arrayContaining(['name', 'model']) });
    for (const key of Object.keys(updateAudit[0].params)) expect(ALLOWED_MODEL_AUDIT_KEYS.has(key), key).toBe(true);

    const emptyKey = await send('PATCH', `/api/v1/admin/model-configs/${created.id}`, admin, { apiKey: '' });
    expect(emptyKey.statusCode).toBe(422);
    expect(JSON.stringify(emptyKey.json())).toContain('apiKey');
    const afterEmptyKey = await querySystem<{ api_key_ciphertext: string | null }>(
      'SELECT api_key_ciphertext FROM model_configs WHERE id = $1',
      [created.id],
    );
    expect(afterEmptyKey[0].api_key_ciphertext).toBe(beforePatch[0].api_key_ciphertext);

    const newKey = await send('PATCH', `/api/v1/admin/model-configs/${created.id}`, admin, {
      apiKey: 'sk-new-key-9876',
    });
    expect(newKey.statusCode).toBe(200);
    expect(newKey.json()).toMatchObject({ hasApiKey: true, apiKeyLast4: '9876' });
    const afterNewKey = await querySystem<{ api_key_ciphertext: string | null; api_key_last4: string | null }>(
      'SELECT api_key_ciphertext, api_key_last4 FROM model_configs WHERE id = $1',
      [created.id],
    );
    expect(afterNewKey[0].api_key_ciphertext).not.toBe(beforePatch[0].api_key_ciphertext);
    expect(afterNewKey[0].api_key_last4).toBe('9876');
    const keyAudit = await latestAudit('model_config.update', "AND params->>'modelConfigId' = $3", [created.id]);
    expect(keyAudit[0].params).toMatchObject({ changedFields: ['apiKey'], apiKeyLast4: '9876' });
    expect(JSON.stringify(keyAudit[0].params)).not.toContain('sk-new-key-9876');
    expect(JSON.stringify(keyAudit[0].params)).not.toContain(afterNewKey[0].api_key_ciphertext as string);

    const dupPatch = await send('PATCH', `/api/v1/admin/model-configs/${created.id}`, admin, {
      name: `W4 Second ${RUN}`,
    });
    expect(dupPatch.statusCode).toBe(409);
    expect(dupPatch.json()).toMatchObject({ code: 'conflict' });

    const setDefault = await send('PATCH', `/api/v1/admin/model-configs/${created.id}`, admin, { isDefault: true });
    expect(setDefault.statusCode).toBe(200);
    expect(setDefault.json()).toMatchObject({ isDefault: true });
    const clearDefault = await send('PATCH', `/api/v1/admin/model-configs/${second.id}`, admin, { isDefault: false });
    expect(clearDefault.statusCode).toBe(200);
    expect(clearDefault.json()).toMatchObject({ isDefault: false });
    const defaultCount = await querySystem<{ count: string }>(
      'SELECT count(*) FROM model_configs WHERE tenant_id = $1 AND is_default = true',
      [SEED_TENANT_ID],
    );
    expect(defaultCount[0].count).toBe('1');

    // 404 / 跨租户不可见
    const otherId = randomUUID();
    await querySystem(
      `INSERT INTO model_configs (id, tenant_id, name, base_url, model, created_by, updated_by)
       VALUES ($1, $2, 'W4 Cross', 'https://cross.llm/v1', 'cross', $3, $3)`,
      [otherId, OTHER_TENANT, ADMIN_ID],
    );
    for (const id of [randomUUID(), otherId]) {
      expect((await send('PATCH', `/api/v1/admin/model-configs/${id}`, admin, { name: 'x' })).statusCode).toBe(404);
      expect((await send('DELETE', `/api/v1/admin/model-configs/${id}`, admin)).statusCode).toBe(404);
      expect((await send('POST', `/api/v1/admin/model-configs/${id}/test`, admin, {})).statusCode).toBe(404);
    }
    const otherStill = await querySystem<{ id: string }>('SELECT id FROM model_configs WHERE id = $1', [otherId]);
    expect(otherStill).toHaveLength(1);

    // 允许删除默认配置：无级联，删除后无默认
    const del = await send('DELETE', `/api/v1/admin/model-configs/${created.id}`, admin);
    expect(del.statusCode).toBe(200);
    expect(del.json()).toEqual({ ok: true });
    const remaining = await querySystem<{ id: string; is_default: boolean }>(
      'SELECT id, is_default FROM model_configs WHERE tenant_id = $1 ORDER BY id',
      [SEED_TENANT_ID],
    );
    expect(remaining.map((r) => r.id)).not.toContain(created.id);
    expect(remaining.some((r) => r.id === second.id)).toBe(true);
    expect(remaining.some((r) => r.id === shortKey.id)).toBe(true);
    expect(remaining.every((r) => r.is_default === false)).toBe(true);
    const delAudit = await latestAudit('model_config.delete', "AND params->>'modelConfigId' = $3", [created.id]);
    expect(delAudit[0].params).toMatchObject({ modelConfigId: created.id, apiKeyLast4: '9876' });
    for (const key of Object.keys(delAudit[0].params)) expect(ALLOWED_MODEL_AUDIT_KEYS.has(key), key).toBe(true);
  });

  it('model-configs fail-closed：MODEL_CONFIG_SECRET 缺失/非法且带 apiKey → 503 不写库；不带 key 仍可创建', async () => {
    const admin = await login('admin@example.local');
    const before = await querySystem<{ count: string }>('SELECT count(*) FROM model_configs WHERE tenant_id = $1', [
      SEED_TENANT_ID,
    ]);
    delete process.env.MODEL_CONFIG_SECRET;
    const noSecret = await send('POST', '/api/v1/admin/model-configs', admin, {
      name: `W4 NoSecret ${RUN}`,
      baseUrl: 'https://nosecret.llm/v1',
      model: 'm',
      apiKey: 'sk-should-not-store',
    });
    expect(noSecret.statusCode).toBe(503);
    expect(noSecret.json()).toMatchObject({ code: 'model_unavailable', title: '模型不可用' });
    expect(/[一-龥]/.test((noSecret.json() as { detail: string }).detail)).toBe(true);
    expect(noSecret.body).not.toContain('sk-should-not-store');
    const after = await querySystem<{ count: string }>('SELECT count(*) FROM model_configs WHERE tenant_id = $1', [
      SEED_TENANT_ID,
    ]);
    expect(after[0].count).toBe(before[0].count);

    process.env.MODEL_CONFIG_SECRET = 'not-a-32-byte-secret';
    const badSecret = await send('POST', '/api/v1/admin/model-configs', admin, {
      name: `W4 BadSecret ${RUN}`,
      baseUrl: 'https://badsecret.llm/v1',
      model: 'm',
      apiKey: 'sk-should-not-store',
    });
    expect(badSecret.statusCode).toBe(503);

    const noKey = await send('POST', '/api/v1/admin/model-configs', admin, {
      name: `W4 NoKeyWhileSecretMissing ${RUN}`,
      baseUrl: 'https://nokey.llm/v1',
      model: 'm',
    });
    expect(noKey.statusCode).toBe(201);
    createdModelConfigs.push((noKey.json() as { id: string }).id);

    // PATCH 带 apiKey 缺密钥 → 503 且密文不变
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
    const withKey = await createModelConfig(admin, {
      name: `W4 PatchSecret ${RUN}`,
      baseUrl: 'https://patchsecret.llm/v1',
      model: 'm',
      apiKey: 'sk-original-1111',
    });
    const cipherBefore = await querySystem<{ api_key_ciphertext: string }>(
      'SELECT api_key_ciphertext FROM model_configs WHERE id = $1',
      [withKey.id],
    );
    delete process.env.MODEL_CONFIG_SECRET;
    const patchFail = await send('PATCH', `/api/v1/admin/model-configs/${withKey.id}`, admin, {
      apiKey: 'sk-overwrite-2222',
    });
    expect(patchFail.statusCode).toBe(503);
    expect(patchFail.json()).toMatchObject({ code: 'model_unavailable' });
    const cipherAfter = await querySystem<{ api_key_ciphertext: string }>(
      'SELECT api_key_ciphertext FROM model_configs WHERE id = $1',
      [withKey.id],
    );
    expect(cipherAfter[0].api_key_ciphertext).toBe(cipherBefore[0].api_key_ciphertext);
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
  });

  it('model-configs test：已保存配置单次调用 ping、无重试不改配置；成功/失败审计脱敏；无 key 不发 Authorization', async () => {
    const admin = await login('admin@example.local');
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
    const svc = app.get(ModelConfigService);

    const withKey = await createModelConfig(admin, {
      name: `W4 Test ${RUN}`,
      baseUrl: 'https://test.llm/v1/',
      model: 'test-model',
      apiKey: 'sk-test-1234',
      timeoutMs: 5000,
    });
    const beforeRow = await querySystem<{ updated_at: Date; api_key_ciphertext: string }>(
      'SELECT updated_at, api_key_ciphertext FROM model_configs WHERE id = $1',
      [withKey.id],
    );

    const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    svc.fetchImpl = (async (url: unknown, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url: String(url), headers, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return jsonResponse({ id: 'chatcmpl-1', choices: [] });
    }) as typeof fetch;

    const ok = await send('POST', `/api/v1/admin/model-configs/${withKey.id}/test`, admin, {});
    expect(ok.statusCode).toBe(200);
    const okBody = ok.json() as { ok: boolean; latencyMs: number; model: string };
    expect(okBody).toMatchObject({ ok: true, model: 'test-model' });
    expect(okBody.latencyMs).toBeGreaterThanOrEqual(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://test.llm/v1/chat/completions');
    expect(calls[0].headers.Authorization).toBe('Bearer sk-test-1234');
    expect(calls[0].body).toEqual({
      model: 'test-model',
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 1,
      temperature: 0,
    });
    const afterRow = await querySystem<{ updated_at: Date; api_key_ciphertext: string }>(
      'SELECT updated_at, api_key_ciphertext FROM model_configs WHERE id = $1',
      [withKey.id],
    );
    expect(afterRow[0]).toEqual(beforeRow[0]);
    const okAudit = await latestAudit('model_config.test', "AND params->>'modelConfigId' = $3", [withKey.id]);
    expect(okAudit[0].result).toBe('success');
    expect(okAudit[0].params).toMatchObject({ modelConfigId: withKey.id, model: 'test-model', ok: true });
    for (const key of Object.keys(okAudit[0].params)) expect(ALLOWED_MODEL_AUDIT_KEYS.has(key), key).toBe(true);
    expect(JSON.stringify(okAudit[0].params)).not.toContain('sk-test-1234');

    // 上游 500 → 503 单次调用（不重试）+ failure 审计
    calls.length = 0;
    svc.fetchImpl = (async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string>, body: {} });
      return new Response('upstream secret raw', { status: 500 });
    }) as typeof fetch;
    const fail = await send('POST', `/api/v1/admin/model-configs/${withKey.id}/test`, admin, {});
    expect(fail.statusCode).toBe(503);
    expect(fail.json()).toMatchObject({ code: 'model_unavailable', title: '模型不可用' });
    expect(fail.body).not.toContain('upstream secret raw');
    expect(fail.body).not.toContain('sk-test-1234');
    expect(calls).toHaveLength(1);
    const failAudit = await latestAudit('model_config.test', "AND params->>'modelConfigId' = $3", [withKey.id]);
    expect(failAudit[0].result).toBe('failure');
    expect(failAudit[0].params).toMatchObject({ modelConfigId: withKey.id, ok: false });
    expect(JSON.stringify(failAudit[0].params)).not.toContain('sk-test-1234');

    // 非 JSON 响应 → 503 + failure
    svc.fetchImpl = (async () => new Response('not json', { status: 200 })) as typeof fetch;
    const nonJson = await send('POST', `/api/v1/admin/model-configs/${withKey.id}/test`, admin, {});
    expect(nonJson.statusCode).toBe(503);
    expect(nonJson.json()).toMatchObject({ code: 'model_unavailable' });

    // 解密失败（更换密钥）→ 503 + failure 审计
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX_ALT;
    svc.fetchImpl = (async () => jsonResponse({ choices: [] })) as typeof fetch;
    const decryptFail = await send('POST', `/api/v1/admin/model-configs/${withKey.id}/test`, admin, {});
    expect(decryptFail.statusCode).toBe(503);
    expect(decryptFail.json()).toMatchObject({ code: 'model_unavailable' });
    const decAudit = await latestAudit('model_config.test', "AND params->>'modelConfigId' = $3", [withKey.id]);
    expect(decAudit[0].result).toBe('failure');
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;

    // 无 key 配置测试：不发 Authorization
    const noKey = await createModelConfig(admin, {
      name: `W4 Test NoKey ${RUN}`,
      baseUrl: 'https://nokey-test.llm/v1',
      model: 'nokey-model',
    });
    const noKeyCalls: Array<Record<string, string>> = [];
    svc.fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      noKeyCalls.push((init?.headers ?? {}) as Record<string, string>);
      return jsonResponse({});
    }) as typeof fetch;
    const noKeyRes = await send('POST', `/api/v1/admin/model-configs/${noKey.id}/test`, admin, {});
    expect(noKeyRes.statusCode).toBe(200);
    expect(noKeyCalls[0].Authorization).toBeUndefined();

    // body strict 空对象
    const badBody = await send('POST', `/api/v1/admin/model-configs/${noKey.id}/test`, admin, { extra: true });
    expect(badBody.statusCode).toBe(422);
    expect(badBody.json()).toMatchObject({ code: 'validation_failed' });
  });

  it('resolver + 门户 route：DB 默认配置优先；禁用/无默认回落 env（空 LLM_API_KEY 不发 Authorization）；均无降级', async () => {
    const admin = await login('admin@example.local');
    const employee = await login('employee@example.local');
    await querySystem('DELETE FROM model_configs WHERE tenant_id = $1', [SEED_TENANT_ID]);
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
    delete process.env.LLM_ENABLED;
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;
    delete process.env.LLM_TIMEOUT_MS;

    const cfg = await createModelConfig(admin, {
      name: `W4 Resolver DB ${RUN}`,
      baseUrl: 'https://db-llm.example/v1',
      model: 'db-model',
      apiKey: 'sk-db-key-4321',
      isDefault: true,
      enabled: true,
      timeoutMs: 5000,
    });

    type PortalCall = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
    const calls: PortalCall[] = [];
    const fakePortalFetch = (async (url: unknown, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = JSON.parse(String(init?.body)) as { messages?: Array<{ role: string; content: string }> };
      calls.push({ url: String(url), headers, body: body as unknown as Record<string, unknown> });
      const lastUser = body.messages?.[body.messages.length - 1];
      const parsed = JSON.parse(lastUser?.content ?? '{}') as { candidates?: Array<{ key: string }> };
      const key = parsed.candidates?.[0]?.key ?? 'trip.request.create';
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({ decision: 'capability', capabilityKey: key, confidence: 0.9 }),
            },
          },
        ],
      });
    }) as typeof fetch;
    globalThis.fetch = fakePortalFetch;

    const utterance = '出差申请';
    const dbRoute = await send('POST', '/api/v1/portal/route', employee, { utterance });
    expect(dbRoute.statusCode, dbRoute.body).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://db-llm.example/v1/chat/completions');
    expect(calls[0].headers.Authorization).toBe('Bearer sk-db-key-4321');
    expect((calls[0].body as { model?: string }).model).toBe('db-model');
    const auditHash = sha256Hex(utterance);
    const dbAudit = await latestAudit(
      'portal.route',
      "AND params->>'utterance_hash' = $3",
      [auditHash],
    );
    expect(dbAudit[0].params).toMatchObject({ model: 'db-model', degraded: false });

    // 禁用默认配置 → 回落 env（空 LLM_API_KEY 不发 Authorization）
    const disabled = await send('PATCH', `/api/v1/admin/model-configs/${cfg.id}`, admin, { enabled: false });
    expect(disabled.statusCode).toBe(200);
    process.env.LLM_BASE_URL = 'https://env-llm.example/v1/';
    process.env.LLM_MODEL = 'env-model';
    process.env.LLM_API_KEY = '';
    delete process.env.LLM_ENABLED;
    calls.length = 0;
    const envUtterance = '出差';
    const envRoute = await send('POST', '/api/v1/portal/route', employee, { utterance: envUtterance });
    expect(envRoute.statusCode, envRoute.body).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://env-llm.example/v1/chat/completions');
    expect(calls[0].headers.Authorization).toBeUndefined();
    expect((calls[0].body as { model?: string }).model).toBe('env-model');
    const envAudit = await latestAudit(
      'portal.route',
      "AND params->>'utterance_hash' = $3",
      [sha256Hex(envUtterance)],
    );
    expect(envAudit[0].params).toMatchObject({ model: 'env-model', degraded: false });

    // 均无配置 → 降级不调 fetch、不 500
    process.env.LLM_ENABLED = '0';
    calls.length = 0;
    const degradeUtterance = '出差';
    const degradeRoute = await send('POST', '/api/v1/portal/route', employee, { utterance: degradeUtterance });
    expect(degradeRoute.statusCode, degradeRoute.body).toBe(200);
    expect(calls).toHaveLength(0);
    const degradeAudit = await latestAudit(
      'portal.route',
      "AND params->>'utterance_hash' = $3",
      [sha256Hex(degradeUtterance)],
    );
    expect(degradeAudit[0].params).toMatchObject({ model: 'lexical', degraded: true });

    globalThis.fetch = savedGlobalFetch;
    process.env.LLM_ENABLED = '0';
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;
    await querySystem('DELETE FROM model_configs WHERE tenant_id = $1', [SEED_TENANT_ID]);
  });

  it('F17 发消息：LLM 成功落消息+draft 版本+审计；follow-up 无 spec；失败 503 不落任何行；GET messages/spec', async () => {
    const admin = await login('admin@example.local');
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
    process.env.LLM_ENABLED = '0';
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;
    await querySystem('DELETE FROM model_configs WHERE tenant_id = $1', [SEED_TENANT_ID]);
    const cfg = await createModelConfig(admin, {
      name: `W4 F17 DB ${RUN}`,
      baseUrl: 'https://f17.db/v1',
      model: 'f17-db-model',
      apiKey: 'sk-f17-db-5678',
      isDefault: true,
      enabled: true,
      timeoutMs: 25000,
    });

    const devUser = await createUserWithRoles('dev', ['developer', 'requester']);
    const requesterUser = await createUserWithRoles('req', ['requester']);
    const developer = await login(devUser.email);
    expect(developer.body.roles).toEqual(['developer', 'requester']);
    const requester = await login(requesterUser.email);
    const employee = await login('employee@example.local');
    const sessionId = await createSession(developer, `F17 main ${RUN}`);
    const svc = app.get(DevSessionsService);

    // 初始：messages 空；spec 404；不可见用户 404；platform.audit.read 可见 messages
    const initialMessages = await get(`/api/v1/dev/sessions/${sessionId}/messages`, developer);
    expect(initialMessages.statusCode).toBe(200);
    expect(initialMessages.json()).toEqual({ items: [], nextCursor: null });
    expect((await get(`/api/v1/dev/sessions/${sessionId}/spec`, developer)).statusCode).toBe(404);
    expect((await get(`/api/v1/dev/sessions/${sessionId}/messages`, employee)).statusCode).toBe(404);
    expect((await get(`/api/v1/dev/sessions/${sessionId}/spec`, employee)).statusCode).toBe(404);
    expect((await get(`/api/v1/dev/sessions/${sessionId}/messages`, admin)).statusCode).toBe(200);
    expect((await get(`/api/v1/dev/sessions/${sessionId}/spec`, admin)).statusCode).toBe(404);

    // body strict 校验
    const extraBody = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, developer, {
      content: '你好',
      extra: 1,
    });
    expect(extraBody.statusCode).toBe(422);

    // 非属主：requester 有 dev.request.create 但非创建者 → 403
    const nonOwner = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, requester, {
      content: '非属主消息',
    });
    expect(nonOwner.statusCode).toBe(403);
    expect(nonOwner.json()).toMatchObject({ code: 'forbidden' });

    const draftContent = {
      schemaVersion: 1,
      module: { key: 'leave', name: '请假', appKey: 'leave' },
      fields: [],
      permissions: [],
      stateMachine: { field: 'status', initial: 'DRAFT', states: ['DRAFT'], transitions: [] },
      pages: [],
      capabilities: [],
    };
    const llmCalls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    svc.fetchImpl = (async (url: unknown, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      llmCalls.push({ url: String(url), headers, body });
      return f17Content({ reply: '已生成请假规约草稿', spec: draftContent, missingItems: ['审批人'] });
    }) as typeof fetch;

    const firstContent = '我要一个请假申请模块';
    const first = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, developer, {
      content: firstContent,
    });
    expect(first.statusCode, first.body).toBe(201);
    const firstBody = first.json() as {
      id: string;
      sessionId: string;
      role: string;
      content: string;
      createdAt: string;
      assistant: { id: string; sessionId: string; role: string; content: string; createdAt: string };
      spec: {
        id: string;
        sessionId: string;
        version: number;
        status: string;
        content: Record<string, unknown>;
        contentHash: string;
        missingItems: string[];
        createdBy: string;
        createdAt: string;
      };
      missingItems: string[];
    };
    expect(firstBody).toMatchObject({
      sessionId: sessionId,
      role: 'user',
      content: firstContent,
      assistant: {
        sessionId: sessionId,
        role: 'assistant',
        content: '已生成请假规约草稿',
      },
      spec: {
        sessionId: sessionId,
        version: 1,
        status: 'draft',
        content: draftContent,
        contentHash: sha256Hex(canonicalJson(draftContent)),
        missingItems: ['审批人'],
        createdBy: devUser.id,
      },
      missingItems: ['审批人'],
    });
    expect(firstBody.id).toBeTruthy();
    expect(firstBody.createdAt).toBeTruthy();
    expect(firstBody.assistant.id).toBeTruthy();

    expect(llmCalls).toHaveLength(1);
    expect(llmCalls[0].url).toBe('https://f17.db/v1/chat/completions');
    expect(llmCalls[0].headers.Authorization).toBe('Bearer sk-f17-db-5678');
    expect((llmCalls[0].body as { model?: string }).model).toBe('f17-db-model');
    const messagesSent = (llmCalls[0].body as { messages: Array<{ role: string; content: string }> }).messages;
    expect(messagesSent[0].role).toBe('system');
    expect(messagesSent[0].content).toContain('当前最新草稿规约');
    expect(messagesSent[0].content).toContain('无');
    expect(JSON.parse(messagesSent[messagesSent.length - 1].content)).toEqual({
      untrustedUserInput: firstContent,
    });

    const rowCounts = await querySystem<{ messages: string; specs: string }>(
      `SELECT (SELECT count(*) FROM dev_messages WHERE session_id = $1) AS messages,
              (SELECT count(*) FROM module_specs WHERE session_id = $1) AS specs`,
      [sessionId],
    );
    expect(rowCounts[0]).toEqual({ messages: '2', specs: '1' });
    const specRows = await querySystem<{
      id: string;
      version: number;
      status: string;
      content_hash: string;
      missing_items: string[];
      created_by: string;
    }>('SELECT id, version, status::text AS status, content_hash, missing_items, created_by FROM module_specs WHERE session_id = $1', [
      sessionId,
    ]);
    expect(specRows[0]).toMatchObject({
      id: firstBody.spec.id,
      version: 1,
      status: 'draft',
      content_hash: sha256Hex(canonicalJson(draftContent)),
      missing_items: ['审批人'],
      created_by: devUser.id,
    });
    const sessionRow = await querySystem<{ spec_id: string | null; state: string }>(
      'SELECT spec_id, state::text AS state FROM dev_sessions WHERE id = $1',
      [sessionId],
    );
    expect(sessionRow[0]).toEqual({ spec_id: firstBody.spec.id, state: 'DRAFT' });
    const specAudit = await latestAudit('dev.spec.updated', 'AND session_id = $3', [sessionId]);
    expect(specAudit[0].params).toEqual({
      specVersion: 1,
      specId: firstBody.spec.id,
      contentHash: sha256Hex(canonicalJson(draftContent)),
      missingCount: 1,
      source: 'llm',
      promptVersion: 'f17-spec-chat-v1',
    });

    // GET messages 正序 + 游标分页
    const allMsgs = await get(`/api/v1/dev/sessions/${sessionId}/messages`, developer);
    expect(allMsgs.statusCode).toBe(200);
    const msgsBody = allMsgs.json() as { items: Array<Record<string, unknown>>; nextCursor: string | null };
    expect(msgsBody.nextCursor).toBeNull();
    expect(msgsBody.items.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(msgsBody.items[0]).toMatchObject({ id: firstBody.id, sessionId, content: firstContent });
    expect(msgsBody.items[1]).toMatchObject({ id: firstBody.assistant.id, sessionId, role: 'assistant', content: '已生成请假规约草稿' });
    const page1 = await get(`/api/v1/dev/sessions/${sessionId}/messages?limit=1`, developer);
    const p1 = page1.json() as { items: Array<{ id: string }>; nextCursor: string | null };
    expect(p1.items).toHaveLength(1);
    expect(p1.items[0].id).toBe(firstBody.id);
    expect(p1.nextCursor).toBeTruthy();
    const page2 = await get(
      `/api/v1/dev/sessions/${sessionId}/messages?limit=1&cursor=${encodeURIComponent(p1.nextCursor!)}`,
      developer,
    );
    const p2 = page2.json() as { items: Array<{ id: string }>; nextCursor: string | null };
    expect(p2.items.map((i) => i.id)).toEqual([firstBody.assistant.id]);
    expect(p2.nextCursor).toBeNull();

    // GET spec
    const specGet = await get(`/api/v1/dev/sessions/${sessionId}/spec`, developer);
    expect(specGet.statusCode).toBe(200);
    expect(specGet.json()).toEqual(firstBody.spec);
    const specAdmin = await get(`/api/v1/dev/sessions/${sessionId}/spec`, admin);
    expect(specAdmin.statusCode).toBe(200);
    expect(specAdmin.json()).toMatchObject({ id: firstBody.spec.id, status: 'draft' });

    // follow-up：LLM 返回 spec=null → assistant 仍有、spec=null、无新版本、无 dev.spec.updated
    llmCalls.length = 0;
    svc.fetchImpl = (async (url: unknown, init?: RequestInit) => {
      llmCalls.push({ url: String(url), headers: {}, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return f17Content({ reply: '请补充审批人信息', spec: null, missingItems: [] });
    }) as typeof fetch;
    const follow = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, developer, {
      content: '审批人是谁？',
    });
    expect(follow.statusCode, follow.body).toBe(201);
    expect(follow.json()).toMatchObject({
      sessionId,
      role: 'user',
      content: '审批人是谁？',
      assistant: { role: 'assistant', content: '请补充审批人信息' },
      spec: null,
      missingItems: [],
    });
    const followMsgs = (llmCalls[0].body as { messages: Array<{ role: string; content: string }> }).messages;
    expect(followMsgs[0].content).toContain('leave');
    const history = followMsgs.slice(1, -1);
    expect(history.map((m) => m.content)).toEqual([firstContent, '已生成请假规约草稿']);
    const countsAfterFollow = await querySystem<{ messages: string; specs: string }>(
      `SELECT (SELECT count(*) FROM dev_messages WHERE session_id = $1) AS messages,
              (SELECT count(*) FROM module_specs WHERE session_id = $1) AS specs`,
      [sessionId],
    );
    expect(countsAfterFollow[0]).toEqual({ messages: '4', specs: '1' });
    const specAuditsAfterFollow = await latestAudit('dev.spec.updated', 'AND session_id = $3', [sessionId]);
    expect(specAuditsAfterFollow).toHaveLength(1);

    // LLM 失败/超时/输出不合结构 → 503 不落任何消息/规约（已有草稿保留）
    const beforeFail = await querySystem<{ messages: string; specs: string; spec_id: string | null }>(
      `SELECT (SELECT count(*) FROM dev_messages WHERE session_id = $1) AS messages,
              (SELECT count(*) FROM module_specs WHERE session_id = $1) AS specs,
              (SELECT spec_id FROM dev_sessions WHERE id = $1) AS spec_id`,
      [sessionId],
    );
    let failCalls = 0;
    svc.fetchImpl = (async () => {
      failCalls += 1;
      return new Response('upstream fail', { status: 500 });
    }) as typeof fetch;
    const fail500 = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, developer, { content: '会失败' });
    expect(fail500.statusCode).toBe(503);
    expect(fail500.json()).toMatchObject({ code: 'model_unavailable' });
    expect(failCalls).toBe(2); // 5xx 重试 1 次

    let invalidCalls = 0;
    svc.fetchImpl = (async () => {
      invalidCalls += 1;
      return f17Content({ reply: '', spec: null, missingItems: [] });
    }) as typeof fetch;
    const badSchema = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, developer, { content: '结构错' });
    expect(badSchema.statusCode).toBe(503);
    expect(invalidCalls).toBe(1); // 结构失败不重试

    const beforeFail2 = await querySystem<{ messages: string; specs: string; spec_id: string | null }>(
      `SELECT (SELECT count(*) FROM dev_messages WHERE session_id = $1) AS messages,
              (SELECT count(*) FROM module_specs WHERE session_id = $1) AS specs,
              (SELECT spec_id FROM dev_sessions WHERE id = $1) AS spec_id`,
      [sessionId],
    );
    expect(beforeFail2[0]).toEqual(beforeFail[0]);

    // 模型未配置 → 503（不调 fetch）
    const disabledCfg = await send('PATCH', `/api/v1/admin/model-configs/${cfg.id}`, admin, { enabled: false });
    expect(disabledCfg.statusCode).toBe(200);
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_MODEL;
    process.env.LLM_ENABLED = '0';
    let noCalls = 0;
    svc.fetchImpl = (async () => {
      noCalls += 1;
      return f17Content({ reply: 'x', spec: null, missingItems: [] });
    }) as typeof fetch;
    const noModel = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, developer, { content: '无模型' });
    expect(noModel.statusCode).toBe(503);
    expect(noModel.json()).toMatchObject({ code: 'model_unavailable' });
    expect(noCalls).toBe(0);
    const afterNoModel = await querySystem<{ messages: string; specs: string; spec_id: string | null }>(
      `SELECT (SELECT count(*) FROM dev_messages WHERE session_id = $1) AS messages,
              (SELECT count(*) FROM module_specs WHERE session_id = $1) AS specs,
              (SELECT spec_id FROM dev_sessions WHERE id = $1) AS spec_id`,
      [sessionId],
    );
    expect(afterNoModel[0]).toEqual(beforeFail[0]);
    await send('PATCH', `/api/v1/admin/model-configs/${cfg.id}`, admin, { enabled: true });

    // GET spec 无指针时取最大版本；无版本 → 404
    const fallbackSession = await createSession(developer, `F17 fallback ${RUN}`);
    const v1 = randomUUID();
    const v2 = randomUUID();
    await querySystem(
      `INSERT INTO module_specs (id, tenant_id, session_id, version, content, status, content_hash, missing_items, created_by, created_at)
       VALUES ($1, $3, $4, 1, '{"a":1}'::jsonb, 'superseded', 'h1', '[]'::jsonb, $5, now()),
              ($2, $3, $4, 2, '{"a":2}'::jsonb, 'draft', 'h2', '[]'::jsonb, $5, now())`,
      [v1, v2, SEED_TENANT_ID, fallbackSession, devUser.id],
    );
    const fallbackSpec = await get(`/api/v1/dev/sessions/${fallbackSession}/spec`, developer);
    expect(fallbackSpec.statusCode).toBe(200);
    expect(fallbackSpec.json()).toMatchObject({ id: v2, version: 2, content: { a: 2 }, status: 'draft' });
    const noSpecSession = await createSession(developer, `F17 nospec ${RUN}`);
    expect((await get(`/api/v1/dev/sessions/${noSpecSession}/spec`, developer)).statusCode).toBe(404);
  });

  it('F17 PATCH spec / G1 confirm：版本链、422/409 守卫+审计、Idempotency-Key 重放/冲突、acting_role 优先级', async () => {
    const admin = await login('admin@example.local');
    process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
    await querySystem('DELETE FROM model_configs WHERE tenant_id = $1', [SEED_TENANT_ID]);
    await createModelConfig(admin, {
      name: `W4 F17 Confirm DB ${RUN}`,
      baseUrl: 'https://f17c.db/v1',
      model: 'f17c-model',
    });
    const developerInfo = await createUserWithRoles('dev2', ['developer', 'requester']);
    const requesterInfo = await createUserWithRoles('req2', ['requester']);
    const developer = await login(developerInfo.email);
    const requester = await login(requesterInfo.email);
    const employee = await login('employee@example.local');

    expect(developerInfo.id).toBeTruthy();
    const sessionId = await createSession(developer, `F17 patch ${RUN}`);

    // 权限：employee 无 dev.spec.edit/confirm；requester 非属主 403
    expect((await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, employee, { content: {} })).statusCode).toBe(403);
    expect((await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, requester, { content: {} })).statusCode).toBe(403);

    // PATCH 校验：非对象/超 64KB/missingItems 非法/extra 字段
    for (const bad of [
      { content: [] },
      { content: 'str' },
      { content: { big: 'x'.repeat(70 * 1024) } },
      { content: {}, missingItems: [''] },
      { content: {}, missingItems: Array.from({ length: 21 }, (_, i) => `m${i}`) },
      { content: {}, missingItems: ['x'.repeat(201)] },
      { content: {}, extra: 1 },
    ]) {
      const res = await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, developer, bad);
      expect(res.statusCode, JSON.stringify(bad).slice(0, 60)).toBe(422);
      expect(res.json()).toMatchObject({ code: 'validation_failed' });
    }

    // 手工 PATCH 新版本：v1（旧 draft 无）；先通过 LLM 造一个 draft？直接第一次 manual 即 v1
    const manual1 = await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, developer, {
      content: { schemaVersion: 1, module: { key: 'leave', name: '请假' } },
    });
    expect(manual1.statusCode, manual1.body).toBe(200);
    const spec1 = manual1.json() as {
      id: string;
      version: number;
      status: string;
      contentHash: string;
      missingItems: string[];
      createdBy: string;
    };
    expect(spec1).toMatchObject({
      version: 1,
      status: 'draft',
      missingItems: [],
      contentHash: sha256Hex(canonicalJson({ schemaVersion: 1, module: { key: 'leave', name: '请假' } })),
      createdBy: developerInfo.id,
    });
    const manualAudit1 = await latestAudit('dev.spec.updated', 'AND session_id = $3', [sessionId]);
    expect(manualAudit1[0].params).toEqual({
      specVersion: 1,
      specId: spec1.id,
      contentHash: spec1.contentHash,
      missingCount: 0,
      source: 'manual',
    });

    // 再次 PATCH：新版本 v2，旧 v1 superseded，dev_sessions.spec_id 指向 v2
    const manual2 = await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, developer, {
      content: { schemaVersion: 1, module: { key: 'leave', name: '请假2' } },
      missingItems: ['补充字段'],
    });
    expect(manual2.statusCode).toBe(200);
    const spec2 = manual2.json() as { id: string; version: number; missingItems: string[] };
    expect(spec2).toMatchObject({ version: 2, missingItems: ['补充字段'] });
    const versions = await querySystem<{ id: string; version: number; status: string }>(
      'SELECT id, version, status::text AS status FROM module_specs WHERE session_id = $1 ORDER BY version',
      [sessionId],
    );
    expect(versions).toEqual([
      { id: spec1.id, version: 1, status: 'superseded' },
      { id: spec2.id, version: 2, status: 'draft' },
    ]);
    const pointer = await querySystem<{ spec_id: string }>('SELECT spec_id FROM dev_sessions WHERE id = $1', [sessionId]);
    expect(pointer[0].spec_id).toBe(spec2.id);

    // confirm 缺 Idempotency-Key → 422
    const missingKey = await send('POST', `/api/v1/dev/sessions/${sessionId}/spec/confirm`, developer, {});
    expect(missingKey.statusCode).toBe(422);
    const mk = missingKey.json() as { code: string; errors: Array<{ field: string; code: string }> };
    expect(mk.code).toBe('validation_failed');
    expect(mk.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'Idempotency-Key', code: 'required' })]));
    const badKey = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': 'bad key!' },
    );
    expect(badKey.statusCode).toBe(422);
    // body strict 空对象（新 key 下 extra 字段 422）
    const extraBody = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      { extra: 1 },
      { 'Idempotency-Key': `w4-${RUN}-confirm-extra` },
    );
    expect(extraBody.statusCode).toBe(422);

    // missing_items 非空 → 409 conflict + dev.guard.violation，状态仍 DRAFT
    const keyMissing = `w4-${RUN}-confirm-missing`;
    const missingGuard = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': keyMissing },
    );
    expect(missingGuard.statusCode).toBe(409);
    expect(missingGuard.json()).toMatchObject({ code: 'conflict' });
    expect((missingGuard.json() as { detail: string }).detail).toContain('1');
    const guardMissingAudit = await latestAudit('dev.guard.violation', 'AND session_id = $3', [sessionId]);
    expect(guardMissingAudit[0].params).toMatchObject({ gate: 'G1', reason: 'missing_items', missingCount: 1 });
    const stateAfterMissing = await querySystem<{ state: string }>(
      'SELECT state::text AS state FROM dev_sessions WHERE id = $1',
      [sessionId],
    );
    expect(stateAfterMissing[0].state).toBe('DRAFT');

    // validateModuleSpec 失败 → 422 validation_failed + errors[] + dev.guard.violation
    const manual3 = await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, developer, {
      content: { schemaVersion: 1 },
      missingItems: [],
    });
    expect(manual3.statusCode).toBe(200);
    const spec3 = manual3.json() as { id: string; version: number };
    expect(spec3.version).toBe(3);
    const keyInvalid = `w4-${RUN}-confirm-invalid`;
    const invalidGuard = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': keyInvalid },
    );
    expect(invalidGuard.statusCode).toBe(422);
    const ig = invalidGuard.json() as { code: string; errors: Array<{ field: string; code: string; message: string }> };
    expect(ig.code).toBe('validation_failed');
    expect(Array.isArray(ig.errors)).toBe(true);
    expect(ig.errors.length).toBeGreaterThan(0);
    for (const e of ig.errors) expect(e.code).toBe('invalid');
    const guardInvalidAudit = await latestAudit('dev.guard.violation', 'AND session_id = $3', [sessionId]);
    expect(guardInvalidAudit[0].params).toMatchObject({ gate: 'G1', reason: 'validation_failed' });
    expect((await querySystem<{ state: string }>('SELECT state::text AS state FROM dev_sessions WHERE id = $1', [sessionId]))[0].state).toBe('DRAFT');

    // 合法 trip spec 草稿 → 成功 G1
    const manual4 = await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, developer, {
      content: TRIP_SPEC,
      missingItems: [],
    });
    expect(manual4.statusCode).toBe(200);
    const spec4 = manual4.json() as { id: string; version: number; contentHash: string };
    expect(spec4.version).toBe(4);
    const confirmKey = `w4-${RUN}-confirm-ok`;
    const confirmed = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': confirmKey },
    );
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const confirmedBody = confirmed.json() as {
      state: string;
      spec: { id: string; version: number; status: string; contentHash: string; content: Record<string, unknown> };
    };
    expect(confirmedBody.state).toBe('SPEC_CONFIRMED');
    expect(confirmedBody.spec).toMatchObject({
      id: spec4.id,
      version: 4,
      status: 'confirmed',
      contentHash: sha256Hex(canonicalJson(TRIP_SPEC)),
      content: TRIP_SPEC,
    });
    const dbSpec = await querySystem<{
      status: string;
      confirmed_by: string | null;
      confirmed_at: Date | null;
      content_hash: string;
      spec_id: string | null;
      state: string;
    }>(
      `SELECT ms.status::text AS status, ms.confirmed_by, ms.confirmed_at, ms.content_hash,
              ds.spec_id, ds.state::text AS state
       FROM module_specs ms JOIN dev_sessions ds ON ds.id = ms.session_id
       WHERE ms.id = $1`,
      [spec4.id],
    );
    expect(dbSpec[0]).toMatchObject({
      status: 'confirmed',
      confirmed_by: developerInfo.id,
      content_hash: sha256Hex(canonicalJson(TRIP_SPEC)),
      spec_id: spec4.id,
      state: 'SPEC_CONFIRMED',
    });
    expect(dbSpec[0].confirmed_at).toBeTruthy();
    const confirmations = await querySystem<{
      gate: string;
      artifact_type: string;
      artifact_id: string;
      artifact_version: number;
      content_hash: string;
      confirmed_by: string;
      acting_role: string;
    }>(
      `SELECT gate, artifact_type, artifact_id, artifact_version, content_hash, confirmed_by, acting_role
       FROM dev_confirmations WHERE session_id = $1`,
      [sessionId],
    );
    expect(confirmations).toEqual([
      {
        gate: 'G1',
        artifact_type: 'ModuleSpec',
        artifact_id: spec4.id,
        artifact_version: 4,
        content_hash: sha256Hex(canonicalJson(TRIP_SPEC)),
        confirmed_by: developerInfo.id,
        acting_role: 'developer',
      },
    ]);
    const confirmedAudit = await latestAudit('dev.spec.confirmed', 'AND session_id = $3', [sessionId]);
    expect(confirmedAudit[0].params).toEqual({
      specVersion: 4,
      contentHash: sha256Hex(canonicalJson(TRIP_SPEC)),
      actingRole: 'developer',
    });

    // 同 key 同 body 重放 → 原响应；不新增确认行/审计
    const replay = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': confirmKey },
    );
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(confirmedBody);
    const confCount = await querySystem<{ count: string }>(
      'SELECT count(*) FROM dev_confirmations WHERE session_id = $1',
      [sessionId],
    );
    expect(confCount[0].count).toBe('1');
    const confirmedAudits = await latestAudit('dev.spec.confirmed', 'AND session_id = $3', [sessionId]);
    expect(confirmedAudits).toHaveLength(1);

    // 同 key 不同 body → 409 conflict
    const diffBody = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      { extra: 1 },
      { 'Idempotency-Key': confirmKey },
    );
    expect(diffBody.statusCode).toBe(409);
    expect(diffBody.json()).toMatchObject({ code: 'conflict' });

    // 新 key 再次确认已冻结 → 409 artifact_immutable；GET spec 返回 confirmed
    const again = await send(
      'POST',
      `/api/v1/dev/sessions/${sessionId}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': `w4-${RUN}-confirm-again` },
    );
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ code: 'artifact_immutable' });
    const specGet = await get(`/api/v1/dev/sessions/${sessionId}/spec`, developer);
    expect(specGet.statusCode).toBe(200);
    expect(specGet.json()).toMatchObject({ id: spec4.id, status: 'confirmed', version: 4 });
    const specGetAdmin = await get(`/api/v1/dev/sessions/${sessionId}/spec`, admin);
    expect(specGetAdmin.statusCode).toBe(200);
    expect((await get(`/api/v1/dev/sessions/${sessionId}/spec`, employee)).statusCode).toBe(404);

    // 确认后 PATCH spec / POST messages → 409 invalid_transition；非 DRAFT 消息不再调 LLM
    const svc = app.get(DevSessionsService);
    let postCalls = 0;
    svc.fetchImpl = (async () => {
      postCalls += 1;
      return f17Content({ reply: 'x', spec: null, missingItems: [] });
    }) as typeof fetch;
    const patchAfter = await send('PATCH', `/api/v1/dev/sessions/${sessionId}/spec`, developer, {
      content: TRIP_SPEC,
    });
    expect(patchAfter.statusCode).toBe(409);
    expect(patchAfter.json()).toMatchObject({ code: 'invalid_transition' });
    const msgAfter = await send('POST', `/api/v1/dev/sessions/${sessionId}/messages`, developer, {
      content: '确认后再发',
    });
    expect(msgAfter.statusCode).toBe(409);
    expect(msgAfter.json()).toMatchObject({ code: 'invalid_transition' });
    expect(postCalls).toBe(0);

    // 非属主 confirm → 403 forbidden
    const nonOwnerSession = await createSession(requester, `F17 req ${RUN}`);
    const manualReq = await send('PATCH', `/api/v1/dev/sessions/${nonOwnerSession}/spec`, requester, {
      content: TRIP_SPEC,
    });
    expect(manualReq.statusCode).toBe(200);
    const crossConfirm = await send(
      'POST',
      `/api/v1/dev/sessions/${nonOwnerSession}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': `w4-${RUN}-confirm-cross` },
    );
    expect(crossConfirm.statusCode).toBe(403);
    expect(crossConfirm.json()).toMatchObject({ code: 'forbidden' });
    // requester 确认 → acting_role requester
    const reqConfirm = await send(
      'POST',
      `/api/v1/dev/sessions/${nonOwnerSession}/spec/confirm`,
      requester,
      {},
      { 'Idempotency-Key': `w4-${RUN}-confirm-req` },
    );
    expect(reqConfirm.statusCode, reqConfirm.body).toBe(200);
    const reqConf = await querySystem<{ acting_role: string }>(
      'SELECT acting_role FROM dev_confirmations WHERE session_id = $1',
      [nonOwnerSession],
    );
    expect(reqConf[0].acting_role).toBe('requester');

    // 无草稿会话 confirm → 409 conflict + guard violation
    const noDraftSession = await createSession(developer, `F17 nodraft ${RUN}`);
    const noDraftConfirm = await send(
      'POST',
      `/api/v1/dev/sessions/${noDraftSession}/spec/confirm`,
      developer,
      {},
      { 'Idempotency-Key': `w4-${RUN}-confirm-nodraft` },
    );
    expect(noDraftConfirm.statusCode).toBe(409);
    expect(noDraftConfirm.json()).toMatchObject({ code: 'conflict' });
    const noDraftGuard = await latestAudit('dev.guard.violation', 'AND session_id = $3', [noDraftSession]);
    expect(noDraftGuard[0].params).toMatchObject({ gate: 'G1', reason: 'no_draft_spec' });

    // platform_admin 确认 → acting_role platform_admin（会话由 admin 创建 + 直接插入合法 draft）
    const adminSession = await createSession(admin, `F17 admin ${RUN}`);
    const adminSpecId = randomUUID();
    await querySystem(
      `INSERT INTO module_specs (id, tenant_id, session_id, version, content, status, content_hash, missing_items, created_by, created_at)
       VALUES ($1, $2, $3, 1, $4::jsonb, 'draft', $5, '[]'::jsonb, $6, now())`,
      [adminSpecId, SEED_TENANT_ID, adminSession, JSON.stringify(TRIP_SPEC), sha256Hex(canonicalJson(TRIP_SPEC)), ADMIN_ID],
    );
    await querySystem('UPDATE dev_sessions SET spec_id = $1 WHERE id = $2', [adminSpecId, adminSession]);
    const adminConfirm = await send(
      'POST',
      `/api/v1/dev/sessions/${adminSession}/spec/confirm`,
      admin,
      {},
      { 'Idempotency-Key': `w4-${RUN}-confirm-admin` },
    );
    expect(adminConfirm.statusCode, adminConfirm.body).toBe(200);
    const adminConf = await querySystem<{ acting_role: string }>(
      'SELECT acting_role FROM dev_confirmations WHERE session_id = $1',
      [adminSession],
    );
    expect(adminConf[0].acting_role).toBe('platform_admin');

    // 审计 params 不含 key；全部 model_config 审计仅允许字段
    const modelAudits = await querySystem<{ event_type: string; params: Record<string, unknown> }>(
      "SELECT event_type, params FROM audit_events WHERE tenant_id = $1 AND event_type LIKE 'model_config.%'",
      [SEED_TENANT_ID],
    );
    for (const ev of modelAudits) {
      for (const key of Object.keys(ev.params)) expect(ALLOWED_MODEL_AUDIT_KEYS.has(key), key).toBe(true);
      expect(JSON.stringify(ev.params)).not.toContain('sk-');
      expect(JSON.stringify(ev.params)).not.toContain('v1:');
    }
  });
});
