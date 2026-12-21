/**
 * W3 核心 API 集成测试（真实 Postgres + xingyu_app + RLS）：
 * 门户 route/menu/prepare/execute/cancel、R-7 comment、R-8 admin 只读端点与路径、/api/openapi.json。
 * 运行：REQUIRE_API_TESTS=1 + TEST_DATABASE_URL/MIGRATE_DATABASE_URL（缺前置直接抛错，不 skip）。
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LightMyRequestResponse } from 'fastify';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApp, createFastifyAdapter } from '../src/bootstrap';
import { DEFAULT_DEMO_PASSWORD, SEED_TENANT_ID, USERS, seedDatabase } from '../prisma/seed';
import { ActionsService, ActionToolError, type ActionToolExecutionRequest } from '../src/portal/actions.service';
import { paramsHash, sha256Hex } from '../src/common/canonical-json';

const TEST_URL = process.env.TEST_DATABASE_URL;
const MIGRATOR_URL = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
if (process.env.REQUIRE_API_TESTS === '1' && (!TEST_URL || !MIGRATOR_URL)) {
  throw new Error('REQUIRE_API_TESTS=1 需注入 TEST_DATABASE_URL 与 MIGRATE_DATABASE_URL');
}
const describePg = TEST_URL && MIGRATOR_URL ? describe : describe.skip;

const ADMIN_ID = USERS.find((u) => u.roleKey === 'platform_admin')!.id;
const EMPLOYEE_ID = USERS.find((u) => u.roleKey === 'employee')!.id;
const APPROVER_ID = USERS.find((u) => u.roleKey === 'approver')!.id;
const RUN = randomUUID().slice(0, 8);
const OTHER_TENANT = randomUUID();

interface LoginInfo {
  cookie: string;
  csrf: string;
  body: Record<string, unknown>;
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

describePg('W3 门户 / 管理只读 / OpenAPI（真实 Postgres）', () => {
  let app: NestFastifyApplication;
  let fastify: { inject: (opts: Record<string, unknown>) => Promise<LightMyRequestResponse>; ready: () => Promise<unknown> };
  let adminPool: Pool;
  let fileDir: string;
  let logDir: string;
  let actions: ActionsService;
  let savedExecutor: ActionsService['executor'];
  let savedResolver: ActionsService['targetResolver'];
  let savedNodeEnv: string | undefined;
  const created = {
    capabilities: [] as string[],
    apps: [] as string[],
    deployments: [] as string[],
    sessions: [] as string[],
    todos: [] as string[],
    files: [] as string[],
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
    expect(res.statusCode).toBe(200);
    const cookies = extractCookies(res);
    return {
      cookie: `xingyu_session=${cookies.session}; xingyu_csrf=${cookies.csrf}`,
      csrf: cookies.csrf!,
      body: res.json() as Record<string, unknown>,
    };
  }

  async function get(url: string, who?: LoginInfo): Promise<LightMyRequestResponse> {
    return fastify.inject({ method: 'GET', url, headers: who ? { cookie: who.cookie } : {} });
  }

  async function post(url: string, who: LoginInfo, payload: unknown, extraHeaders: Record<string, string> = {}) {
    return fastify.inject({
      method: 'POST',
      url,
      headers: { cookie: who.cookie, 'x-csrf-token': who.csrf, ...extraHeaders },
      payload,
    });
  }

  async function prepare(approver: LoginInfo, capabilityKey: string, params: Record<string, unknown>) {
    const res = await post('/api/v1/portal/actions/prepare', approver, { capabilityKey, params });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      confirmationId: string;
      capabilityKey: string;
      params: Record<string, unknown>;
      summary: string;
      expiresAt: string;
      status: string;
    };
  }

  async function insertCapability(opts: {
    key: string;
    type: 'page' | 'tool';
    permissionCode: string;
    inputSchema?: Record<string, unknown>;
    aliases?: string[];
    name?: string;
    description?: string;
    stateMachine?: Record<string, unknown>;
    applicationId?: string | null;
    codeVersionId?: string | null;
    status?: 'published' | 'draft' | 'deprecated';
  }): Promise<{ capabilityId: string; versionId: string }> {
    const capabilityId = randomUUID();
    const versionId = randomUUID();
    await querySystem(
      `INSERT INTO capabilities (id, tenant_id, key, type, status, application_id, source, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'deployment', now())`,
      [capabilityId, SEED_TENANT_ID, opts.key, opts.type, opts.status ?? 'published', opts.applicationId ?? null],
    );
    const spec = {
      key: opts.key,
      type: opts.type,
      name: opts.name ?? `测试能力 ${opts.key}`,
      description: opts.description ?? '集成测试能力',
      examples: [],
      aliases: opts.aliases ?? [],
      permissionCode: opts.permissionCode,
      inputSchema: opts.inputSchema ?? { type: 'object', properties: {}, required: [] },
      outputSchema: {},
      binding: opts.type === 'page' ? { route: '/w3/test' } : { toolPath: `/internal/tools/${opts.key}` },
      ...(opts.stateMachine ? { stateMachine: opts.stateMachine } : {}),
    };
    await querySystem(
      `INSERT INTO capability_versions (id, tenant_id, capability_id, version, status, code_version_id, spec)
       VALUES ($1, $2, $3, 1, $4, $5, $6::jsonb)`,
      [versionId, SEED_TENANT_ID, capabilityId, (opts.status ?? 'published') === 'published' ? 'published' : 'draft', opts.codeVersionId ?? null, JSON.stringify(spec)],
    );
    created.capabilities.push(capabilityId);
    return { capabilityId, versionId };
  }

  async function insertDevSession(createdBy: string, opts: { tenantId?: string; title?: string; ageSeconds?: number } = {}) {
    const id = randomUUID();
    await querySystem(
      `INSERT INTO dev_sessions (id, tenant_id, title, state, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, 'DRAFT', $4, now() - ($5 * interval '1 second'), now())`,
      [id, opts.tenantId ?? SEED_TENANT_ID, opts.title ?? `w3 ${RUN}`, createdBy, opts.ageSeconds ?? 0],
    );
    if ((opts.tenantId ?? SEED_TENANT_ID) === SEED_TENANT_ID) created.sessions.push(id);
    return id;
  }

  async function insertApp(opts: {
    tenantId?: string;
    key?: string;
    status?: 'draft' | 'active' | 'offline';
    dbPassword?: string;
    activeDeploymentId?: string | null;
  } = {}) {
    const id = randomUUID();
    const key = opts.key ?? `${RUN}-app-${id.slice(0, 6)}`;
    await querySystem(
      `INSERT INTO applications (id, tenant_id, key, name, status, active_deployment_id, manifest, db_password, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, '{"entry":{"port":3000}}'::jsonb, $7, now())`,
      [id, opts.tenantId ?? SEED_TENANT_ID, key, `W3 App ${key}`, opts.status ?? 'draft', opts.activeDeploymentId ?? null, opts.dbPassword ?? null],
    );
    if ((opts.tenantId ?? SEED_TENANT_ID) === SEED_TENANT_ID) created.apps.push(id);
    return { id, key };
  }

  async function insertDeployment(opts: {
    applicationId: string;
    tenantId?: string;
    logsRef?: string | null;
    status?: 'pending' | 'healthy' | 'failed';
    ageSeconds?: number;
    runtime?: Record<string, unknown> | null;
    codeVersionId?: string;
  }) {
    const id = randomUUID();
    await querySystem(
      `INSERT INTO app_deployments
         (id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, runtime, logs_ref, created_by, created_at)
       VALUES ($1, $2, $3, $4, 'deploy', $5, '0.1.0+sha256.w3', 'ghcr.io/RainManGO/xingyu-app-runtime:w3', $6::jsonb, $7, $8,
               now() - ($9 * interval '1 second'))`,
      [
        id,
        opts.tenantId ?? SEED_TENANT_ID,
        opts.applicationId,
        opts.codeVersionId ?? randomUUID(),
        opts.status ?? 'failed',
        opts.runtime ? JSON.stringify(opts.runtime) : null,
        opts.logsRef ?? null,
        ADMIN_ID,
        opts.ageSeconds ?? 0,
      ],
    );
    if ((opts.tenantId ?? SEED_TENANT_ID) === SEED_TENANT_ID) created.deployments.push(id);
    return id;
  }

  async function paginateAll(url: string, who: LoginInfo): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 20; i += 1) {
      const sep = url.includes('?') ? '&' : '?';
      const full = `${url}${sep}limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const res = await get(full, who);
      expect(res.statusCode, full).toBe(200);
      const body = res.json() as { items: Record<string, unknown>[]; nextCursor: string | null };
      items.push(...body.items);
      cursor = body.nextCursor;
      if (!cursor) break;
    }
    expect(cursor).toBeNull();
    return items;
  }

  beforeAll(async () => {
    adminPool = new Pool({ connectionString: MIGRATOR_URL });
    await seedDatabase(adminPool, { DEMO_SEED: 'true' });
    fileDir = await mkdtemp(path.join(tmpdir(), 'xingyu-w3-files-'));
    logDir = await mkdtemp(path.join(tmpdir(), 'xingyu-w3-logs-'));
    process.env.DATABASE_URL = TEST_URL;
    process.env.FILE_DATA_DIR = fileDir;
    process.env.FILE_STORAGE_DRIVER = 'local';
    process.env.GATEWAY_MASTER_SECRET = 'w3-test-master-secret';
    process.env.LLM_ENABLED = '0';
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;
    savedNodeEnv = process.env.NODE_ENV;

    await querySystem(
      `INSERT INTO tenants (id, name, updated_at) VALUES ($1, 'W3 Other Tenant', now()) ON CONFLICT (id) DO NOTHING`,
      [OTHER_TENANT],
    );

    app = await NestFactory.create<NestFastifyApplication>(AppModule, createFastifyAdapter(), { logger: false });
    configureApp(app);
    await app.init();
    fastify = app.getHttpAdapter().getInstance() as unknown as typeof fastify;
    await fastify.ready();

    actions = app.get(ActionsService);
    savedExecutor = actions.executor;
    savedResolver = actions.targetResolver;
    actions.targetResolver = {
      resolve: async () => ({
        url: `http://stub.local/app/trip-request/internal/tools/test`,
        appKey: 'trip-request',
        deploymentId: randomUUID(),
      }),
    };
  });

  afterEach(async () => {
    actions.executor = savedExecutor;
    actions.targetResolver = {
      resolve: async () => ({
        url: 'http://stub.local/app/trip-request/internal/tools/test',
        appKey: 'trip-request',
        deploymentId: randomUUID(),
      }),
    };
  });

  afterAll(async () => {
    process.env.LLM_ENABLED = '0';
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
    actions && (actions.executor = savedExecutor);
    actions && (actions.targetResolver = savedResolver);
    await app?.close();
    if (adminPool) {
      for (const id of created.deployments) {
        await querySystem('DELETE FROM app_deployments WHERE id = $1', [id]).catch(() => undefined);
      }
      for (const id of created.apps) {
        await querySystem('DELETE FROM app_deployments WHERE application_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM applications WHERE id = $1', [id]).catch(() => undefined);
      }
      for (const id of created.capabilities) {
        await querySystem('DELETE FROM capability_aliases WHERE capability_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM capability_versions WHERE capability_id = $1', [id]).catch(() => undefined);
        await querySystem('DELETE FROM capabilities WHERE id = $1', [id]).catch(() => undefined);
      }
      for (const id of created.todos) await querySystem('DELETE FROM todo_tasks WHERE id = $1', [id]).catch(() => undefined);
      for (const id of created.files) await querySystem('DELETE FROM file_objects WHERE id = $1', [id]).catch(() => undefined);
      for (const id of created.sessions) await querySystem('DELETE FROM dev_sessions WHERE id = $1', [id]).catch(() => undefined);
      // 跨租户夹具清理（other tenant 未进入 created 跟踪列表）
      await querySystem('DELETE FROM app_deployments WHERE tenant_id = $1', [OTHER_TENANT]).catch(() => undefined);
      await querySystem('DELETE FROM applications WHERE tenant_id = $1', [OTHER_TENANT]).catch(() => undefined);
      await querySystem('DELETE FROM dev_sessions WHERE tenant_id = $1', [OTHER_TENANT]).catch(() => undefined);
      await querySystem('DELETE FROM todo_tasks WHERE tenant_id = $1', [OTHER_TENANT]).catch(() => undefined);
      await querySystem('DELETE FROM file_objects WHERE tenant_id = $1', [OTHER_TENANT]).catch(() => undefined);
      await querySystem('DELETE FROM tenants WHERE id = $1', [OTHER_TENANT]).catch(() => undefined);
      await adminPool.end();
    }
    if (fileDir) await rm(fileDir, { recursive: true, force: true });
    if (logDir) await rm(logDir, { recursive: true, force: true });
  });

  // ---------------- 门户 route / menu ----------------

  it('route：别名 page → navigate；空/非法 utterance → 422 validation_failed', async () => {
    const employee = await login('employee@example.local');
    const ok = await post('/api/v1/portal/route', employee, { utterance: '我的出差申请' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({
      type: 'navigate',
      capability: { name: '我的出差申请' },
      route: '/app/trip-request/trips',
    });

    const empty = await post('/api/v1/portal/route', employee, { utterance: '   ' });
    expect(empty.statusCode).toBe(422);
    expect(empty.json()).toMatchObject({ code: 'validation_failed' });
    expect((empty.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'utterance', code: 'min_length' })]),
    );

    const missing = await post('/api/v1/portal/route', employee, {});
    expect(missing.statusCode).toBe(422);
    expect((missing.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'utterance', code: 'required' })]),
    );

    const tooLong = await post('/api/v1/portal/route', employee, { utterance: 'x'.repeat(501) });
    expect(tooLong.statusCode).toBe(422);
    expect((tooLong.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'utterance', code: 'max_length' })]),
    );
  });

  it('route：无候选 → fallback 授权菜单；menu 按权限过滤且 page 带 route / tool 不带 route', async () => {
    const employee = await login('employee@example.local');
    const approver = await login('approver@example.local');

    const fallback = await post('/api/v1/portal/route', employee, { utterance: 'zzzz不存在的需求xyz' });
    expect(fallback.statusCode).toBe(200);
    const fb = fallback.json() as { type: string; menu: Array<{ key: string; name: string; type: string; route?: string }> };
    expect(fb.type).toBe('fallback');
    expect(fb.menu.length).toBeGreaterThan(0);
    for (const item of fb.menu) {
      expect(['我的出差申请', '新建出差申请', '出差申请详情', '撤回出差申请']).toContain(item.name);
      expect(item.key).not.toContain('approve');
      expect(item.key).not.toContain('reject');
    }

    const empMenu = await get('/api/v1/portal/menu', employee);
    expect(empMenu.statusCode).toBe(200);
    const empItems = (empMenu.json() as { items: Array<{ name: string; type: string; route?: string }> }).items;
    expect(empItems.length).toBeGreaterThan(0);
    expect(empItems.length).toBeGreaterThan(0);
    for (const item of empItems) {
      if (item.type === 'page') expect(typeof item.route, item.name).toBe('string');
      else expect(item.route, item.name).toBeUndefined();
    }
    expect(empItems.some((i) => i.name === '待我审批')).toBe(false);

    const appMenu = await get('/api/v1/portal/menu', approver);
    expect(appMenu.statusCode).toBe(200);
    const appItems = (appMenu.json() as { items: Array<{ key: string; name: string; type: string; route?: string }> }).items;
    const approveTool = appItems.find((i) => i.name === '通过出差申请');
    expect(approveTool).toMatchObject({ type: 'tool' });
    expect(approveTool?.route).toBeUndefined();
    expect(appItems.some((i) => i.name === '待我审批' && i.route === '/app/trip-request/trips/pending')).toBe(true);
  });

  it('route：无权已发布能力别名 → denied 通用文案（不泄露 key/name/route/params）；审计记 matched key', async () => {
    const employee = await login('employee@example.local');
    const res = await post('/api/v1/portal/route', employee, { utterance: '待我审批的出差申请' });
    expect(res.statusCode).toBe(200);
    const text = res.body;
    expect(res.json()).toMatchObject({ type: 'denied' });
    expect(text).not.toContain('trip.request.approve.list');
    expect(text).not.toContain('待我审批');
    expect(text).not.toContain('/app/trip-request/trips/pending');
    const audit = await querySystem<{ params: Record<string, unknown>; capability_key: string }>(
      `SELECT params, capability_key FROM audit_events
       WHERE tenant_id = $1 AND event_type = 'portal.route' AND params->>'utterance_hash' = $2
       ORDER BY created_at DESC LIMIT 1`,
      [SEED_TENANT_ID, sha256Hex('待我审批的出差申请')],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].params).toMatchObject({ route_kind: 'denied', chosen_key: 'trip.request.approve.list', degraded: false });
  });

  it('route：tool 别名/词法 → clarify 缺参；带 UUID 完整参数 → confirm_action 确认单 pending/5min/params_hash 与审计（无原文）', async () => {
    const approver = await login('approver@example.local');
    const missing = await post('/api/v1/portal/route', approver, { utterance: '驳回出差申请' });
    expect(missing.statusCode).toBe(200);
    expect(missing.json()).toMatchObject({
      type: 'clarify',
      options: [expect.objectContaining({ capabilityKey: 'trip.request.reject' })],
      missingParams: ['id'],
    });

    const id = randomUUID();
    const raw = `驳回出差申请 ${id}`;
    const before = Date.now();
    const ok = await post('/api/v1/portal/route', approver, { utterance: raw });
    expect(ok.statusCode).toBe(200);
    const body = ok.json() as {
      type: string;
      confirmation?: {
        confirmationId: string;
        capabilityKey: string;
        capabilityName: string;
        params: Record<string, unknown>;
        summary: string;
        expiresAt: string;
        commentRequired: boolean;
      };
    };
    expect(body.type).toBe('confirm_action');
    const conf = body.confirmation!;
    expect(conf.capabilityKey).toBe('trip.request.reject');
    expect(conf.capabilityName).toBe('驳回出差申请');
    expect(conf.params).toEqual({ id });
    expect(conf.commentRequired).toBe(true);
    expect(conf.summary).toContain('驳回出差申请');
    const expires = new Date(conf.expiresAt).getTime();
    expect(expires - before).toBeGreaterThan(4.5 * 60 * 1000);
    expect(expires - before).toBeLessThan(5.5 * 60 * 1000);

    const rows = await querySystem<{ status: string; params_hash: string; params: unknown; summary: string }>(
      'SELECT status::text AS status, params_hash, params, summary FROM action_confirmations WHERE id = $1',
      [conf.confirmationId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('pending');
    expect(rows[0].params).toEqual({ id });
    expect(rows[0].params_hash).toBe(paramsHash({ id }));
    expect(rows[0].summary).toBe(conf.summary);

    const audits = await querySystem<{ params: Record<string, unknown> }>(
      `SELECT params FROM audit_events
       WHERE tenant_id = $1 AND event_type = 'portal.route' AND params->>'utterance_hash' = $2
       ORDER BY created_at DESC`,
      [SEED_TENANT_ID, sha256Hex(raw)],
    );
    expect(audits.length).toBeGreaterThanOrEqual(1);
    const params = audits[0].params;
    expect(params).toMatchObject({
      chosen_key: 'trip.request.reject',
      route_kind: 'confirm_action',
      degraded: false,
      model: 'alias',
      utterance_hash: sha256Hex(raw),
      utterance_length: raw.length,
    });
    expect(params).toHaveProperty('candidate_keys');
    expect(params).toHaveProperty('confidence');
    expect(params).toHaveProperty('model');
    expect(params).toHaveProperty('latency_ms');
    expect(JSON.stringify(params)).not.toContain(raw);
    expect(JSON.stringify(params)).not.toContain(id);
  });

  // ---------------- prepare / cancel ----------------

  it('prepare：合法 200 pending/5min/params_hash/审计；无权限 403；缺参/非法 422 errors[]；不存在/page/draft 404', async () => {
    const approver = await login('approver@example.local');
    const employee = await login('employee@example.local');
    const id = randomUUID();

    const ok = await prepare(approver, 'trip.request.reject', { id });
    expect(ok.status).toBe('pending');
    expect(ok.params).toEqual({ id });
    expect(ok.summary).toContain('驳回出差申请');
    const row = await querySystem<{ params_hash: string; user_id: string; expires_at: Date }>(
      'SELECT params_hash, user_id, expires_at FROM action_confirmations WHERE id = $1',
      [ok.confirmationId],
    );
    expect(row[0].params_hash).toBe(paramsHash({ id }));
    expect(row[0].user_id).toBe(APPROVER_ID);
    expect(row[0].expires_at.getTime() - Date.now()).toBeGreaterThan(4 * 60 * 1000);

    const prepareAudit = await querySystem<{ params: Record<string, unknown> }>(
      `SELECT params FROM audit_events WHERE event_type = 'action.prepare' AND params->>'confirmationId' = $1`,
      [ok.confirmationId],
    );
    expect(prepareAudit).toHaveLength(1);
    expect(prepareAudit[0].params).toMatchObject({
      capabilityKey: 'trip.request.reject',
      paramsHash: paramsHash({ id }),
      actorId: APPROVER_ID,
    });

    const denied = await post('/api/v1/portal/actions/prepare', employee, {
      capabilityKey: 'trip.request.reject',
      params: { id },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ code: 'forbidden' });

    const missing = await post('/api/v1/portal/actions/prepare', approver, {
      capabilityKey: 'trip.request.reject',
      params: {},
    });
    expect(missing.statusCode).toBe(422);
    expect(missing.json()).toMatchObject({ code: 'validation_failed' });
    expect((missing.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'id', code: 'required' })]),
    );

    const invalid = await post('/api/v1/portal/actions/prepare', approver, {
      capabilityKey: 'trip.request.approve',
      params: { id: 'not-uuid' },
    });
    expect(invalid.statusCode).toBe(422);
    expect((invalid.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'id', code: 'format' })]),
    );

    const nonexistent = await post('/api/v1/portal/actions/prepare', approver, {
      capabilityKey: 'no.such.capability',
      params: {},
    });
    expect(nonexistent.statusCode).toBe(404);

    const page = await post('/api/v1/portal/actions/prepare', approver, {
      capabilityKey: 'trip.request.approve.list',
      params: {},
    });
    expect(page.statusCode).toBe(404);

    const draftKey = `w3.${RUN}.draft`;
    await insertCapability({
      key: draftKey,
      type: 'tool',
      permissionCode: 'trip.request.approve',
      status: 'draft',
    });
    const draft = await post('/api/v1/portal/actions/prepare', approver, {
      capabilityKey: draftKey,
      params: {},
    });
    expect(draft.statusCode).toBe(404);
  });

  it('cancel：pending → expired 200 {ok:true}，再次 cancel 幂等 200；used 409；他人/不存在 404；无副作用', async () => {
    const approver = await login('approver@example.local');
    const employee = await login('employee@example.local');
    const id = randomUUID();
    const conf = await prepare(approver, 'trip.request.approve', { id });

    const notMine = await post(`/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, employee, {});
    expect(notMine.statusCode).toBe(404);
    expect(notMine.json()).toMatchObject({ code: 'not_found' });

    const missing = await post(`/api/v1/portal/actions/confirmations/${randomUUID()}/cancel`, approver, {});
    expect(missing.statusCode).toBe(404);

    const cancel = await post(`/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, approver, {});
    expect(cancel.statusCode).toBe(200);
    expect(cancel.json()).toEqual({ ok: true });
    const after = await querySystem<{ status: string }>(
      'SELECT status::text AS status FROM action_confirmations WHERE id = $1',
      [conf.confirmationId],
    );
    expect(after[0].status).toBe('expired');

    const cancelAgain = await post(`/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, approver, {});
    expect(cancelAgain.statusCode).toBe(200);
    expect(cancelAgain.json()).toEqual({ ok: true });

    const used = await prepare(approver, 'trip.request.approve', { id });
    await querySystem("UPDATE action_confirmations SET status = 'used', used_at = now() WHERE id = $1", [used.confirmationId]);
    const cancelUsed = await post(`/api/v1/portal/actions/confirmations/${used.confirmationId}/cancel`, approver, {});
    expect(cancelUsed.statusCode).toBe(409);
    expect(cancelUsed.json()).toMatchObject({ code: 'invalid_transition' });

    const audit = await querySystem<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_events WHERE params->>'confirmationId' = $1 AND event_type NOT IN ('action.prepare')`,
      [conf.confirmationId],
    );
    expect(audit[0].count).toBe('0');
  });

  // ---------------- execute（C7 / R-7 / 幂等 / 失败路径） ----------------

  it('execute：缺/非法 Idempotency-Key → 422；同 key 同 body 重放不重复执行；同 key 异 body 409；确认单 used+audit+idempotency', async () => {
    const approver = await login('approver@example.local');
    const id = randomUUID();
    const conf = await prepare(approver, 'trip.request.approve', { id });

    const noKey = await post('/api/v1/portal/actions/execute', approver, { confirmationId: conf.confirmationId });
    expect(noKey.statusCode).toBe(422);
    expect(noKey.json()).toMatchObject({ code: 'validation_failed' });
    expect((noKey.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'Idempotency-Key', code: 'required' })]),
    );

    const badKey = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': 'bad key!' },
    );
    expect(badKey.statusCode).toBe(422);
    expect((badKey.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'Idempotency-Key', code: 'format' })]),
    );

    const calls: ActionToolExecutionRequest[] = [];
    actions.executor = {
      execute: async (req) => {
        calls.push(req);
        return { ok: true, result: { id, status: 'APPROVED' } };
      },
    };
    const key = `w3-${RUN}-exec-1`;
    const body = { confirmationId: conf.confirmationId, comment: '同意' };
    const first = await post('/api/v1/portal/actions/execute', approver, body, { 'Idempotency-Key': key });
    expect(first.statusCode).toBe(200);
    const firstBody = first.json() as { ok: boolean; result?: Record<string, unknown>; auditId: string };
    expect(firstBody).toMatchObject({ ok: true, result: { id, status: 'APPROVED' } });
    expect(firstBody.auditId).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      capabilityKey: 'trip.request.approve',
      confirmationId: conf.confirmationId,
      userId: APPROVER_ID,
      tenantId: SEED_TENANT_ID,
      params: { id, approvalComment: '同意' },
    });

    const confRow = await querySystem<{ status: string; used_at: Date | null }>(
      'SELECT status::text AS status, used_at FROM action_confirmations WHERE id = $1',
      [conf.confirmationId],
    );
    expect(confRow[0].status).toBe('used');
    expect(confRow[0].used_at).toBeTruthy();

    const audit = await querySystem<{ id: string; params: Record<string, unknown>; capability_key: string }>(
      'SELECT id, params, capability_key FROM audit_events WHERE id = $1',
      [firstBody.auditId],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ capability_key: 'trip.request.approve' });
    expect(audit[0].params).toMatchObject({
      confirmationId: conf.confirmationId,
      capabilityKey: 'trip.request.approve',
      commentProvided: true,
      actorId: APPROVER_ID,
    });
    expect(JSON.stringify(audit[0].params)).not.toContain('同意');

    const idem = await querySystem<{ response_status: number | null; response_body: unknown }>(
      'SELECT response_status, response_body FROM idempotency_keys WHERE tenant_id = $1 AND key = $2',
      [SEED_TENANT_ID, key],
    );
    expect(idem[0].response_status).toBe(200);
    expect(idem[0].response_body).toEqual(firstBody);

    const replay = await post('/api/v1/portal/actions/execute', approver, body, { 'Idempotency-Key': key });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(firstBody);
    expect(calls).toHaveLength(1);

    const conflict = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId, comment: '不同意' },
      { 'Idempotency-Key': key },
    );
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ code: 'conflict' });

    const usedAgain = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': `w3-${RUN}-exec-2` },
    );
    expect(usedAgain.statusCode).toBe(409);
    expect(usedAgain.json()).toMatchObject({ code: 'invalid_transition' });
    expect(calls).toHaveLength(1);
  });

  it('execute：他人确认单 404；过期/取消/used 拒绝；过期 pending 落 expired；hash_mismatch；不接受 body 覆盖参数', async () => {
    const approver = await login('approver@example.local');
    const employee = await login('employee@example.local');
    const id = randomUUID();
    const conf = await prepare(approver, 'trip.request.approve', { id });

    const calls: ActionToolExecutionRequest[] = [];
    actions.executor = {
      execute: async (req) => {
        calls.push(req);
        return { ok: true };
      },
    };

    const other = await post(
      '/api/v1/portal/actions/execute',
      employee,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': `w3-${RUN}-other` },
    );
    expect(other.statusCode).toBe(404);
    expect(other.json()).toMatchObject({ code: 'not_found' });

    const override = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId, params: { id: randomUUID() } },
      { 'Idempotency-Key': `w3-${RUN}-override` },
    );
    expect(override.statusCode).toBe(422);
    expect(override.json()).toMatchObject({ code: 'validation_failed' });

    const expiredId = randomUUID();
    await querySystem(
      `INSERT INTO action_confirmations
         (id, tenant_id, user_id, capability_key, params_hash, params, summary, status, expires_at, created_at)
       VALUES ($1, $2, $3, 'trip.request.approve', $4, '{"id":"x"}'::jsonb, '过期单', 'pending',
               now() - interval '1 minute', now() - interval '6 minutes')`,
      [expiredId, SEED_TENANT_ID, APPROVER_ID, paramsHash({ id: 'x' })],
    );
    const expiredRes = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: expiredId },
      { 'Idempotency-Key': `w3-${RUN}-expired` },
    );
    expect(expiredRes.statusCode).toBe(409);
    expect(expiredRes.json()).toMatchObject({ code: 'invalid_transition' });
    const expiredRow = await querySystem<{ status: string }>(
      'SELECT status::text AS status FROM action_confirmations WHERE id = $1',
      [expiredId],
    );
    expect(expiredRow[0].status).toBe('expired');

    const canceled = await prepare(approver, 'trip.request.approve', { id });
    await post(`/api/v1/portal/actions/confirmations/${canceled.confirmationId}/cancel`, approver, {});
    const canceledRes = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: canceled.confirmationId },
      { 'Idempotency-Key': `w3-${RUN}-canceled` },
    );
    expect(canceledRes.statusCode).toBe(409);
    expect(canceledRes.json()).toMatchObject({ code: 'invalid_transition' });

    await querySystem(
      `UPDATE action_confirmations SET params = '{"id":"${randomUUID()}"}'::jsonb WHERE id = $1`,
      [conf.confirmationId],
    );
    const hashRes = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': `w3-${RUN}-hash` },
    );
    expect(hashRes.statusCode).toBe(409);
    expect(hashRes.json()).toMatchObject({ code: 'hash_mismatch' });
    expect(calls).toHaveLength(0);
  });

  it('execute：外部业务失败/超时/不可达不消耗确认单、不留成功幂等；错误码映射；同一 key 可重试成功', async () => {
    const approver = await login('approver@example.local');
    const id = randomUUID();
    const conf = await prepare(approver, 'trip.request.approve', { id });
    const key = `w3-${RUN}-fail`;

    actions.executor = {
      execute: async () => {
        throw new ActionToolError('validation_failed', '该申请已被审批');
      },
    };
    const bizFail = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': key },
    );
    expect(bizFail.statusCode).toBe(422);
    expect(bizFail.json()).toMatchObject({ code: 'validation_failed', detail: '该申请已被审批' });
    const stillPending = await querySystem<{ status: string }>(
      'SELECT status::text AS status FROM action_confirmations WHERE id = $1',
      [conf.confirmationId],
    );
    expect(stillPending[0].status).toBe('pending');
    const idemAfterFail = await querySystem(
      'SELECT key FROM idempotency_keys WHERE tenant_id = $1 AND key = $2',
      [SEED_TENANT_ID, key],
    );
    expect(idemAfterFail).toHaveLength(0);

    actions.executor = {
      execute: async () => {
        throw new ActionToolError('app_unavailable', '应用执行超时，请稍后核对结果后再试');
      },
    };
    const timeoutRes = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': key },
    );
    expect(timeoutRes.statusCode).toBe(503);
    expect(timeoutRes.json()).toMatchObject({ code: 'app_unavailable' });

    let calls = 0;
    actions.executor = {
      execute: async () => {
        calls += 1;
        return { ok: true, result: { status: 'APPROVED' } };
      },
    };
    const okRes = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': key },
    );
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json()).toMatchObject({ ok: true, result: { status: 'APPROVED' } });
    expect(calls).toBe(1);
    const noAudit = await querySystem<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_events WHERE event_type = 'action.execute' AND params->>'confirmationId' = $1`,
      [conf.confirmationId],
    );
    expect(noAudit[0].count).toBe('1');
  });

  it('R-7 comment：stateMachine 映射 commentField、commentRequired 缺参 422 不消耗、非必填可选、params_hash 不含 comment、同 key 异 comment 409', async () => {
    const approver = await login('approver@example.local');
    const id = randomUUID();
    const toolKey = `w3.${RUN}.reject`;
    await insertCapability({
      key: toolKey,
      type: 'tool',
      permissionCode: 'trip.request.reject',
      name: 'R7 驳回',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', format: 'uuid' } },
        required: ['id'],
      },
      stateMachine: {
        transitions: [
          { action: 'reject', permission: 'trip.request.reject', commentField: 'reason', commentRequired: true },
        ],
      },
    });
    const smuggled = await post('/api/v1/portal/actions/prepare', approver, {
      capabilityKey: toolKey,
      params: { id, reason: '客户端预填意见' },
    });
    expect(smuggled.statusCode).toBe(422);
    expect(smuggled.json()).toMatchObject({ code: 'validation_failed' });
    expect((smuggled.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'commentField', code: 'invalid' })]),
    );

    const conf = await prepare(approver, toolKey, { id });
    expect(conf.params).toEqual({ id });

    const calls: ActionToolExecutionRequest[] = [];
    actions.executor = {
      execute: async (req) => {
        calls.push(req);
        return { ok: true, result: { done: true } };
      },
    };

    const noComment = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': `w3-${RUN}-r7-a` },
    );
    expect(noComment.statusCode).toBe(422);
    expect(noComment.json()).toMatchObject({ code: 'validation_failed' });
    expect((noComment.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'comment', code: 'required' })]),
    );
    expect(calls).toHaveLength(0);
    const pending = await querySystem<{ status: string }>(
      'SELECT status::text AS status FROM action_confirmations WHERE id = $1',
      [conf.confirmationId],
    );
    expect(pending[0].status).toBe('pending');

    const blank = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId, comment: '   ' },
      { 'Idempotency-Key': `w3-${RUN}-r7-b` },
    );
    expect(blank.statusCode).toBe(422);
    expect((blank.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'comment', code: 'required' })]),
    );

    const overlong = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId, comment: '字'.repeat(501) },
      { 'Idempotency-Key': `w3-${RUN}-r7-c` },
    );
    expect(overlong.statusCode).toBe(422);
    expect((overlong.json() as { errors: Array<{ field: string; code: string }> }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'comment', code: 'max_length' })]),
    );

    const key = `w3-${RUN}-r7-ok`;
    const okRes = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId, comment: '  资料不全  ' },
      { 'Idempotency-Key': key },
    );
    expect(okRes.statusCode).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].params).toEqual({ id, reason: '资料不全' });
    expect(calls[0].params).not.toHaveProperty('comment');
    expect(calls[0].params).not.toHaveProperty('approvalComment');
    const confRow = await querySystem<{ params_hash: string }>(
      'SELECT params_hash FROM action_confirmations WHERE id = $1',
      [conf.confirmationId],
    );
    expect(confRow[0].params_hash).toBe(paramsHash({ id }));

    const conflict = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId, comment: '不同意见' },
      { 'Idempotency-Key': key },
    );
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ code: 'conflict' });

    // 非必填 comment：approve 无 comment 也可以执行，且没有 commentField 的能力忽略 comment
    const approveConf = await prepare(approver, 'trip.request.approve', { id });
    const noCommentOk = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: approveConf.confirmationId, comment: '可选意见' },
      { 'Idempotency-Key': `w3-${RUN}-r7-approve` },
    );
    expect(noCommentOk.statusCode).toBe(200);
    expect(calls[1].params).toEqual({ id, approvalComment: '可选意见' });

    const approveNoCommentConf = await prepare(approver, 'trip.request.approve', { id });
    const withoutComment = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: approveNoCommentConf.confirmationId },
      { 'Idempotency-Key': `w3-${RUN}-r7-approve-nocomment` },
    );
    expect(withoutComment.statusCode).toBe(200);
    expect(calls[2].params).toEqual({ id });
    expect(calls[2].params).not.toHaveProperty('approvalComment');
    const storedNoComment = await querySystem<{ params: Record<string, unknown> }>(
      'SELECT params FROM action_confirmations WHERE id = $1',
      [approveNoCommentConf.confirmationId],
    );
    expect(storedNoComment[0].params).toEqual({ id });
  });

  it('R-7 ModuleSpec 元数据：无 spec.stateMachine 时经 codeVersionId → module_specs.content.stateMachine 解析 commentField', async () => {
    const approver = await login('approver@example.local');
    const sessionId = await insertDevSession(APPROVER_ID, { title: `module-spec-${RUN}` });
    await querySystem(
      `INSERT INTO module_specs (id, tenant_id, session_id, version, content, status, content_hash, created_by, confirmed_by, confirmed_at)
       VALUES ($1, $2, $3, 1, $4::jsonb, 'confirmed', 'h', $5, $5, now())`,
      [
        randomUUID(),
        SEED_TENANT_ID,
        sessionId,
        JSON.stringify({
          stateMachine: {
            transitions: [
              { action: 'reject', permission: 'trip.request.reject', commentField: 'moduleReason', commentRequired: true },
            ],
          },
        }),
        APPROVER_ID,
      ],
    );
    const codeVersionId = randomUUID();
    await querySystem(
      `INSERT INTO code_versions
         (id, tenant_id, session_id, plan_id, plan_version, version, template_version, source, content_hash, artifacts, status, created_by)
       VALUES ($1, $2, $3, $4, 1, 1, '0.1.0+sha256.w3', 'generated', 'h', '{}'::jsonb, 'generated', $5)`,
      [codeVersionId, SEED_TENANT_ID, sessionId, randomUUID(), APPROVER_ID],
    );
    const toolKey = `w3.${RUN}.module.reject`;
    await insertCapability({
      key: toolKey,
      type: 'tool',
      permissionCode: 'trip.request.reject',
      name: 'ModuleSpec 驳回',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', format: 'uuid' } },
        required: ['id'],
      },
      codeVersionId,
    });
    const id = randomUUID();
    const conf = await prepare(approver, toolKey, { id });
    const calls: ActionToolExecutionRequest[] = [];
    actions.executor = {
      execute: async (req) => {
        calls.push(req);
        return { ok: true };
      },
    };
    const noComment = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId },
      { 'Idempotency-Key': `w3-${RUN}-mod-a` },
    );
    expect(noComment.statusCode).toBe(422);
    const ok = await post(
      '/api/v1/portal/actions/execute',
      approver,
      { confirmationId: conf.confirmationId, comment: '需补充材料' },
      { 'Idempotency-Key': `w3-${RUN}-mod-b` },
    );
    expect(ok.statusCode).toBe(200);
    expect(calls[0].params).toEqual({ id, moduleReason: '需补充材料' });
  });

  // ---------------- R-8 管理只读端点 ----------------

  it('admin：未登录 401；无权限 403；旧审计路径 404；新 /admin/audit/events 过滤 actorId/eventType 并脱敏', async () => {
    const employee = await login('employee@example.local');
    const admin = await login('admin@example.local');
    for (const url of [
      '/api/v1/admin/users',
      '/api/v1/admin/roles',
      '/api/v1/admin/permissions',
      '/api/v1/admin/capabilities',
      '/api/v1/admin/audit/events',
      '/api/v1/admin/dev/sessions',
      '/api/v1/apps',
    ]) {
      const unauth = await get(url);
      expect(unauth.statusCode, url).toBe(401);
      const forbidden = await get(url, employee);
      expect(forbidden.statusCode, url).toBe(403);
      expect(forbidden.json()).toMatchObject({ code: 'forbidden' });
    }
    const oldPath = await get('/api/v1/admin/audit-events', admin);
    expect(oldPath.statusCode).toBe(404);

    const auditId = randomUUID();
    const auditEventType = `w3.test.audit.${RUN}`;
    await querySystem(
      `INSERT INTO audit_events (id, tenant_id, event_type, params, result, created_at)
       VALUES ($1, $2, $4, $3::jsonb, 'success', now())`,
      [auditId, SEED_TENANT_ID, JSON.stringify({ actorId: APPROVER_ID, password: 'secret', nested: { token: 'tok' }, note: 'Bearer abc' }), auditEventType],
    );
    const res = await get(
      `/api/v1/admin/audit/events?eventType=${auditEventType}&actorId=${APPROVER_ID}&limit=10`,
      admin,
    );
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: Array<Record<string, unknown>>; nextCursor: string | null };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ id: auditId, eventType: auditEventType, actorId: APPROVER_ID });
    expect(body.items[0].params).toMatchObject({
      password: '[REDACTED]',
      nested: { token: '[REDACTED]' },
      note: 'Bearer [REDACTED]',
    });
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(JSON.stringify(body)).not.toContain('Bearer abc');

    const adminAudit = await get(`/api/v1/admin/audit/events?eventType=portal.route&actorId=${APPROVER_ID}`, admin);
    expect(adminAudit.statusCode).toBe(200);
    const rows = (adminAudit.json() as { items: Array<Record<string, unknown>> }).items;
    expect(rows.some((r) => r.actorId === APPROVER_ID)).toBe(true);
  });

  it('admin：users/roles/permissions/capabilities DTO 字段与分页两页无重复遗漏；无密码/内部字段', async () => {
    const admin = await login('admin@example.local');
    const users = await paginateAll('/api/v1/admin/users', admin);
    const u = users.find((x) => x.id === ADMIN_ID);
    expect(u).toMatchObject({ id: ADMIN_ID, departmentName: '市场部', status: 'active' });
    expect(Array.isArray(u?.roles)).toBe(true);
    expect(JSON.stringify(users)).not.toContain('password');

    const roles = await paginateAll('/api/v1/admin/roles', admin);
    expect(roles.some((r) => r.key === 'platform_admin' && Array.isArray(r.permissions) && (r.permissions as string[]).includes('platform.identity.manage'))).toBe(true);

    const perms = await paginateAll('/api/v1/admin/permissions', admin);
    expect(perms.length).toBeGreaterThanOrEqual(24);
    expect(perms.some((p) => p.code === 'platform.audit.read')).toBe(true);

    const caps = await paginateAll('/api/v1/admin/capabilities', admin);
    const reject = caps.find((c) => c.key === 'trip.request.reject');
    expect(reject).toMatchObject({
      key: 'trip.request.reject',
      name: '驳回出差申请',
      type: 'tool',
      permissionCode: 'trip.request.reject',
      status: 'published',
    });
    expect(JSON.stringify(caps)).not.toContain('inputSchema');
    expect(JSON.stringify(caps)).not.toContain('binding');
    expect(JSON.stringify(caps)).not.toContain('db_password');

    for (const [url, items] of [
      ['/api/v1/admin/users', users],
      ['/api/v1/admin/roles', roles],
      ['/api/v1/admin/permissions', perms],
      ['/api/v1/admin/capabilities', caps],
    ] as const) {
      expect(new Set(items.map((i) => i.id)).size, url).toBe(items.length);
    }
  });

  it('admin：todos 仅本人且权限丢失按类型隐藏；files 仅可访问对象；登录即可访问', async () => {
    const employee = await login('employee@example.local');
    const admin = await login('admin@example.local');
    const refId = randomUUID();
    const mkTodo = async (userId: string, type: string, title: string, status = 'open') => {
      const id = randomUUID();
      await querySystem(
        `INSERT INTO todo_tasks (id, tenant_id, user_id, type, ref_type, ref_id, title, source, status, created_at)
         VALUES ($1, $2, $3, $4, 'trip_request', $5, $6, 'w3', $7, now())`,
        [id, SEED_TENANT_ID, userId, type, refId, title, status],
      );
      created.todos.push(id);
      return id;
    };
    const empHidden = await mkTodo(EMPLOYEE_ID, 'trip_approval', '员工无权审批待办');
    const empVisible = await mkTodo(EMPLOYEE_ID, 'confirmation_reassigned', '员工可见待办');
    const adminTodo = await mkTodo(ADMIN_ID, 'trip_approval', '管理员待办');
    const otherStatus = await mkTodo(ADMIN_ID, 'confirmation_reassigned', '已完成待办', 'done');
    void otherStatus;

    const empRes = await get('/api/v1/admin/todos', employee);
    expect(empRes.statusCode).toBe(200);
    const empItems = (empRes.json() as { items: Array<{ id: string }> }).items.map((i) => i.id);
    expect(empItems).toContain(empVisible);
    expect(empItems).not.toContain(empHidden);
    expect(empItems).not.toContain(adminTodo);

    const empOpen = await get('/api/v1/admin/todos?status=open', employee);
    expect((empOpen.json() as { items: Array<{ id: string }> }).items.every((i) => i.id !== adminTodo)).toBe(true);

    const adminRes = await get('/api/v1/admin/todos?limit=100', admin);
    const adminItems = (adminRes.json() as { items: Array<{ id: string; status: string }> }).items;
    expect(adminItems.some((i) => i.id === adminTodo)).toBe(true);
    expect(adminItems.some((i) => i.id === empVisible)).toBe(false);

    const mkFile = async (opts: { uploadedBy: string; refType?: string | null; refId?: string | null }) => {
      const id = randomUUID();
      const rootId = randomUUID();
      await querySystem(
        `INSERT INTO file_objects
           (id, tenant_id, root_id, storage_key, storage_backend, name, mime, size, version, ref_type, ref_id, uploaded_by, status, created_at)
         VALUES ($1, $2, $3, $4, 'local', $5, 'text/plain', 4, 1, $6, $7, $8, 'active', now())`,
        [id, SEED_TENANT_ID, rootId, `${SEED_TENANT_ID}/${rootId}/1`, `f-${id}.txt`, opts.refType ?? null, opts.refId ?? null, opts.uploadedBy],
      );
      created.files.push(id);
      return id;
    };
    const empPrivateFile = await mkFile({ uploadedBy: EMPLOYEE_ID });
    const adminPrivateFile = await mkFile({ uploadedBy: ADMIN_ID });
    const tripFile = await mkFile({ uploadedBy: ADMIN_ID, refType: 'trip_request', refId: randomUUID() });
    const devFile = await mkFile({ uploadedBy: EMPLOYEE_ID, refType: 'dev_session', refId: randomUUID() });

    const empFiles = await get('/api/v1/admin/files?limit=100', employee);
    expect(empFiles.statusCode).toBe(200);
    const empFileIds = (empFiles.json() as { items: Array<{ id: string }> }).items.map((i) => i.id);
    expect(empFileIds).toContain(empPrivateFile);
    expect(empFileIds).toContain(tripFile);
    expect(empFileIds).not.toContain(adminPrivateFile);
    expect(empFileIds).not.toContain(devFile);

    const adminFiles = await get('/api/v1/admin/files?limit=100', admin);
    const adminFileIds = (adminFiles.json() as { items: Array<{ id: string }> }).items.map((i) => i.id);
    expect(adminFileIds).toContain(adminPrivateFile);
    expect(adminFileIds).toContain(empPrivateFile);
  });

  it('R-8 admin/dev/sessions：只读全租户（platform.audit.read）、跨租户不可见；与 /dev/sessions 语义不混用', async () => {
    const admin = await login('admin@example.local');
    const employee = await login('employee@example.local');
    const adminSession = await insertDevSession(ADMIN_ID, { title: `admin-s-${RUN}` });
    const employeeSession = await insertDevSession(EMPLOYEE_ID, { title: `emp-s-${RUN}`, ageSeconds: 10 });
    const otherSession = await insertDevSession(ADMIN_ID, { tenantId: OTHER_TENANT, title: `other-s-${RUN}` });

    const res = await get('/api/v1/admin/dev/sessions?limit=100', admin);
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: Array<Record<string, unknown>>; nextCursor: string | null };
    const ids = body.items.map((i) => i.id);
    expect(ids).toContain(adminSession);
    expect(ids).toContain(employeeSession);
    expect(ids).not.toContain(otherSession);
    const empItem = body.items.find((i) => i.id === employeeSession);
    expect(empItem).toMatchObject({ id: employeeSession, createdBy: EMPLOYEE_ID, state: 'DRAFT', title: `emp-s-${RUN}` });

    const existing = await get('/api/v1/dev/sessions?limit=100', admin);
    expect(existing.statusCode).toBe(200);
    const existingIds = (existing.json() as { items: Array<{ id: string }> }).items.map((i) => i.id);
    expect(existingIds).toContain(adminSession);
    expect(existingIds).not.toContain(employeeSession);

    const denied = await get('/api/v1/admin/dev/sessions', employee);
    expect(denied.statusCode).toBe(403);
  });

  it('apps / deployments / logs：Page 分页、创建时间倒序、无 db_password、404、跨租户不可见、日志脱敏与缺失/截断', async () => {
    const admin = await login('admin@example.local');
    const employee = await login('employee@example.local');
    const app = await insertApp({ status: 'active', dbPassword: 'dummy' });
    const depOld = await insertDeployment({ applicationId: app.id, logsRef: null, ageSeconds: 100 });
    const logFile = path.join(logDir, `dep-${RUN}.log`);
    await writeFile(
      logFile,
      [
        'start ok',
        'db postgresql://user:SecretInUri@db:5432/app',
        'password=dummy',
        'GATEWAY_MASTER_SECRET=topsecret',
        'done',
      ].join('\n') + '\n',
      'utf8',
    );
    const depNew = await insertDeployment({ applicationId: app.id, logsRef: logFile, status: 'healthy', ageSeconds: 10 });
    const otherApp = await insertApp({ tenantId: OTHER_TENANT, status: 'active' });
    const otherDep = await insertDeployment({ applicationId: otherApp.id, tenantId: OTHER_TENANT, logsRef: logFile });
    const missingLogDep = await insertDeployment({
      applicationId: app.id,
      logsRef: path.join(logDir, 'does-not-exist.log'),
    });

    const appsRes = await get('/api/v1/apps?limit=100', admin);
    expect(appsRes.statusCode).toBe(200);
    const apps = appsRes.json() as { items: Array<Record<string, unknown>>; nextCursor: string | null };
    expect(apps.items.some((a) => a.key === app.key && a.status === 'active')).toBe(true);
    expect(apps.items.some((a) => a.key === otherApp.key)).toBe(false);
    expect(JSON.stringify(apps)).not.toContain('dummy');
    expect(JSON.stringify(apps)).not.toContain('db_password');
    expect(JSON.stringify(apps)).not.toContain('DbPassword');

    const detail = await get(`/api/v1/apps/${app.key}`, admin);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({ id: app.id, key: app.key, status: 'active' });
    expect(JSON.stringify(detail.json())).not.toContain('dummy');
    expect((await get(`/api/v1/apps/no-such-${RUN}`, admin)).statusCode).toBe(404);
    expect((await get(`/api/v1/apps/${otherApp.key}`, admin)).statusCode).toBe(404);

    const deps = await get(`/api/v1/apps/${app.key}/deployments?limit=100`, admin);
    expect(deps.statusCode).toBe(200);
    const depBody = deps.json() as { items: Array<{ id: string }> };
    expect(depBody.items.map((d) => d.id)).toEqual([missingLogDep, depNew, depOld]);
    expect(JSON.stringify(depBody)).not.toContain('dummy');
    const pagedDeps = await get(`/api/v1/apps/${app.key}/deployments?limit=1`, admin);
    expect((pagedDeps.json() as { nextCursor: string | null }).nextCursor).toBeTruthy();
    expect((await get(`/api/v1/apps/no-such-${RUN}/deployments`, admin)).statusCode).toBe(404);
    expect((await get(`/api/v1/apps/${otherApp.key}/deployments`, admin)).statusCode).toBe(404);

    const logs = await get(`/api/v1/app-deployments/${depNew}`, admin);
    expect(logs.statusCode).toBe(200);
    const logBody = logs.json() as { deploymentId: string; items: string[]; truncated: boolean };
    expect(logBody.deploymentId).toBe(depNew);
    expect(logBody.truncated).toBe(false);
    expect(logBody.items).toHaveLength(5);
    expect(logBody.items[0]).toBe('start ok');
    expect(JSON.stringify(logBody)).not.toContain('dummy');
    expect(JSON.stringify(logBody)).not.toContain('SecretInUri');
    expect(JSON.stringify(logBody)).not.toContain('topsecret');
    expect(JSON.stringify(logBody)).toContain('[REDACTED]');

    // 兼容别名
    const aliasLogs = await get(`/api/v1/apps/${app.key}/deployments/${depNew}/logs`, admin);
    expect(aliasLogs.statusCode).toBe(200);
    expect(aliasLogs.json()).toEqual(logBody);

    // 无 logs_ref / 文件缺失 → 200 空日志
    const emptyDep = await insertDeployment({ applicationId: app.id, logsRef: null });
    expect((await get(`/api/v1/app-deployments/${emptyDep}`, admin)).json()).toEqual({
      deploymentId: emptyDep,
      items: [],
      truncated: false,
    });
    expect((await get(`/api/v1/app-deployments/${missingLogDep}`, admin)).json()).toEqual({
      deploymentId: missingLogDep,
      items: [],
      truncated: false,
    });

    // 截断
    const bigFile = path.join(logDir, `big-${RUN}.log`);
    await writeFile(bigFile, 'a'.repeat(1024 * 1024 + 10), 'utf8');
    const bigDep = await insertDeployment({ applicationId: app.id, logsRef: bigFile });
    const bigRes = await get(`/api/v1/app-deployments/${bigDep}`, admin);
    expect(bigRes.statusCode).toBe(200);
    expect((bigRes.json() as { truncated: boolean }).truncated).toBe(true);

    // 404 / 跨租户 / 权限 / 未登录
    expect((await get(`/api/v1/app-deployments/${otherDep}`, admin)).statusCode).toBe(404);
    expect((await get(`/api/v1/app-deployments/no-such`, admin)).statusCode).toBe(404);
    expect((await get(`/api/v1/apps/${app.key}/deployments/${otherDep}/logs`, admin)).statusCode).toBe(404);
    expect((await get(`/api/v1/app-deployments/${depNew}`, employee)).statusCode).toBe(403);
    expect((await get(`/api/v1/app-deployments/${depNew}`)).statusCode).toBe(401);
  });

  it('所有列表端点 Page 分页（limit=2 逐页游标）无重复/遗漏且 nextCursor 收尾为 null', async () => {
    const admin = await login('admin@example.local');
    const app = await insertApp();
    await insertDeployment({ applicationId: app.id, ageSeconds: 2 });
    await insertDeployment({ applicationId: app.id, ageSeconds: 1 });
    const auditId = randomUUID();
    await querySystem(
      `INSERT INTO audit_events (id, tenant_id, event_type, params, result, created_at)
       VALUES ($1, $2, 'w3.test.page', $3::jsonb, 'success', now())`,
      [auditId, SEED_TENANT_ID, JSON.stringify({ actorId: ADMIN_ID })],
    );

    const urls = [
      '/api/v1/admin/users',
      '/api/v1/admin/roles',
      '/api/v1/admin/permissions',
      '/api/v1/admin/capabilities',
      '/api/v1/admin/audit/events?eventType=w3.test.page',
      '/api/v1/admin/dev/sessions',
      '/api/v1/admin/todos',
      '/api/v1/admin/files',
      '/api/v1/apps',
      `/api/v1/apps/${app.key}/deployments`,
    ];
    for (const url of urls) {
      const items = await paginateAll(url, admin);
      const ids = items.map((i) => i.id);
      expect(new Set(ids).size, url).toBe(ids.length);
    }
    const invalidLimit = await get('/api/v1/admin/users?limit=0', admin);
    expect(invalidLimit.statusCode).toBe(422);
    expect(invalidLimit.json()).toMatchObject({ code: 'validation_failed' });
    const badCursor = await get('/api/v1/admin/users?cursor=bad', admin);
    expect(badCursor.statusCode).toBe(422);
  });

  it('门户限流：route/execute 分别每用户滑窗，第 N+1 次 429 rate_limited（鉴权后、业务前）', async () => {
    const prevRoute = process.env.PORTAL_RATE_LIMIT_PER_MIN;
    const prevAction = process.env.PORTAL_ACTION_RATE_LIMIT_PER_MIN;
    process.env.PORTAL_RATE_LIMIT_PER_MIN = '2';
    process.env.PORTAL_ACTION_RATE_LIMIT_PER_MIN = '2';
    try {
      const admin = await login('admin@example.local');
      for (let i = 0; i < 2; i += 1) {
        const ok = await post('/api/v1/portal/route', admin, { utterance: '我的出差申请' });
        expect(ok.statusCode, `route #${i + 1}`).toBe(200);
      }
      const routeLimited = await post('/api/v1/portal/route', admin, { utterance: '我的出差申请' });
      expect(routeLimited.statusCode).toBe(429);
      expect(routeLimited.headers['content-type']).toContain('application/problem+json');
      expect(routeLimited.json()).toMatchObject({ status: 429, code: 'rate_limited' });

      // execute 独立桶：前 2 次进入业务校验（缺 Idempotency-Key → 422），第 3 次在业务前被 429 拦截。
      for (let i = 0; i < 2; i += 1) {
        const bad = await post('/api/v1/portal/actions/execute', admin, { confirmationId: randomUUID() });
        expect(bad.statusCode, `execute #${i + 1}`).toBe(422);
        expect(bad.json()).toMatchObject({ code: 'validation_failed' });
      }
      const executeLimited = await post('/api/v1/portal/actions/execute', admin, { confirmationId: randomUUID() });
      expect(executeLimited.statusCode).toBe(429);
      expect(executeLimited.json()).toMatchObject({ status: 429, code: 'rate_limited' });
    } finally {
      if (prevRoute === undefined) delete process.env.PORTAL_RATE_LIMIT_PER_MIN;
      else process.env.PORTAL_RATE_LIMIT_PER_MIN = prevRoute;
      if (prevAction === undefined) delete process.env.PORTAL_ACTION_RATE_LIMIT_PER_MIN;
      else process.env.PORTAL_ACTION_RATE_LIMIT_PER_MIN = prevAction;
    }
  });

  // ---------------- /api/openapi.json ----------------

  it('openapi：非 production 公开 200 且含新路径与 Problem schema；production 需管理员（401/403/200，OPENAPI_ENABLED 不可绕过）', async () => {
    process.env.NODE_ENV = 'test';
    const publicRes = await get('/api/openapi.json');
    expect(publicRes.statusCode).toBe(200);
    expect(publicRes.headers['content-type']).toContain('application/json');
    const doc = publicRes.json() as { paths: Record<string, unknown>; components?: { schemas?: Record<string, unknown> } };
    for (const p of [
      '/api/v1/portal/route',
      '/api/v1/portal/menu',
      '/api/v1/portal/actions/prepare',
      '/api/v1/portal/actions/execute',
      '/api/v1/portal/actions/confirmations/{id}/cancel',
      '/api/v1/admin/users',
      '/api/v1/admin/roles',
      '/api/v1/admin/permissions',
      '/api/v1/admin/capabilities',
      '/api/v1/admin/audit/events',
      '/api/v1/admin/dev/sessions',
      '/api/v1/admin/todos',
      '/api/v1/admin/files',
      '/api/v1/apps',
      '/api/v1/apps/{key}',
      '/api/v1/apps/{key}/deployments',
      '/api/v1/apps/{key}/deployments/{id}/logs',
      '/api/v1/app-deployments/{id}',
    ]) {
      expect(doc.paths, p).toHaveProperty(p);
    }
    expect(doc.paths).not.toHaveProperty('/api/v1/admin/audit-events');
    expect(doc.components?.schemas?.Problem).toBeTruthy();

    const employee = await login('employee@example.local');
    const admin = await login('admin@example.local');
    process.env.NODE_ENV = 'production';
    process.env.OPENAPI_ENABLED = 'true';
    try {
      const noSession = await get('/api/openapi.json');
      expect(noSession.statusCode).toBe(401);
      expect(noSession.headers['content-type']).toContain('application/problem+json');
      expect(noSession.json()).toMatchObject({ status: 401, code: 'unauthorized' });

      const badSession = await get('/api/openapi.json', {
        cookie: 'xingyu_session=invalid-token; xingyu_csrf=x',
        csrf: 'x',
        body: {},
      });
      expect(badSession.statusCode).toBe(401);

      const normal = await get('/api/openapi.json', employee);
      expect(normal.statusCode).toBe(403);
      expect(normal.json()).toMatchObject({ status: 403, code: 'forbidden' });

      const adminRes = await get('/api/openapi.json', admin);
      expect(adminRes.statusCode).toBe(200);
      expect((adminRes.json() as { paths: Record<string, unknown> }).paths).toHaveProperty('/api/v1/app-deployments/{id}');
    } finally {
      delete process.env.OPENAPI_ENABLED;
      if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = savedNodeEnv;
    }
  });
});
