#!/usr/bin/env node
/**
 * 星宇 AI 开发平台 · W3 e2e 脚本（门户五态 route / 动作确认 execute·cancel / 管理只读端点）
 *
 * 依据：docs/architecture/contracts/ C7 §7.11 最终路径、架构 §8.4、docs/qa/w2-e2e-cases.md K02。
 * 路径：
 *   POST /api/v1/portal/route  { utterance }
 *   GET  /api/v1/portal/menu
 *   POST /api/v1/portal/actions/prepare { capabilityKey, params }
 *   POST /api/v1/portal/actions/execute { confirmationId, comment? } + Idempotency-Key
 *   POST /api/v1/portal/actions/confirmations/:id/cancel
 *   GET  /api/v1/admin/audit/events | /api/v1/admin/dev/sessions
 *   GET  /api/v1/app-deployments/:id（含日志；旧 /api/v1/apps/:key/deployments/:id/logs 兼容别名）
 *
 * 真实 HTTP 下 execute 成功需要「健康部署 + 可达内部 tool 目标」：脚本在本进程起一个 127.0.0.1 stub tool 服务，
 * 并在 E2E_DB_URL（e2e.sh 自动注入，e2e.sh 起的临时 PG）存在时插入 application/deployment/capability/dev_session 夹具，
 * 跑完清理。无 E2E_DB_URL 时依赖夹具的用例如实 SKIP（不把 SKIP 当 PASS）。
 *
 * 用法：E2E_API_BASE=http://127.0.0.1:3100 E2E_DEMO_PASSWORD=<口令> [E2E_DB_URL=postgresql://...] node scripts/qa/e2e-w3.mjs
 * 退出码：0 = 无 FAIL；1 = 有 FAIL；2 = 无法连接 API / 缺口令（未执行）。
 */
import http from 'node:http';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.E2E_API_BASE || process.env.TEST_API_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '');
const PASSWORD = process.env.E2E_DEMO_PASSWORD || process.env.DEMO_PASSWORD || '';
const DB_URL = process.env.E2E_DB_URL || '';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RUN = randomUUID().slice(0, 8);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const results = [];
const record = (status, id, name, detail) => {
  results.push({ status, id, name, detail });
  console.log(`[${status}] ${id} ${name} — ${detail}`);
};
class Skip extends Error {}
const skip = (reason) => {
  throw new Skip(reason);
};
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const tests = [];
const test = (id, name, fn) => tests.push({ id, name, fn });

function cookieHeader(jar) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}
function parseSetCookies(res) {
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const jar = {};
  for (const c of raw) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return { raw, jar };
}
async function jsonOf(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
async function login(username, password = PASSWORD) {
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await jsonOf(res);
  const cookies = parseSetCookies(res);
  return { status: res.status, body, jar: cookies.jar, csrf: body?.csrfToken || cookies.jar.xingyu_csrf || '' };
}
function authHeaders(session, json = true) {
  const h = { cookie: cookieHeader(session.jar), 'x-csrf-token': session.csrf };
  if (json) h['content-type'] = 'application/json';
  return h;
}
async function api(session, method, url, body, headers = {}) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: { ...(session ? authHeaders(session, body !== undefined) : body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, headers: res.headers, body: await jsonOf(res) };
}
const get = (s, url) => api(s, 'GET', url);
const post = (s, url, body, headers) => api(s, 'POST', url, body, headers);

async function main() {
  try {
    const h = await fetch(`${BASE}/healthz`);
    if (!h.ok) throw new Error(`healthz status ${h.status}`);
  } catch (err) {
    console.error(`无法连接 API ${BASE}：${err instanceof Error ? err.message : err}`);
    process.exit(2);
  }
  if (!PASSWORD) {
    console.error('E2E_DEMO_PASSWORD 未设置（demo 种子口令），未执行。');
    process.exit(2);
  }

  // ---- 会话 ----
  const employee = await login('employee@example.local');
  const approver = await login('approver@example.local');
  const admin = await login('admin@example.local');
  if (employee.status !== 200 || approver.status !== 200 || admin.status !== 200) {
    console.error(`demo 账号登录失败：${JSON.stringify([employee.status, approver.status, admin.status])}`);
    process.exit(2);
  }
  const empId = employee.body.userId;
  const approverId = approver.body.userId;
  const adminId = admin.body.userId;
  const tenantId = employee.body.tenantId;

  // ---- 可选：stub tool 服务 + DB 夹具 ----
  let db = null;
  let sysQuery = null;
  let stub = null;
  let fixtureDir = null;
  const fx = {
    appId: null,
    appKey: `e2e-w3-${RUN}`,
    depNewId: null,
    depOldId: null,
    otherTenant: randomUUID(),
    otherAppId: null,
    otherDepId: null,
    approveKey: `e2e.w3.${RUN}.approve`,
    rejectKey: `e2e.w3.${RUN}.reject`,
    capIds: [],
    sessionIds: [],
    dbPassword: null,
    logSecret: null,
    logFile: null,
  };
  const dbSkip = '缺 E2E_DB_URL 夹具连接（e2e.sh 自动注入）';

  async function setupFixtures() {
    const require = createRequire(path.join(REPO_ROOT, 'apps/api/package.json'));
    const { Client } = require('pg');
    db = new Client({ connectionString: DB_URL });
    await db.connect();
    sysQuery = async (sql, params = []) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.is_system', 'true', true)");
        const { rows } = await db.query(sql, params);
        await db.query('COMMIT');
        return rows;
      } catch (err) {
        await db.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    };

    stub = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        let body = null;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          body = null;
        }
        stub.calls.push({ method: req.method, url: req.url, headers: req.headers, body });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, result: { id: body?.params?.id ?? null, status: 'APPROVED', auditId: 'e2e-stub-audit-1' } }));
      });
    });
    stub.calls = [];
    await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
    const stubPort = stub.address().port;

    fixtureDir = await mkdtemp(path.join(tmpdir(), 'xingyu-e2e-w3-'));
    fx.dbPassword = `pw-${RUN}-local`;
    fx.logSecret = `sec-${randomUUID().slice(0, 12)}`;
    fx.logFile = path.join(fixtureDir, `dep-${RUN}.log`);
    await writeFile(
      fx.logFile,
      [
        'start ok',
        `db postgresql://user:${fx.dbPassword}@db:5432/app`,
        `password=${fx.dbPassword}`,
        `GATEWAY_MASTER_SECRET=${fx.logSecret}`,
        'plain line kept',
      ].join('\n') + '\n',
      'utf8',
    );

    fx.appId = randomUUID();
    fx.depNewId = randomUUID();
    fx.depOldId = randomUUID();
    await sysQuery(
      `INSERT INTO applications (id, tenant_id, key, name, status, active_deployment_id, manifest, db_password, updated_at)
       VALUES ($1, $2, $3, $4, 'active', NULL, '{"entry":{"port":3000}}'::jsonb, $5, now())`,
      [fx.appId, tenantId, fx.appKey, `e2e W3 app ${RUN}`, fx.dbPassword],
    );
    await sysQuery(
      `INSERT INTO app_deployments
         (id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, runtime, logs_ref, created_by, created_at)
       VALUES ($1, $2, $3, $4, 'deploy', 'pending', '0.1.0+e2e', 'e2e/runtime:test', NULL, NULL, $5, now() - interval '100 seconds')`,
      [fx.depOldId, tenantId, fx.appId, randomUUID(), adminId],
    );
    await sysQuery(
      `INSERT INTO app_deployments
         (id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, runtime, logs_ref, created_by, created_at)
       VALUES ($1, $2, $3, $4, 'deploy', 'healthy', '0.1.0+e2e', 'e2e/runtime:test', $5::jsonb, $6, $7, now() - interval '5 seconds')`,
      [fx.depNewId, tenantId, fx.appId, randomUUID(), JSON.stringify({ ip: '127.0.0.1', port: stubPort }), fx.logFile, adminId],
    );
    await sysQuery('UPDATE applications SET active_deployment_id = $1 WHERE id = $2', [fx.depNewId, fx.appId]);

    for (const cap of [
      {
        key: fx.approveKey,
        permissionCode: 'trip.request.approve',
        name: 'e2e 通过出差申请',
        inputSchema: {
          type: 'object',
          properties: { id: { type: 'string', format: 'uuid' }, approvalComment: { type: 'string', maxLength: 500 } },
          required: ['id'],
        },
        stateMachine: { transitions: [{ action: 'approve', permission: 'trip.request.approve', commentField: 'approvalComment', commentRequired: false }] },
      },
      {
        key: fx.rejectKey,
        permissionCode: 'trip.request.reject',
        name: 'e2e 驳回出差申请',
        inputSchema: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } }, required: ['id'] },
        stateMachine: { transitions: [{ action: 'reject', permission: 'trip.request.reject', commentField: 'reason', commentRequired: true }] },
      },
    ]) {
      const capId = randomUUID();
      fx.capIds.push(capId);
      await sysQuery(
        `INSERT INTO capabilities (id, tenant_id, key, type, status, application_id, source, updated_at)
         VALUES ($1, $2, $3, 'tool', 'published', $4, 'deployment', now())`,
        [capId, tenantId, cap.key, fx.appId],
      );
      const spec = {
        key: cap.key,
        type: 'tool',
        name: cap.name,
        description: 'e2e 夹具能力',
        examples: [],
        aliases: [],
        permissionCode: cap.permissionCode,
        inputSchema: cap.inputSchema,
        outputSchema: {},
        binding: { toolPath: `/internal/tools/${cap.key}` },
        stateMachine: cap.stateMachine,
      };
      await sysQuery(
        `INSERT INTO capability_versions (id, tenant_id, capability_id, version, status, code_version_id, spec)
         VALUES ($1, $2, $3, 1, 'published', NULL, $4::jsonb)`,
        [randomUUID(), tenantId, capId, JSON.stringify(spec)],
      );
    }

    for (const [suffix, age] of [['a', 10], ['b', 20]]) {
      const sid = randomUUID();
      fx.sessionIds.push(sid);
      await sysQuery(
        `INSERT INTO dev_sessions (id, tenant_id, title, state, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, 'DRAFT', $4, now() - ($5 * interval '1 second'), now())`,
        [sid, tenantId, `e2e w3 ${RUN} ${suffix}`, adminId, age],
      );
    }

    fx.otherAppId = randomUUID();
    fx.otherDepId = randomUUID();
    await sysQuery(`INSERT INTO tenants (id, name, updated_at) VALUES ($1, $2, now()) ON CONFLICT (id) DO NOTHING`, [fx.otherTenant, 'e2e other tenant']);
    await sysQuery(
      `INSERT INTO applications (id, tenant_id, key, name, status, active_deployment_id, manifest, db_password, updated_at)
       VALUES ($1, $2, $3, $4, 'active', NULL, '{"entry":{"port":3000}}'::jsonb, NULL, now())`,
      [fx.otherAppId, fx.otherTenant, `e2e-w3-other-${RUN}`, 'e2e other app'],
    );
    await sysQuery(
      `INSERT INTO app_deployments
         (id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, runtime, logs_ref, created_by, created_at)
       VALUES ($1, $2, $3, $4, 'deploy', 'healthy', '0.1.0+e2e', 'e2e/runtime:test', NULL, NULL, $5, now())`,
      [fx.otherDepId, fx.otherTenant, fx.otherAppId, randomUUID(), adminId],
    );
  }

  async function cleanupFixtures() {
    try {
      if (sysQuery) {
        if (fx.depNewId || fx.depOldId || fx.otherDepId) {
          await sysQuery('DELETE FROM app_deployments WHERE id = ANY($1::uuid[])', [[fx.depNewId, fx.depOldId, fx.otherDepId].filter(Boolean)]);
        }
        if (fx.appId || fx.otherAppId) {
          await sysQuery('DELETE FROM applications WHERE id = ANY($1::uuid[])', [[fx.appId, fx.otherAppId].filter(Boolean)]);
        }
        if (fx.capIds.length > 0) {
          await sysQuery('DELETE FROM capability_aliases WHERE capability_id = ANY($1::uuid[])', [fx.capIds]);
          await sysQuery('DELETE FROM capability_versions WHERE capability_id = ANY($1::uuid[])', [fx.capIds]);
          await sysQuery('DELETE FROM capabilities WHERE id = ANY($1::uuid[])', [fx.capIds]);
        }
        if (fx.sessionIds.length > 0) {
          await sysQuery('DELETE FROM dev_sessions WHERE id = ANY($1::uuid[])', [fx.sessionIds]);
        }
        await sysQuery('DELETE FROM tenants WHERE id = $1', [fx.otherTenant]);
      }
    } catch (err) {
      console.error(`夹具清理失败（忽略，临时库）：${err instanceof Error ? err.message : err}`);
    }
    if (db) await db.end().catch(() => undefined);
    if (stub) await new Promise((resolve) => stub.close(resolve));
    if (fixtureDir) await rm(fixtureDir, { recursive: true, force: true });
  }

  if (DB_URL) {
    try {
      await setupFixtures();
    } catch (err) {
      console.error(`夹具初始化失败：${err instanceof Error ? err.stack || err.message : err}`);
      await cleanupFixtures();
      process.exit(2);
    }
  }

  async function prepare(who, capabilityKey, params) {
    const r = await post(who, '/api/v1/portal/actions/prepare', { capabilityKey, params });
    assert(r.status === 200, `prepare ${capabilityKey} 期望 200，实际 ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
  async function paginateAll(url, who, limit = 2) {
    const items = [];
    let cursor = null;
    for (let i = 0; i < 30; i += 1) {
      const sep = url.includes('?') ? '&' : '?';
      const r = await get(who, `${url}${sep}limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      assert(r.status === 200, `${url} 期望 200，实际 ${r.status} ${JSON.stringify(r.body)}`);
      items.push(...r.body.items);
      cursor = r.body.nextCursor;
      if (!cursor) break;
    }
    assert(cursor === null, `${url} 分页未收尾（nextCursor 仍非空）`);
    return items;
  }

  // ---------------------------------------------------------------- 五态 route
  test('W3-01', 'route 鉴权与入参校验（401 / 422）', async () => {
    const unauth = await post(null, '/api/v1/portal/route', { utterance: '我的出差申请' });
    assert(unauth.status === 401, `未登录期望 401，实际 ${unauth.status}`);
    assert((unauth.headers.get('content-type') || '').includes('application/problem+json') && unauth.body?.code === 'unauthorized', `未登录应为 RFC7807 unauthorized：${JSON.stringify(unauth.body)}`);
    for (const [label, body] of [
      ['空 utterance', { utterance: '' }],
      ['空白 utterance', { utterance: '   ' }],
      ['超长 utterance', { utterance: 'x'.repeat(501) }],
      ['非字符串', { utterance: 123 }],
      ['多余字段', { utterance: '我的出差申请', extra: 1 }],
    ]) {
      const r = await post(employee, '/api/v1/portal/route', body);
      assert(r.status === 422 && r.body?.code === 'validation_failed', `${label} 期望 422 validation_failed，实际 ${r.status} ${JSON.stringify(r.body)}`);
    }
    return '401 problem+json；5 组非法入参 422';
  });

  test('W3-02', 'route navigate（page 别名）+ menu 权限过滤', async () => {
    const r = await post(employee, '/api/v1/portal/route', { utterance: '我的出差申请' });
    assert(r.status === 200 && r.body?.type === 'navigate', `期望 200 navigate，实际 ${r.status} ${JSON.stringify(r.body)}`);
    const cap = r.body.capability || {};
    assert(cap.key && cap.name, `navigate.capability 缺 key/name：${JSON.stringify(cap)}`);
    assert(r.body.route === '/app/trip-request/trips', `route 期望 /app/trip-request/trips，实际 ${JSON.stringify(r.body.route)}`);
    const menu = await get(employee, '/api/v1/portal/menu');
    assert(menu.status === 200 && Array.isArray(menu.body?.items), `menu 期望 200 items[]，实际 ${menu.status}`);
    const item = menu.body.items.find((x) => x.key === cap.key);
    assert(item && item.type === 'page' && item.route === r.body.route, `menu 缺 navigate 对应 page 项：${JSON.stringify(menu.body.items)}`);
    for (const it of menu.body.items) {
      assert(it.type === 'page' ? typeof it.route === 'string' && it.route.startsWith('/') : it.route === undefined, `menu 项 route 规则不符：${JSON.stringify(it)}`);
    }
    return `navigate ${r.body.route}；menu ${menu.body.items.length} 项`;
  });

  test('W3-03', 'route clarify（tool 缺参）', async () => {
    const r = await post(employee, '/api/v1/portal/route', { utterance: '撤回出差申请' });
    assert(r.status === 200 && r.body?.type === 'clarify', `期望 200 clarify，实际 ${r.status} ${JSON.stringify(r.body)}`);
    assert(Array.isArray(r.body.options) && r.body.options.some((o) => o.capabilityKey === 'trip.request.cancel'), `clarify.options 缺 trip.request.cancel：${JSON.stringify(r.body.options)}`);
    assert(Array.isArray(r.body.missingParams) && r.body.missingParams.includes('id'), `clarify.missingParams 应含 id：${JSON.stringify(r.body.missingParams)}`);
    return `clarify options=${r.body.options.length} missing=${JSON.stringify(r.body.missingParams)}`;
  });

  test('W3-04', 'route confirm_action（tool 带 UUID 参数，5 分钟确认单）', async () => {
    const id = randomUUID();
    const r = await post(approver, '/api/v1/portal/route', { utterance: `通过出差申请 ${id}` });
    assert(r.status === 200 && r.body?.type === 'confirm_action', `期望 200 confirm_action，实际 ${r.status} ${JSON.stringify(r.body)}`);
    const c = r.body.confirmation || {};
    assert(UUID_RE.test(c.confirmationId || ''), `confirmationId 非 UUID：${JSON.stringify(c.confirmationId)}`);
    assert(c.capabilityKey === 'trip.request.approve', `capabilityKey 不符：${JSON.stringify(c.capabilityKey)}`);
    assert(c.params?.id === id, `confirmation.params.id 不符：${JSON.stringify(c.params)}`);
    assert(typeof c.summary === 'string' && c.summary.includes(id), `confirmation.summary 应含 id：${JSON.stringify(c.summary)}`);
    assert(typeof c.commentRequired === 'boolean', `commentRequired 应为布尔：${JSON.stringify(c.commentRequired)}`);
    const ttl = new Date(c.expiresAt).getTime() - Date.now();
    assert(ttl > 4 * 60 * 1000 && ttl <= 5 * 60 * 1000 + 30 * 1000, `expiresAt 应约 5 分钟后，实际 TTL=${ttl}ms`);
    const cancel = await post(approver, `/api/v1/portal/actions/confirmations/${c.confirmationId}/cancel`, {});
    assert(cancel.status === 200 && cancel.body?.ok === true, `清理 cancel 失败：${cancel.status} ${JSON.stringify(cancel.body)}`);
    return `confirm_action capabilityKey=${c.capabilityKey} TTL≈5min`;
  });

  test('W3-05', 'route denied（无权能力别名，通用文案不泄露细节）', async () => {
    const r = await post(employee, '/api/v1/portal/route', { utterance: '通过出差申请' });
    assert(r.status === 200 && r.body?.type === 'denied', `期望 200 denied，实际 ${r.status} ${JSON.stringify(r.body)}`);
    assert(Object.keys(r.body).sort().join(',') === 'message,type', `denied 响应仅允许 type/message，实际 keys=${Object.keys(r.body)}`);
    assert(typeof r.body.message === 'string' && r.body.message.length > 0, 'denied.message 为空');
    const raw = JSON.stringify(r.body);
    for (const leak of ['trip.request.approve', '/app/', '通过出差申请', 'approve']) {
      assert(!raw.includes(leak), `denied 泄露能力细节「${leak}」：${raw}`);
    }
    return `denied 通用文案（${r.body.message.length} 字，无能力细节）`;
  });

  test('W3-06', 'route fallback（无匹配 → 授权菜单）+ 路由阶段不写业务表', async () => {
    let before = null;
    if (sysQuery) {
      before = (await sysQuery('SELECT count(*)::int AS n FROM action_confirmations WHERE tenant_id = $1 AND user_id = $2', [tenantId, empId]))[0].n;
    }
    const r = await post(employee, '/api/v1/portal/route', { utterance: 'qpwoeiruty zmxncbv' });
    assert(r.status === 200 && r.body?.type === 'fallback', `期望 200 fallback，实际 ${r.status} ${JSON.stringify(r.body)}`);
    assert(Array.isArray(r.body.menu) && r.body.menu.length > 0, `fallback.menu 应为非空数组：${JSON.stringify(r.body.menu)}`);
    for (const it of r.body.menu) {
      assert(it.key && it.name && ['page', 'tool'].includes(it.type), `fallback.menu 项字段不符：${JSON.stringify(it)}`);
    }
    assert(!r.body.menu.some((it) => it.key === 'trip.request.approve' || it.key === 'trip.request.approve.list'), `fallback.menu 泄露员工无权能力：${JSON.stringify(r.body.menu.map((x) => x.key))}`);
    if (sysQuery) {
      const after = (await sysQuery('SELECT count(*)::int AS n FROM action_confirmations WHERE tenant_id = $1 AND user_id = $2', [tenantId, empId]))[0].n;
      assert(after === before, `路由阶段（navigate/clarify/denied/fallback）不应为员工创建确认单：before=${before} after=${after}`);
      return `fallback menu=${r.body.menu.length}；员工 action_confirmations 无新增`;
    }
    return `fallback menu=${r.body.menu.length}（action_confirmations 无新增需 E2E_DB_URL，未验证）`;
  });

  // ---------------------------------------------------------------- prepare / cancel
  test('W3-07', 'prepare 校验与权限（200 / 403 / 404 / 422）', async () => {
    const id = randomUUID();
    const ok = await post(approver, '/api/v1/portal/actions/prepare', { capabilityKey: 'trip.request.approve', params: { id } });
    assert(ok.status === 200 && ok.body?.status === 'pending', `prepare 期望 200 pending，实际 ${ok.status} ${JSON.stringify(ok.body)}`);
    assert(UUID_RE.test(ok.body.confirmationId) && ok.body.capabilityKey === 'trip.request.approve' && ok.body.params?.id === id, `prepare body 不符：${JSON.stringify(ok.body)}`);
    const ttl = new Date(ok.body.expiresAt).getTime() - Date.now();
    assert(ttl > 4 * 60 * 1000 && ttl <= 5 * 60 * 1000 + 30 * 1000, `expiresAt 应约 5 分钟后，实际 TTL=${ttl}ms`);
    await post(approver, `/api/v1/portal/actions/confirmations/${ok.body.confirmationId}/cancel`, {});

    const forbidden = await post(employee, '/api/v1/portal/actions/prepare', { capabilityKey: 'trip.request.approve', params: { id } });
    assert(forbidden.status === 403 && forbidden.body?.code === 'forbidden', `无权限 prepare 期望 403 forbidden，实际 ${forbidden.status} ${JSON.stringify(forbidden.body)}`);

    const missing = await post(approver, '/api/v1/portal/actions/prepare', { capabilityKey: 'trip.request.approve', params: {} });
    assert(missing.status === 422 && missing.body?.code === 'validation_failed', `缺参期望 422，实际 ${missing.status} ${JSON.stringify(missing.body)}`);
    assert((missing.body.errors || []).some((e) => e.field === 'id'), `errors 应含 field=id：${JSON.stringify(missing.body.errors)}`);

    const unknown = await post(approver, '/api/v1/portal/actions/prepare', { capabilityKey: `no.such.${RUN}`, params: {} });
    assert(unknown.status === 404 && unknown.body?.code === 'not_found', `不存在能力期望 404，实际 ${unknown.status} ${JSON.stringify(unknown.body)}`);

    const page = await post(approver, '/api/v1/portal/actions/prepare', { capabilityKey: 'trip.request.create', params: {} });
    assert(page.status === 404, `page 能力 prepare 期望 404，实际 ${page.status}`);

    const extra = await post(approver, '/api/v1/portal/actions/prepare', { capabilityKey: 'trip.request.approve', params: { id }, extra: 1 });
    assert(extra.status === 422, `多余字段期望 422，实际 ${extra.status}`);

    // Q-5：commentField 不可经 prepare.params 传入，只能走 execute 的 comment
    const commentInParams = await post(approver, '/api/v1/portal/actions/prepare', { capabilityKey: 'trip.request.approve', params: { id, approvalComment: '绕过' } });
    assert(commentInParams.status === 422 && commentInParams.body?.code === 'validation_failed', `params 带 commentField 期望 422 validation_failed，实际 ${commentInParams.status} ${JSON.stringify(commentInParams.body)}`);
    assert((commentInParams.body.errors || []).some((e) => e.field === 'commentField'), `errors 应含 field=commentField：${JSON.stringify(commentInParams.body.errors)}`);
    return 'prepare 200 pending/5min；403；422 缺参；404 不存在/page；422 多余字段；422 params[commentField]';
  });

  test('W3-08', 'cancel 幂等 + 取消后 execute 409 + 他人/不存在 404', async () => {
    const conf = await prepare(approver, 'trip.request.approve', { id: randomUUID() });
    const c1 = await post(approver, `/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, {});
    assert(c1.status === 200 && c1.body?.ok === true, `首次 cancel 期望 200 {ok:true}，实际 ${c1.status} ${JSON.stringify(c1.body)}`);
    const c2 = await post(approver, `/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, {});
    assert(c2.status === 200 && c2.body?.ok === true, `再次 cancel 应幂等 200 {ok:true}，实际 ${c2.status} ${JSON.stringify(c2.body)}`);
    const exec = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId }, { 'Idempotency-Key': `e2e-w3-${RUN}-canceled` });
    assert(exec.status === 409 && exec.body?.code === 'invalid_transition', `已取消确认单 execute 期望 409 invalid_transition，实际 ${exec.status} ${JSON.stringify(exec.body)}`);

    const other = await prepare(approver, 'trip.request.approve', { id: randomUUID() });
    const notMine = await post(employee, `/api/v1/portal/actions/confirmations/${other.confirmationId}/cancel`, {});
    assert(notMine.status === 404 && notMine.body?.code === 'not_found', `他人 cancel 期望 404，实际 ${notMine.status} ${JSON.stringify(notMine.body)}`);
    const badId = await post(approver, '/api/v1/portal/actions/confirmations/not-a-uuid/cancel', {});
    assert(badId.status === 404, `非 UUID cancel 期望 404，实际 ${badId.status}`);
    const nobody = await post(approver, `/api/v1/portal/actions/confirmations/${randomUUID()}/cancel`, {});
    assert(nobody.status === 404, `不存在确认单 cancel 期望 404，实际 ${nobody.status}`);
    await post(approver, `/api/v1/portal/actions/confirmations/${other.confirmationId}/cancel`, {});
    return 'cancel 幂等 200×2；已取消 execute 409；他人/非法/不存在 404';
  });

  // ---------------------------------------------------------------- execute
  test('W3-09', 'execute 入参 / Idempotency-Key 校验（422，不消耗确认单）', async () => {
    const conf = await prepare(approver, 'trip.request.approve', { id: randomUUID() });
    const cases = [
      ['缺 Idempotency-Key', { confirmationId: conf.confirmationId }, {}, 'Idempotency-Key', 'required'],
      ['非法 Idempotency-Key', { confirmationId: conf.confirmationId }, { 'Idempotency-Key': 'bad key!' }, 'Idempotency-Key', 'format'],
      ['缺 confirmationId', {}, { 'Idempotency-Key': `e2e-w3-${RUN}-v1` }, null, null],
      ['confirmationId 非 UUID', { confirmationId: 'nope' }, { 'Idempotency-Key': `e2e-w3-${RUN}-v2` }, null, null],
      ['body 覆盖参数 params', { confirmationId: conf.confirmationId, params: { id: randomUUID() } }, { 'Idempotency-Key': `e2e-w3-${RUN}-v3` }, null, null],
      ['comment 超 500 字', { confirmationId: conf.confirmationId, comment: '字'.repeat(501) }, { 'Idempotency-Key': `e2e-w3-${RUN}-v4` }, 'comment', 'max_length'],
    ];
    for (const [label, body, headers, field, code] of cases) {
      const r = await post(approver, '/api/v1/portal/actions/execute', body, headers);
      assert(r.status === 422 && r.body?.code === 'validation_failed', `${label} 期望 422 validation_failed，实际 ${r.status} ${JSON.stringify(r.body)}`);
      if (field) assert((r.body.errors || []).some((e) => e.field === field && e.code === code), `${label} errors 应含 ${field}:${code}：${JSON.stringify(r.body.errors)}`);
    }
    if (sysQuery) {
      const rows = await sysQuery('SELECT status::text AS status FROM action_confirmations WHERE id = $1', [conf.confirmationId]);
      assert(rows[0]?.status === 'pending', `校验失败不应消耗确认单，实际 ${rows[0]?.status}`);
    }
    await post(approver, `/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, {});
    return '6 组非法入参/请求头 422；确认单仍 pending';
  });

  test('W3-10', 'execute 他人确认单 404（不泄露存在性）', async () => {
    const conf = await prepare(approver, 'trip.request.approve', { id: randomUUID() });
    const r = await post(employee, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId }, { 'Idempotency-Key': `e2e-w3-${RUN}-other` });
    assert(r.status === 404 && r.body?.code === 'not_found', `他人确认单期望 404 not_found，实际 ${r.status} ${JSON.stringify(r.body)}`);
    if (sysQuery) {
      const rows = await sysQuery('SELECT status::text AS status FROM action_confirmations WHERE id = $1', [conf.confirmationId]);
      assert(rows[0]?.status === 'pending', `他人尝试不应改变确认单状态，实际 ${rows[0]?.status}`);
    }
    await post(approver, `/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, {});
    return '404 not_found；确认单仍 pending';
  });

  test('W3-11', 'execute 过期确认单 409 invalid_transition（pending 落 expired）', async () => {
    if (!sysQuery) skip(dbSkip);
    const conf = await prepare(approver, 'trip.request.approve', { id: randomUUID() });
    await sysQuery("UPDATE action_confirmations SET expires_at = now() - interval '1 minute' WHERE id = $1", [conf.confirmationId]);
    const r = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId }, { 'Idempotency-Key': `e2e-w3-${RUN}-exp1` });
    assert(r.status === 409 && r.body?.code === 'invalid_transition', `过期确认单期望 409 invalid_transition，实际 ${r.status} ${JSON.stringify(r.body)}`);
    const rows = await sysQuery('SELECT status::text AS status FROM action_confirmations WHERE id = $1', [conf.confirmationId]);
    assert(rows[0]?.status === 'expired', `过期 pending 应落 expired，实际 ${rows[0]?.status}`);
    const again = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId }, { 'Idempotency-Key': `e2e-w3-${RUN}-exp2` });
    assert(again.status === 409 && again.body?.code === 'invalid_transition', `再次 execute 期望 409 invalid_transition，实际 ${again.status} ${JSON.stringify(again.body)}`);
    return '409 invalid_transition；DB status=expired';
  });

  test('W3-12', 'execute 成功 + 同 key 同 body 重放 + 同 key 异 body 409 + used 拒绝（stub tool）', async () => {
    if (!sysQuery) skip(dbSkip);
    const id = randomUUID();
    const conf = await prepare(approver, fx.approveKey, { id });
    const key = `e2e-w3-${RUN}-ok-1`;
    const body = { confirmationId: conf.confirmationId, comment: '同意' };
    stub.calls.length = 0;
    const first = await post(approver, '/api/v1/portal/actions/execute', body, { 'Idempotency-Key': key });
    assert(first.status === 200 && first.body?.ok === true && UUID_RE.test(first.body?.auditId || ''), `execute 期望 200 {ok:true, auditId}，实际 ${first.status} ${JSON.stringify(first.body)}`);
    assert(stub.calls.length === 1, `stub tool 应被调用 1 次，实际 ${stub.calls.length}`);
    const call = stub.calls[0];
    assert(call.url === `/app/${fx.appKey}/internal/tools/${fx.approveKey}`, `stub 收到路径不符：${call.url}`);
    assert(/^[0-9a-f]{64}$/i.test(call.headers['x-xingyu-signature'] || ''), 'stub 未收到 64 位 hex 签名头');
    assert(call.headers['x-xingyu-confirmation-id'] === conf.confirmationId, '确认单 id 头不符');
    assert(call.headers['x-xingyu-user-id'] === approverId && call.headers['x-xingyu-tenant-id'] === tenantId, '用户/租户头不符');
    assert((call.headers['x-xingyu-permissions'] || '').includes('trip.request.approve'), '权限头缺 trip.request.approve');
    assert(call.body?.params?.id === id && call.body?.params?.approvalComment === '同意', `stub 收到 params 不符：${JSON.stringify(call.body)}`);
    const status = (await sysQuery('SELECT status::text AS status FROM action_confirmations WHERE id = $1', [conf.confirmationId]))[0]?.status;
    assert(status === 'used', `确认单应 used，实际 ${status}`);

    const replay = await post(approver, '/api/v1/portal/actions/execute', body, { 'Idempotency-Key': key });
    assert(replay.status === 200 && JSON.stringify(replay.body) === JSON.stringify(first.body), `同 key 同 body 重放应返回原响应，实际 ${replay.status} ${JSON.stringify(replay.body)}`);
    assert(stub.calls.length === 1, `重放不应重复调用 tool，实际调用 ${stub.calls.length} 次`);

    const conflict = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId, comment: '不同意' }, { 'Idempotency-Key': key });
    assert(conflict.status === 409 && conflict.body?.code === 'conflict', `同 key 异 body 期望 409 conflict，实际 ${conflict.status} ${JSON.stringify(conflict.body)}`);

    const usedAgain = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId }, { 'Idempotency-Key': `e2e-w3-${RUN}-ok-2` });
    assert(usedAgain.status === 409 && usedAgain.body?.code === 'invalid_transition', `used 确认单再 execute 期望 409 invalid_transition，实际 ${usedAgain.status} ${JSON.stringify(usedAgain.body)}`);

    const cancelUsed = await post(approver, `/api/v1/portal/actions/confirmations/${conf.confirmationId}/cancel`, {});
    assert(cancelUsed.status === 409 && cancelUsed.body?.code === 'invalid_transition', `used 确认单 cancel 期望 409 invalid_transition，实际 ${cancelUsed.status} ${JSON.stringify(cancelUsed.body)}`);
    return '200 签名工具调用 1 次；重放同响应 0 次调用；异 body 409；used 再执行/取消 409';
  });

  test('W3-13', 'execute comment：commentRequired 缺参 422 不消耗 + comment 映射 commentField + 501 字 422', async () => {
    if (!sysQuery) skip(dbSkip);
    const id = randomUUID();
    const conf = await prepare(approver, fx.rejectKey, { id });
    stub.calls.length = 0;
    const noComment = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId }, { 'Idempotency-Key': `e2e-w3-${RUN}-c1` });
    assert(noComment.status === 422 && noComment.body?.code === 'validation_failed' && (noComment.body.errors || []).some((e) => e.field === 'comment' && e.code === 'required'), `缺 comment 期望 422 comment:required，实际 ${noComment.status} ${JSON.stringify(noComment.body)}`);
    const blank = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId, comment: '   ' }, { 'Idempotency-Key': `e2e-w3-${RUN}-c2` });
    assert(blank.status === 422 && (blank.body.errors || []).some((e) => e.field === 'comment' && e.code === 'required'), `空白 comment 期望 422 comment:required，实际 ${blank.status} ${JSON.stringify(blank.body)}`);
    const overlong = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId, comment: '字'.repeat(501) }, { 'Idempotency-Key': `e2e-w3-${RUN}-c3` });
    assert(overlong.status === 422 && (overlong.body.errors || []).some((e) => e.field === 'comment' && e.code === 'max_length'), `501 字 comment 期望 422 max_length，实际 ${overlong.status}`);
    assert(stub.calls.length === 0, `comment 校验失败不应调用 tool，实际 ${stub.calls.length}`);
    const pending = (await sysQuery('SELECT status::text AS status, params FROM action_confirmations WHERE id = $1', [conf.confirmationId]))[0];
    assert(pending?.status === 'pending' && !('reason' in (pending.params || {})) && !('comment' in (pending.params || {})), `comment 不应写入确认单 params/消耗：${JSON.stringify(pending)}`);

    const key = `e2e-w3-${RUN}-c-ok`;
    const ok = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId, comment: '  资料不全  ' }, { 'Idempotency-Key': key });
    assert(ok.status === 200 && ok.body?.ok === true, `带 comment execute 期望 200，实际 ${ok.status} ${JSON.stringify(ok.body)}`);
    assert(stub.calls.length === 1, `tool 应调用 1 次，实际 ${stub.calls.length}`);
    const params = stub.calls[0].body?.params || {};
    assert(params.id === id && params.reason === '资料不全', `comment 应映射为 reason 且去空白：${JSON.stringify(params)}`);
    assert(!('comment' in params) && !('approvalComment' in params), `comment 不应以 comment/approvalComment 传给 tool：${JSON.stringify(params)}`);

    const conflict = await post(approver, '/api/v1/portal/actions/execute', { confirmationId: conf.confirmationId, comment: '不同意见' }, { 'Idempotency-Key': key });
    assert(conflict.status === 409 && conflict.body?.code === 'conflict', `同 key 异 comment 期望 409 conflict，实际 ${conflict.status} ${JSON.stringify(conflict.body)}`);
    return '422 required/max_length 不消耗；映射 reason=资料不全 且去空白；同 key 异 comment 409';
  });

  test('W3-14', 'Idempotency-Key 24h 窗口：expires_at≈24h，窗口过期后不再重放', async () => {
    if (!sysQuery) skip(dbSkip);
    const id = randomUUID();
    const conf = await prepare(approver, fx.approveKey, { id });
    const key = `e2e-w3-${RUN}-24h`;
    const body = { confirmationId: conf.confirmationId };
    stub.calls.length = 0;
    const ok = await post(approver, '/api/v1/portal/actions/execute', body, { 'Idempotency-Key': key });
    assert(ok.status === 200 && ok.body?.ok === true, `execute 期望 200，实际 ${ok.status} ${JSON.stringify(ok.body)}`);
    const row = (await sysQuery(
      `SELECT EXTRACT(EPOCH FROM (expires_at - created_at))::int AS ttl,
              jsonb_build_object('status', response_status, 'body', response_body) AS rec
       FROM idempotency_keys WHERE tenant_id = $1 AND key = $2`,
      [tenantId, key],
    ))[0];
    assert(row && row.ttl >= 24 * 3600 - 60 && row.ttl <= 24 * 3600 + 60, `idempotency_keys TTL 应≈24h，实际 ${row?.ttl}s`);
    assert(row.rec?.status === 200 && row.rec?.body?.ok === true, `幂等记录应存原响应：${JSON.stringify(row?.rec)}`);
    await sysQuery("UPDATE idempotency_keys SET expires_at = now() - interval '1 minute' WHERE tenant_id = $1 AND key = $2", [tenantId, key]);
    const after = await post(approver, '/api/v1/portal/actions/execute', body, { 'Idempotency-Key': key });
    assert(after.status === 409 && after.body?.code === 'invalid_transition', `24h 窗口过期后同 key 重放应按新请求处理（used → 409 invalid_transition），实际 ${after.status} ${JSON.stringify(after.body)}`);
    assert(stub.calls.length === 1, `过期重放不应再次调用 tool，实际 ${stub.calls.length}`);
    const gone = await sysQuery('SELECT count(*)::int AS n FROM idempotency_keys WHERE tenant_id = $1 AND key = $2', [tenantId, key]);
    assert(gone[0].n === 0, `过期 key 应被清理，剩余 ${gone[0].n}`);
    return 'TTL≈24h（含原响应）；过期后清理并按新请求处理 409';
  });

  // ---------------------------------------------------------------- 管理只读端点
  test('W3-15', '管理端点权限：未登录 401；employee 403 forbidden', async () => {
    const unauth = await get(null, '/api/v1/admin/audit/events');
    assert(unauth.status === 401, `未登录 audit/events 期望 401，实际 ${unauth.status}`);
    for (const url of ['/api/v1/admin/audit/events', '/api/v1/admin/dev/sessions']) {
      const r = await get(employee, url);
      assert(r.status === 403 && r.body?.code === 'forbidden', `employee ${url} 期望 403 forbidden，实际 ${r.status} ${JSON.stringify(r.body)}`);
    }
    if (sysQuery) {
      const r1 = await get(employee, `/api/v1/app-deployments/${fx.depNewId}`);
      assert(r1.status === 403 && r1.body?.code === 'forbidden', `employee app-deployments/:id 期望 403 forbidden，实际 ${r1.status} ${JSON.stringify(r1.body)}`);
      const r2 = await get(employee, `/api/v1/apps/${fx.appKey}/deployments`);
      assert(r2.status === 403 && r2.body?.code === 'forbidden', `employee apps/:key/deployments 期望 403，实际 ${r2.status}`);
    }
    const adminOk = await get(admin, '/api/v1/admin/audit/events?limit=1');
    assert(adminOk.status === 200 && Array.isArray(adminOk.body?.items), `admin audit/events 期望 200，实际 ${adminOk.status}`);
    return '401；employee 403；admin 200';
  });

  test('W3-16', 'admin/audit/events 分页、过滤与非法参数（422）', async () => {
    const page1 = await get(admin, '/api/v1/admin/audit/events?limit=1');
    assert(page1.status === 200 && page1.body.items.length === 1, `limit=1 应返回 1 条，实际 ${page1.status} ${JSON.stringify(page1.body)}`);
    const all = await paginateAll('/api/v1/admin/audit/events', admin, 2);
    assert(all.length >= 5, `应有足够审计事件（本次 route/action 调用产生），实际 ${all.length}`);
    const ids = all.map((e) => e.id);
    assert(new Set(ids).size === ids.length, '分页出现重复 id');
    for (let i = 1; i < all.length; i += 1) {
      const prev = new Date(all[i - 1].createdAt).getTime();
      const cur = new Date(all[i].createdAt).getTime();
      assert(prev >= cur, `审计分页应按 createdAt 倒序：${all[i - 1].createdAt} < ${all[i].createdAt}`);
    }
    const types = new Set(all.map((e) => e.eventType));
    assert(types.has('portal.route'), `审计应含 portal.route，实际 ${JSON.stringify([...types])}`);
    assert(types.has('action.prepare') && types.has('action.execute'), `审计应含 action.prepare/action.execute，实际 ${JSON.stringify([...types])}`);

    const routed = await paginateAll('/api/v1/admin/audit/events?eventType=portal.route', admin, 2);
    assert(routed.length > 0 && routed.every((e) => e.eventType === 'portal.route'), `eventType 过滤不符：${JSON.stringify([...new Set(routed.map((e) => e.eventType))])}`);
    const executed = await get(admin, '/api/v1/admin/audit/events?eventType=action.execute&limit=10');
    assert(executed.status === 200 && executed.body.items.length > 0 && executed.body.items.every((e) => e.eventType === 'action.execute'), `eventType=action.execute 过滤不符：${executed.status}`);

    for (const bad of ['limit=0', 'limit=101', 'limit=abc', 'cursor=not-base64', `cursor=${Buffer.from('{"c":"bad","i":"x"}').toString('base64url')}`]) {
      const r = await get(admin, `/api/v1/admin/audit/events?${bad}`);
      assert(r.status === 422 && r.body?.code === 'validation_failed', `${bad} 期望 422 validation_failed，实际 ${r.status} ${JSON.stringify(r.body)}`);
    }
    return `共 ${all.length} 条无重复倒序；eventType 过滤；4 组非法参数 422`;
  });

  test('W3-17', 'admin/dev/sessions 分页（只读全租户）与非法参数', async () => {
    if (!sysQuery) skip(dbSkip);
    const all = await paginateAll('/api/v1/admin/dev/sessions', admin, 1);
    for (const sid of fx.sessionIds) {
      assert(all.some((s) => s.id === sid), `admin/dev/sessions 缺夹具会话 ${sid}`);
    }
    for (let i = 1; i < all.length; i += 1) {
      assert(new Date(all[i - 1].createdAt).getTime() >= new Date(all[i].createdAt).getTime(), 'dev/sessions 应按 createdAt 倒序');
    }
    const p1 = await get(admin, '/api/v1/admin/dev/sessions?limit=1');
    assert(p1.status === 200 && p1.body.items.length === 1 && typeof p1.body.nextCursor === 'string', `limit=1 应有 nextCursor：${p1.status} ${JSON.stringify(p1.body)}`);
    const bad = await get(admin, '/api/v1/admin/dev/sessions?limit=200');
    assert(bad.status === 422, `limit=200 期望 422，实际 ${bad.status}`);
    return `共 ${all.length} 个会话（含夹具 2 个）分页无重复倒序`;
  });

  test('W3-18', 'app-deployments/:id 含日志脱敏 + 旧别名等价 + 缺失/跨租户/非法 404', async () => {
    if (!sysQuery) skip(dbSkip);
    const r = await get(admin, `/api/v1/app-deployments/${fx.depNewId}`);
    assert(r.status === 200 && r.body?.deploymentId === fx.depNewId, `app-deployments/:id 期望 200，实际 ${r.status} ${JSON.stringify(r.body)}`);
    assert(r.body.truncated === false && Array.isArray(r.body.items) && r.body.items.length === 5, `日志 items 应 5 行，实际 ${JSON.stringify(r.body.items)}`);
    const text = r.body.items.join('\n');
    assert(text.includes('start ok') && text.includes('plain line kept'), `普通日志行应保留：${text}`);
    assert(!text.includes(fx.dbPassword), `日志泄露 dbPassword：${text}`);
    assert(!text.includes(fx.logSecret), `日志泄露 GATEWAY_MASTER_SECRET 值：${text}`);
    assert(text.includes('[REDACTED]'), `日志应出现 [REDACTED]：${text}`);

    const alias = await get(admin, `/api/v1/apps/${fx.appKey}/deployments/${fx.depNewId}/logs`);
    assert(alias.status === 200 && JSON.stringify(alias.body) === JSON.stringify(r.body), `旧别名应与最终路径等价，实际 ${alias.status} ${JSON.stringify(alias.body)}`);

    const old = await get(admin, `/api/v1/app-deployments/${fx.depOldId}`);
    assert(old.status === 200 && Array.isArray(old.body?.items) && old.body.items.length === 0 && old.body.truncated === false, `无 logs_ref 部署应 200 items=[]，实际 ${old.status} ${JSON.stringify(old.body)}`);

    for (const [label, url] of [
      ['不存在 UUID', `/api/v1/app-deployments/${randomUUID()}`],
      ['非 UUID', '/api/v1/app-deployments/not-a-uuid'],
      ['跨租户', `/api/v1/app-deployments/${fx.otherDepId}`],
    ]) {
      const nf = await get(admin, url);
      assert(nf.status === 404 && nf.body?.code === 'not_found', `${label} 期望 404 not_found，实际 ${nf.status} ${JSON.stringify(nf.body)}`);
    }
    return '200 日志 5 行脱敏；旧别名等价；空日志 200；不存在/非法/跨租户 404';
  });

  test('W3-19', 'apps/:key/deployments 分页（倒序、无 db_password）', async () => {
    if (!sysQuery) skip(dbSkip);
    const p1 = await get(admin, `/api/v1/apps/${fx.appKey}/deployments?limit=1`);
    assert(p1.status === 200 && p1.body.items.length === 1, `limit=1 期望 1 条，实际 ${p1.status} ${JSON.stringify(p1.body)}`);
    assert(p1.body.items[0].id === fx.depNewId, `最新部署应为 depNew，实际 ${p1.body.items[0].id}`);
    assert(typeof p1.body.nextCursor === 'string', '第 1 页应有 nextCursor');
    const p2 = await get(admin, `/api/v1/apps/${fx.appKey}/deployments?limit=1&cursor=${encodeURIComponent(p1.body.nextCursor)}`);
    assert(p2.status === 200 && p2.body.items.length === 1 && p2.body.items[0].id === fx.depOldId && p2.body.nextCursor === null, `第 2 页应 depOld 且 nextCursor=null，实际 ${p2.status} ${JSON.stringify(p2.body)}`);
    const raw = JSON.stringify(p1.body) + JSON.stringify(p2.body);
    assert(!raw.includes('db_password') && !raw.includes('dbPassword') && !raw.includes(fx.dbPassword), `部署列表不应含 db_password：${raw}`);
    const nf = await get(admin, `/api/v1/apps/no-such-${RUN}/deployments`);
    assert(nf.status === 404, `不存在应用期望 404，实际 ${nf.status}`);
    return '2 页倒序 depNew→depOld；nextCursor 收尾 null；无 db_password；不存在 404';
  });

  // ---- 执行 ----
  try {
    for (const t of tests) {
      try {
        const detail = await t.fn();
        record('PASS', t.id, t.name, detail || '');
      } catch (err) {
        if (err instanceof Skip) record('SKIP', t.id, t.name, err.message);
        else record('FAIL', t.id, t.name, err instanceof Error ? err.message : String(err));
      }
    }
  } finally {
    await cleanupFixtures();
  }

  console.log('\n================ e2e W3 汇总 ================');
  for (const r of results) {
    console.log(`${r.status.padEnd(4)} | ${r.id} | ${r.name} | ${r.detail}`);
  }
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;
  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`PASS=${passed} FAIL=${failed} SKIP=${skipped}（SKIP = 前置/夹具缺失，未验证，不计通过）`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('e2e-w3 脚本异常：', err);
  process.exit(1);
});
