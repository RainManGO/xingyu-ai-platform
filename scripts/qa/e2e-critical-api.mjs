#!/usr/bin/env node
/**
 * 星宇 AI 开发平台 · 关键 API e2e 脚本草稿（K01–K08 + G01–G03，W2 e2e / W3 门禁）
 *
 * 依据：docs/qa/w2-e2e-cases.md（草稿）；路径/响应字段以 C7 冻结版为准。
 * 原则：API 尚未实装的前置路由，探测后按 SKIP 如实报告，不把 SKIP 当 PASS。
 *
 * 用法：
 *   E2E_API_BASE=http://127.0.0.1:3100 \
 *   E2E_DEMO_PASSWORD=<demo 种子口令> \
 *   node scripts/qa/e2e-critical-api.mjs
 *
 * 可选环境变量：
 *   E2E_GATEWAY_BASE    Caddy/网关地址（设置后才跑 K01 的 HTML 302 /login?next= 子项）
 *   E2E_APPROVERB_USERNAME / E2E_APPROVERB_PASSWORD  第二部门审批人（K03/K06）
 *   E2E_TRIP_A_ID, E2E_PENDING_ID, E2E_APPROVED_ID, E2E_REJECTED_ID, E2E_WITHDRAWN_ID  应用数据夹具
 *   E2E_CREATE_BODY     新建出差申请 JSON（覆盖默认 body）
 *
 * 退出码：0 = 无 FAIL（SKIP 列出）；1 = 有 FAIL；2 = 无法连接 API / 缺必要环境（未执行）。
 */
import { randomUUID } from 'node:crypto';

const BASE = (process.env.E2E_API_BASE || process.env.TEST_API_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '');
const GATEWAY = (process.env.E2E_GATEWAY_BASE || process.env.TEST_GATEWAY_BASE || '').replace(/\/$/, '');
const PASSWORD = process.env.E2E_DEMO_PASSWORD || process.env.DEMO_PASSWORD || '';
const APP_KEY = process.env.E2E_APP_KEY || 'trip-request';
const APP_BASE = `${BASE}/app/${APP_KEY}`;
const DEFAULT_CREATE_BODY = {
  title: 'e2e 出差申请',
  destination: '北京',
  startDate: '2026-12-22',
  endDate: '2026-12-23',
  amount: 100,
};
const CREATE_BODY = process.env.E2E_CREATE_BODY ? JSON.parse(process.env.E2E_CREATE_BODY) : DEFAULT_CREATE_BODY;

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
  let sessionRaw = '';
  let csrfRaw = '';
  for (const c of raw) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    if (c.startsWith('xingyu_session=')) sessionRaw = c;
    if (c.startsWith('xingyu_csrf=')) csrfRaw = c;
  }
  return { raw, jar, sessionRaw, csrfRaw };
}
async function login(username, password = PASSWORD) {
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  const cookies = parseSetCookies(res);
  return { status: res.status, body, jar: cookies.jar, cookies, csrf: body?.csrfToken || cookies.jar.xingyu_csrf || '' };
}
function authHeaders(session, json = true) {
  const h = { cookie: cookieHeader(session.jar), 'x-csrf-token': session.csrf };
  if (json) h['content-type'] = 'application/json';
  return h;
}
async function jsonOf(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function main() {
  // ---- 预检 ----
  try {
    const h = await fetch(`${BASE}/healthz`);
    if (!h.ok) throw new Error(`healthz status ${h.status}`);
  } catch (err) {
    console.error(`无法连接 API ${BASE}：${err instanceof Error ? err.message : err}`);
    console.error('未执行任何用例。先起 API（本机可用 bash scripts/qa/e2e.sh 自动起临时 PG15 + API）。');
    process.exit(2);
  }
  if (!PASSWORD) {
    console.error('E2E_DEMO_PASSWORD 未设置（demo 种子口令），未执行登录相关用例。');
    process.exit(2);
  }

  // OpenAPI 路径探测（护栏/应用路由是否实装）
  let openapiPaths = null;
  try {
    const spec = await fetch(`${BASE}/api/openapi.json`);
    if (spec.ok) {
      const j = await spec.json();
      openapiPaths = j.paths && typeof j.paths === 'object' ? j.paths : null;
    }
  } catch {
    openapiPaths = null;
  }
  // 护栏用例需 POST 操作实装（仅有同路径 GET 不算，例如 GET /api/v1/apps/{key}/deployments 已存在但 POST 护栏未实装）
  const hasPath = (p) => (openapiPaths ? Boolean(openapiPaths[p]?.post) : false);
  const guardReason = (p) =>
    openapiPaths === null
      ? '无法读取 /api/openapi.json（NODE_ENV=production？）→ 无法探测路由，未执行'
      : `路由未实装：OpenAPI 无 POST ${p}`;

  // trip-request 应用路由探测：未登录 POST 若 401 说明路由已挂载，404 说明未实装
  let appProbeStatus = null;
  try {
    const r = await fetch(`${APP_BASE}/api/trips`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    appProbeStatus = r.status;
    await r.arrayBuffer();
  } catch {
    appProbeStatus = null;
  }
  const appReady = appProbeStatus === 401;
  const appReason = `trip-request 应用路由未实装或未部署（POST ${APP_BASE}/api/trips → ${appProbeStatus}，期望 401）`;

  // ---------------------------------------------------------------- 平台基线（当前 main 可跑）
  test('P01', 'healthz 200', async () => {
    const r = await fetch(`${BASE}/healthz`);
    const b = await jsonOf(r);
    assert(r.status === 200 && b?.status === 'ok', `期望 200 {status:ok}，实际 ${r.status} ${JSON.stringify(b)}`);
    return 'GET /healthz';
  });

  test('P02', 'readyz 200（DB 探测）', async () => {
    const r = await fetch(`${BASE}/readyz`);
    const b = await jsonOf(r);
    assert(r.status === 200 && b?.checks?.db === 'ok', `期望 200 db=ok，实际 ${r.status} ${JSON.stringify(b)}`);
    return 'GET /readyz';
  });

  test('P03', '未登录 /me → RFC7807 401 + requestId', async () => {
    const r = await fetch(`${BASE}/api/v1/me`);
    const b = await jsonOf(r);
    const ct = r.headers.get('content-type') || '';
    assert(r.status === 401, `期望 401，实际 ${r.status}`);
    assert(ct.includes('application/problem+json'), `content-type 应为 problem+json，实际 ${ct}`);
    assert(b?.code === 'unauthorized' && b?.status === 401, `body 不符: ${JSON.stringify(b)}`);
    assert(b?.requestId && b.requestId === r.headers.get('x-request-id'), 'requestId 缺失或与 x-request-id 不一致');
    return 'problem+json / unauthorized / requestId 一致';
  });

  test('P04', '无效口令登录 401 + 空 body 422', async () => {
    const bad = await login('admin@example.local', 'wrong-password');
    assert(bad.status === 401 && bad.body?.code === 'unauthorized', `无效口令期望 401 unauthorized，实际 ${bad.status} ${JSON.stringify(bad.body)}`);
    const r = await fetch(`${BASE}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const b = await jsonOf(r);
    const pairs = (b?.errors || []).map((e) => `${e.field}:${e.code}`);
    assert(r.status === 422 && b?.code === 'validation_failed', `空 body 期望 422 validation_failed，实际 ${r.status} ${JSON.stringify(b)}`);
    assert(
      pairs.includes('username:required') && pairs.includes('password:required'),
      `errors 缺 username:required / password:required：${JSON.stringify(pairs)}`,
    );
    return '401 unauthorized；422 validation_failed';
  });

  test('P05', '登录 Cookie（session HttpOnly / csrf 可读）+ /me + CSRF 退出', async () => {
    const s = await login('employee@example.local');
    assert(s.status === 200, `登录期望 200，实际 ${s.status} ${JSON.stringify(s.body)}`);
    assert(s.cookies.sessionRaw.includes('HttpOnly') && s.cookies.sessionRaw.includes('SameSite=Lax'), 'xingyu_session 缺 HttpOnly/SameSite=Lax');
    assert(!s.cookies.csrfRaw.includes('HttpOnly'), 'xingyu_csrf 不应 HttpOnly');
    assert(s.body?.csrfToken && s.body.csrfToken === s.jar.xingyu_csrf, 'csrfToken 与 xingyu_csrf Cookie 不一致');
    const me = await fetch(`${BASE}/api/v1/me`, { headers: authHeaders(s, false) });
    const meBody = await jsonOf(me);
    assert(me.status === 200 && meBody?.email === 'employee@example.local', `/me 期望 employee，实际 ${me.status} ${JSON.stringify(meBody)}`);
    const noCsrf = await fetch(`${BASE}/api/v1/auth/logout`, { method: 'POST', headers: { cookie: cookieHeader(s.jar) } });
    assert(noCsrf.status === 403 && (await jsonOf(noCsrf))?.code === 'csrf_failed', `无 CSRF 退出期望 403 csrf_failed，实际 ${noCsrf.status}`);
    const out = await fetch(`${BASE}/api/v1/auth/logout`, { method: 'POST', headers: authHeaders(s, false) });
    assert(out.status === 204, `logout 期望 204，实际 ${out.status}`);
    const after = await fetch(`${BASE}/api/v1/me`, { headers: authHeaders(s, false) });
    assert(after.status === 401, `退出后 /me 期望 401，实际 ${after.status}`);
    return 'Cookie 属性/CSRF/退出失效';
  });

  // ---------------------------------------------------------------- K01–K08（trip-request 应用）
  test('K01', '未登录写请求 401 + HTML 重定向', async () => {
    if (!appReady) skip(appReason);
    const r = await fetch(`${APP_BASE}/api/trips`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const b = await jsonOf(r);
    assert(r.status === 401, `期望 401，实际 ${r.status}`);
    assert(b?.code === 'unauthorized' && b?.requestId, `RFC7807 unauthorized/requestId 缺失：${JSON.stringify(b)}`);
    if (!GATEWAY) return 'API 401 通过；HTML 302 /login?next= 子项 SKIP（未设 E2E_GATEWAY_BASE，本机未起 Caddy）';
    const h = await fetch(`${GATEWAY}/app/${APP_KEY}/trips`, { redirect: 'manual', headers: { accept: 'text/html' } });
    const loc = h.headers.get('location') || '';
    assert(h.status === 302 && /^\/login\?next=/.test(loc), `期望 302 /login?next=，实际 ${h.status} location=${loc}`);
    return '401 + 302 /login?next=';
  });

  test('K02', 'employee 调审批工具 403 forbidden', async () => {
    if (!appReady) skip(appReason);
    const s = await login('employee@example.local');
    assert(s.status === 200, `employee 登录失败：${s.status}`);
    const r = await fetch(`${APP_BASE}/internal/tools/trip.request.approve`, {
      method: 'POST',
      headers: authHeaders(s),
      body: JSON.stringify({ params: { id: randomUUID() }, confirmationId: randomUUID() }),
    });
    const b = await jsonOf(r);
    assert(r.status === 403, `期望 403，实际 ${r.status} ${JSON.stringify(b)}`);
    assert(b?.code === 'forbidden', `期望 code=forbidden，实际 ${JSON.stringify(b?.code)}`);
    return '403 forbidden（门户候选/denied 文案断言待门户 API 实装）';
  });

  test('K03', 'B 部门审批人看不到 A 部门申请', async () => {
    if (!appReady) skip(appReason);
    const ub = process.env.E2E_APPROVERB_USERNAME;
    const pb = process.env.E2E_APPROVERB_PASSWORD;
    if (!ub || !pb) skip('缺第二部门审批人夹具（E2E_APPROVERB_USERNAME/PASSWORD；当前 seed 仅 approver@example.local）');
    const aId = process.env.E2E_TRIP_A_ID;
    if (!aId) skip('缺应用数据夹具 E2E_TRIP_A_ID（需已部署应用并生成待审批单）');
    const s = await login(ub, pb);
    assert(s.status === 200, `approverB 登录失败：${s.status}`);
    const one = await fetch(`${APP_BASE}/api/trips/${aId}`, { headers: authHeaders(s, false) });
    assert(one.status === 404, `期望 404（跨部门不可见），实际 ${one.status}`);
    const list = await fetch(`${APP_BASE}/api/trips`, { headers: authHeaders(s, false) });
    const lb = await jsonOf(list);
    assert(list.status === 200 && Array.isArray(lb?.items), `列表期望 200 items[]，实际 ${list.status}`);
    assert(!lb.items.some((x) => x.id === aId), '列表泄露了跨部门申请');
    return '详情 404 + 列表 0 行';
  });

  test('K04', '跨租户 0 行 / WITH CHECK / FORCE RLS', async () => {
    skip('已由 apps/api/test/rls.integration.spec.ts ④⑥⑦⑧ 覆盖（真实 PG + REQUIRE_RLS_TESTS=1，CI 强制）；HTTP 层无对应租户切换入口，不在 e2e 重复');
  });

  test('K05', '非法流转 409/422 + 终态无副作用', async () => {
    if (!appReady) skip(appReason);
    const ids = ['E2E_APPROVED_ID', 'E2E_REJECTED_ID', 'E2E_WITHDRAWN_ID'].map((k) => process.env[k]).filter(Boolean);
    if (ids.length < 3) skip('缺终态单据夹具 E2E_APPROVED_ID/E2E_REJECTED_ID/E2E_WITHDRAWN_ID');
    const s = await login('approver@example.local');
    for (const id of ids) {
      const r = await fetch(`${APP_BASE}/api/trips/${id}/approve`, {
        method: 'POST',
        headers: authHeaders(s),
        body: '{}',
      });
      const b = await jsonOf(r);
      assert([409, 422].includes(r.status), `终态单 ${id} 再审批期望 409/422，实际 ${r.status}`);
      assert(['invalid_transition', 'conflict'].includes(b?.code), `终态单 ${id} code 不符：${JSON.stringify(b?.code)}`);
    }
    return '三终态再审批被拒（audit 无副作用断言需 DB 夹具）';
  });

  test('K06', '并发审批仅 1 成功', async () => {
    if (!appReady) skip(appReason);
    const pending = process.env.E2E_PENDING_ID;
    const ub = process.env.E2E_APPROVERB_USERNAME;
    const pb = process.env.E2E_APPROVERB_PASSWORD;
    if (!pending || !ub || !pb) skip('缺夹具：E2E_PENDING_ID + E2E_APPROVERB_USERNAME/PASSWORD（两审批人同部门）');
    const [a, b] = await Promise.all([login('approver@example.local'), login(ub, pb)]);
    assert(a.status === 200 && b.status === 200, '审批人登录失败');
    const post = (s) =>
      fetch(`${APP_BASE}/api/trips/${pending}/approve`, { method: 'POST', headers: authHeaders(s), body: '{}' });
    const [r1, r2] = await Promise.all([post(a), post(b)]);
    const [b1, b2] = await Promise.all([jsonOf(r1), jsonOf(r2)]);
    const statuses = [r1.status, r2.status].sort((x, y) => x - y);
    assert(statuses[0] === 200 && statuses[1] === 409, `期望 [200,409]，实际 ${JSON.stringify(statuses)} bodies=${JSON.stringify([b1, b2])}`);
    const conflict = r1.status === 409 ? b1 : b2;
    assert(conflict?.code === 'conflict', `409 code 期望 conflict，实际 ${JSON.stringify(conflict?.code)}`);
    return '并发 approve → [200,409 conflict]（audit 仅 1 条需 DB 断言）';
  });

  test('K07', '同 Idempotency-Key 重放返回原响应 / 改 body 409', async () => {
    if (!appReady) skip(appReason);
    const s = await login('employee@example.local');
    const key = `e2e-idem-${randomUUID()}`;
    const send = (body) =>
      fetch(`${APP_BASE}/api/trips`, {
        method: 'POST',
        headers: { ...authHeaders(s), 'idempotency-key': key },
        body: JSON.stringify(body),
      });
    const first = await send(CREATE_BODY);
    const fb = await jsonOf(first);
    assert(first.status === 200 || first.status === 201, `首次创建期望 200/201，实际 ${first.status} ${JSON.stringify(fb)}`);
    const replay = await send(CREATE_BODY);
    const rb = await jsonOf(replay);
    assert(replay.status === first.status, `重放状态 ${replay.status} ≠ 首次 ${first.status}`);
    assert(JSON.stringify(rb) === JSON.stringify(fb), '重放响应体与首次不一致');
    const changed = await send({ ...CREATE_BODY, title: '改过的标题' });
    const cb = await jsonOf(changed);
    assert(changed.status === 409, `同 key 不同 body 期望 409，实际 ${changed.status}`);
    assert(cb?.code === 'conflict', `期望 conflict，实际 ${JSON.stringify(cb?.code)}`);
    return '重放同响应 + 改 body 409 conflict';
  });

  test('K08', '非法字段 → 422 validation_failed errors[]', async () => {
    if (!appReady) skip(appReason);
    const s = await login('employee@example.local');
    const bad = [
      ['title', 'x'.repeat(201), 'max_length'],
      ['destination', undefined, 'required'],
      ['status', 'BOGUS', 'enum'],
      ['endDate', '2020-01-01', 'gte'],
      ['amount', 'abc', 'invalid_type'],
    ];
    for (const [field, value, code] of bad) {
      const body = { ...CREATE_BODY, [field]: value };
      const r = await fetch(`${APP_BASE}/api/trips`, {
        method: 'POST',
        headers: authHeaders(s),
        body: JSON.stringify(body),
      });
      const b = await jsonOf(r);
      assert(r.status === 422 && b?.code === 'validation_failed', `${field}=${JSON.stringify(value)} 期望 422 validation_failed，实际 ${r.status} ${JSON.stringify(b)}`);
      assert(
        (b.errors || []).some((e) => e.field === field && e.code === code),
        `${field} 期望 errors[] 含 ${code}，实际 ${JSON.stringify(b.errors)}`,
      );
    }
    return '5 组非法字段均 422';
  });

  // ---------------------------------------------------------------- G01–G03 护栏（直调 API）
  test('G01', 'G2 未确认直调 F20 → 409 guard_plan_not_confirmed', async () => {
    const p = '/api/v1/dev/sessions/{id}/code/generate';
    if (!hasPath(p)) skip(guardReason(p));
    const admin = await login('admin@example.local');
    assert(admin.status === 200, `admin 登录失败 ${admin.status}`);
    const c = await fetch(`${BASE}/api/v1/dev/sessions`, {
      method: 'POST',
      headers: authHeaders(admin),
      body: JSON.stringify({ title: 'e2e guard G01' }),
    });
    const cb = await jsonOf(c);
    assert(c.status === 200 || c.status === 201, `创建 dev session 失败：${c.status} ${JSON.stringify(cb)}`);
    const id = cb?.id ?? cb?.session?.id;
    const r = await fetch(`${BASE}/api/v1/dev/sessions/${id}/code/generate`, {
      method: 'POST',
      headers: authHeaders(admin),
      body: '{}',
    });
    const b = await jsonOf(r);
    assert(r.status === 409 && b?.code === 'guard_plan_not_confirmed', `期望 409 guard_plan_not_confirmed，实际 ${r.status} ${JSON.stringify(b)}`);
    return '409 guard_plan_not_confirmed（dev.guard.violation 审计断言需 DB 夹具）';
  });

  test('G02', 'G4 未确认直调 F16 → 409 guard_test_not_confirmed', async () => {
    const p = '/api/v1/apps/{key}/deployments';
    if (!hasPath(p)) skip(guardReason(p));
    const admin = await login('admin@example.local');
    assert(admin.status === 200, `admin 登录失败 ${admin.status}`);
    const r = await fetch(`${BASE}/api/v1/apps/${APP_KEY}/deployments`, {
      method: 'POST',
      headers: { ...authHeaders(admin), 'idempotency-key': `e2e-g02-${randomUUID()}` },
      body: JSON.stringify({ codeVersionId: randomUUID() }),
    });
    const b = await jsonOf(r);
    assert(r.status === 409 && b?.code === 'guard_test_not_confirmed', `期望 409 guard_test_not_confirmed，实际 ${r.status} ${JSON.stringify(b)}`);
    return '409 guard_test_not_confirmed';
  });

  test('G03', 'G3 驳回版本进测试 / 旧报告部署 → 409 + stale_report', async () => {
    const pTests = '/api/v1/dev/sessions/{id}/tests';
    const pDeploy = '/api/v1/apps/{key}/deployments';
    const missing = [pTests, pDeploy].filter((p) => !hasPath(p));
    if (missing.length > 0) skip(guardReason(missing[0]));
    const admin = await login('admin@example.local');
    assert(admin.status === 200, `admin 登录失败 ${admin.status}`);
    if (!process.env.E2E_REJECTED_SESSION_ID || !process.env.E2E_STALE_CODE_VERSION_ID) {
      skip('路由已实装但缺夹具：E2E_REJECTED_SESSION_ID / E2E_STALE_CODE_VERSION_ID');
    }
    const t = await fetch(`${BASE}/api/v1/dev/sessions/${process.env.E2E_REJECTED_SESSION_ID}/tests`, {
      method: 'POST',
      headers: authHeaders(admin),
      body: '{}',
    });
    const tb = await jsonOf(t);
    assert(t.status === 409 && tb?.code === 'guard_code_not_reviewed', `期望 409 guard_code_not_reviewed，实际 ${t.status} ${JSON.stringify(tb)}`);
    const d = await fetch(`${BASE}/api/v1/apps/${APP_KEY}/deployments`, {
      method: 'POST',
      headers: { ...authHeaders(admin), 'idempotency-key': `e2e-g03-${randomUUID()}` },
      body: JSON.stringify({ codeVersionId: process.env.E2E_STALE_CODE_VERSION_ID }),
    });
    const db = await jsonOf(d);
    assert(d.status === 409 && db?.code === 'stale_report', `期望 409 stale_report，实际 ${d.status} ${JSON.stringify(db)}`);
    return '409 guard_code_not_reviewed + 409 stale_report';
  });

  // ---- 执行 ----
  for (const t of tests) {
    try {
      const detail = await t.fn();
      record('PASS', t.id, t.name, detail || '');
    } catch (err) {
      if (err instanceof Skip) record('SKIP', t.id, t.name, err.message);
      else record('FAIL', t.id, t.name, err instanceof Error ? err.message : String(err));
    }
  }

  console.log('\n================ e2e 汇总 ================');
  for (const r of results) {
    console.log(`${r.status.padEnd(4)} | ${r.id.padEnd(3)} | ${r.name} | ${r.detail}`);
  }
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;
  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`PASS=${passed} FAIL=${failed} SKIP=${skipped}（SKIP = 前置未实装/夹具缺失，未验证，不计通过）`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('e2e 脚本异常：', err);
  process.exit(1);
});
