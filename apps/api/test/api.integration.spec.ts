/**
 * W2 核心 API 集成测试（真实 Postgres + xingyu_app 运行角色 + RLS）：
 * auth/session/CSRF/me、dev sessions、files 全链路。
 * 需先迁移并准备角色：见 .github/workflows/ci.yml quality job。
 * 运行：TEST_DATABASE_URL=... MIGRATE_DATABASE_URL=... pnpm --filter @xingyu/api test -- api.integration
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LightMyRequestResponse } from 'fastify';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApp, createFastifyAdapter } from '../src/bootstrap';
import { DEFAULT_DEMO_PASSWORD, seedDatabase } from '../prisma/seed';
import { DevSessionsService } from '../src/dev-sessions/dev-sessions.service';

const TEST_URL = process.env.TEST_DATABASE_URL;
const MIGRATOR_URL = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
if (process.env.REQUIRE_API_TESTS === '1' && (!TEST_URL || !MIGRATOR_URL)) {
  throw new Error('REQUIRE_API_TESTS=1 需注入 TEST_DATABASE_URL 与 MIGRATE_DATABASE_URL');
}
const describePg = TEST_URL && MIGRATOR_URL ? describe : describe.skip;

interface LoginInfo {
  cookie: string;
  csrf: string;
  body: Record<string, unknown>;
}

function setCookies(res: LightMyRequestResponse): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function cookieHeader(pairs: Array<{ name: string; value: string }>): string {
  return pairs.map((p) => `${p.name}=${p.value}`).join('; ');
}

function extractCookies(res: LightMyRequestResponse): { session?: string; csrf?: string; raw: string[] } {
  const raw = setCookies(res);
  const session = raw.find((c) => c.startsWith('xingyu_session='));
  const csrf = raw.find((c) => c.startsWith('xingyu_csrf='));
  return {
    raw,
    session: session ? session.split(';')[0].split('=')[1] : undefined,
    csrf: csrf ? csrf.split(';')[0].split('=')[1] : undefined,
  };
}

function multipart(
  fields: Record<string, string>,
  file: { filename: string; mime: string; data: Buffer } | null,
  boundary = `----xingyu${randomBytes(8).toString('hex')}`,
): { payload: Buffer; contentType: string } {
  const chunks: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.filename}"\r\nContent-Type: ${file.mime}\r\n\r\n`,
      ),
    );
    chunks.push(file.data);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

describePg('W2 核心 API（auth / dev sessions / files，真实 Postgres）', () => {
  let app: NestFastifyApplication;
  let fastify: { inject: (opts: Record<string, unknown>) => Promise<LightMyRequestResponse>; ready: () => Promise<unknown> };
  let adminPool: Pool;
  let fileDir: string;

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

  async function login(username: string, password = DEFAULT_DEMO_PASSWORD): Promise<LoginInfo> {
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password },
    });
    expect(res.statusCode).toBe(200);
    const cookies = extractCookies(res);
    expect(cookies.session).toBeTruthy();
    expect(cookies.csrf).toBeTruthy();
    return {
      cookie: cookieHeader([
        { name: 'xingyu_session', value: cookies.session! },
        { name: 'xingyu_csrf', value: cookies.csrf! },
      ]),
      csrf: cookies.csrf!,
      body: res.json() as Record<string, unknown>,
    };
  }

  beforeAll(async () => {
    adminPool = new Pool({ connectionString: MIGRATOR_URL });
    await seedDatabase(adminPool, { DEMO_SEED: 'true' });

    fileDir = await mkdtemp(path.join(tmpdir(), 'xingyu-files-test-'));
    process.env.DATABASE_URL = TEST_URL;
    process.env.FILE_DATA_DIR = fileDir;
    process.env.FILE_STORAGE_DRIVER = 'local';
    process.env.FILE_MAX_SIZE_MB = '1';
    process.env.ATTACHMENT_MAX_COUNT_PER_REF = '2';
    delete process.env.FILE_MIME_ALLOWLIST;
    delete process.env.TENANT_FILE_QUOTA_MB;

    app = await NestFactory.create<NestFastifyApplication>(AppModule, createFastifyAdapter(), {
      logger: false,
    });
    configureApp(app);
    await app.init();
    fastify = app.getHttpAdapter().getInstance() as unknown as typeof fastify;
    await fastify.ready();
  });

  afterAll(async () => {
    await app?.close();
    await adminPool?.end();
    if (fileDir) await rm(fileDir, { recursive: true, force: true });
  });

  it('healthz / readyz 公开可达，readyz 探测 DB', async () => {
    const h = await fastify.inject({ method: 'GET', url: '/healthz' });
    expect(h.statusCode).toBe(200);
    expect(h.json()).toEqual({ status: 'ok' });
    const r = await fastify.inject({ method: 'GET', url: '/readyz' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ status: 'ready', checks: { db: 'ok' } });
  });

  it('未登录访问 /me 返回 RFC7807 401；无效凭证登录 401；入参校验 422', async () => {
    const me = await fastify.inject({ method: 'GET', url: '/api/v1/me' });
    expect(me.statusCode).toBe(401);
    expect(me.headers['content-type']).toContain('application/problem+json');
    const problem = me.json() as Record<string, unknown>;
    expect(problem).toMatchObject({ type: 'about:blank', status: 401, code: 'unauthorized', title: ERROR_TITLE });
    expect(problem.requestId).toBe(me.headers['x-request-id']);

    const bad = await fastify.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'admin@example.local', password: 'wrong-password' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json()).toMatchObject({ code: 'unauthorized', status: 401 });

    const invalid = await fastify.inject({ method: 'POST', url: '/api/v1/auth/login', payload: {} });
    expect(invalid.statusCode).toBe(422);
    const body = invalid.json() as { code: string; errors: Array<{ field: string; code: string }> };
    expect(body.code).toBe('validation_failed');
    expect(body.errors.map((e) => `${e.field}:${e.code}`)).toEqual(
      expect.arrayContaining(['username:required', 'password:required']),
    );

    const expired = await fastify.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: 'xingyu_session=not-a-real-token' },
    });
    expect(expired.statusCode).toBe(401);
  });

  it('登录下发 Cookie（session HttpOnly / csrf 可读），/me 与 /auth/csrf 正常', async () => {
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'ADMIN@example.local', password: DEFAULT_DEMO_PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    const raw = setCookies(res);
    const session = raw.find((c) => c.startsWith('xingyu_session='))!;
    const csrf = raw.find((c) => c.startsWith('xingyu_csrf='))!;
    expect(session).toContain('HttpOnly');
    expect(session).toContain('SameSite=Lax');
    expect(session).toContain('Path=/');
    expect(csrf).not.toContain('HttpOnly');
    const loginBody = res.json() as { userId: string; permissions: string[]; csrfToken: string };
    expect(loginBody.permissions).toContain('dev.request.create');
    expect(loginBody.csrfToken).toBeTruthy();
    expect(raw.join(';')).not.toContain(loginBody.csrfToken + '; HttpOnly');

    const cookies = extractCookies(res);
    const cookie = cookieHeader([
      { name: 'xingyu_session', value: cookies.session! },
      { name: 'xingyu_csrf', value: cookies.csrf! },
    ]);
    const me = await fastify.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    const meBody = me.json() as { userId: string; permissions: string[]; displayName: string };
    expect(meBody.userId).toBe(loginBody.userId);
    expect(meBody.displayName).toBe('管理员');
    expect(meBody.permissions).toEqual([...meBody.permissions].sort());
    expect(meBody.permissions).toContain('app.deploy');

    const csrfRes = await fastify.inject({ method: 'GET', url: '/api/v1/auth/csrf', headers: { cookie } });
    expect(csrfRes.statusCode).toBe(200);
    expect((csrfRes.json() as { csrfToken: string }).csrfToken).toBe(cookies.csrf);

    // 退出：写方法需 CSRF；退出后会话失效
    const noCsrf = await fastify.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { cookie } });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json()).toMatchObject({ code: 'csrf_failed', status: 403 });
    const wrongCsrf = await fastify.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie, 'x-csrf-token': 'wrong-token' },
    });
    expect(wrongCsrf.statusCode).toBe(403);
    expect(wrongCsrf.json()).toMatchObject({ code: 'csrf_failed' });
    const logout = await fastify.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie, 'x-csrf-token': cookies.csrf! },
    });
    expect(logout.statusCode).toBe(204);
    expect(setCookies(logout).join(';')).toContain('Max-Age=0');
    const after = await fastify.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie } });
    expect(after.statusCode).toBe(401);
  });

  it('dev sessions：权限、CSRF、创建/列表分页/详情/消息与审计', async () => {
    const admin = await login('admin@example.local');
    const employee = await login('employee@example.local');

    // 普通员工无 dev.request.create
    const denied = await fastify.inject({
      method: 'POST',
      url: '/api/v1/dev/sessions',
      headers: { cookie: employee.cookie, 'x-csrf-token': employee.csrf },
      payload: { title: 'x' },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ code: 'forbidden' });

    const missingCsrf = await fastify.inject({
      method: 'POST',
      url: '/api/v1/dev/sessions',
      headers: { cookie: admin.cookie },
      payload: { title: 'no csrf' },
    });
    expect(missingCsrf.statusCode).toBe(403);
    expect(missingCsrf.json()).toMatchObject({ code: 'csrf_failed' });

    const s1 = await fastify.inject({
      method: 'POST',
      url: '/api/v1/dev/sessions',
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload: { title: 'W2 测试会话 A' },
    });
    expect(s1.statusCode).toBe(201);
    const sessionA = s1.json() as { id: string; state: string; title: string; createdBy: string };
    expect(sessionA.state).toBe('DRAFT');
    expect(sessionA.title).toBe('W2 测试会话 A');
    expect(sessionA.createdBy).toBe(admin.body.userId);

    const s2 = await fastify.inject({
      method: 'POST',
      url: '/api/v1/dev/sessions',
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload: { title: 'W2 测试会话 B' },
    });
    expect(s2.statusCode).toBe(201);
    const sessionB = s2.json() as { id: string };

    const audits = await querySystem<{ event_type: string }>(
      'SELECT event_type FROM audit_events WHERE session_id = $1',
      [sessionA.id],
    );
    expect(audits.map((a) => a.event_type)).toContain('dev.session.started');

    // 游标分页：limit=1 两页无重复
    const page1 = await fastify.inject({
      method: 'GET',
      url: '/api/v1/dev/sessions?limit=1',
      headers: { cookie: admin.cookie },
    });
    expect(page1.statusCode).toBe(200);
    const p1 = page1.json() as { items: Array<{ id: string }>; nextCursor: string | null };
    expect(p1.items).toHaveLength(1);
    expect(p1.nextCursor).toBeTruthy();
    const page2 = await fastify.inject({
      method: 'GET',
      url: `/api/v1/dev/sessions?limit=1&cursor=${encodeURIComponent(p1.nextCursor!)}`,
      headers: { cookie: admin.cookie },
    });
    const p2 = page2.json() as { items: Array<{ id: string }>; nextCursor: string | null };
    expect(p2.items).toHaveLength(1);
    expect(p2.items[0].id).not.toBe(p1.items[0].id);
    expect([sessionA.id, sessionB.id]).toContain(p1.items[0].id);

    const detail = await fastify.inject({
      method: 'GET',
      url: `/api/v1/dev/sessions/${sessionA.id}`,
      headers: { cookie: admin.cookie },
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = detail.json() as { state: string; allowedActions: string[]; canDeploy: boolean };
    expect(detailBody.state).toBe('DRAFT');
    expect(detailBody.allowedActions).toEqual(
      expect.arrayContaining(['sendMessage', 'editSpec', 'confirmSpec', 'cancel']),
    );
    expect(detailBody.canDeploy).toBe(false);

    const otherDetail = await fastify.inject({
      method: 'GET',
      url: `/api/v1/dev/sessions/${sessionA.id}`,
      headers: { cookie: employee.cookie },
    });
    expect(otherDetail.statusCode).toBe(404);

    const badCursor = await fastify.inject({
      method: 'GET',
      url: '/api/v1/dev/sessions?cursor=bad!!',
      headers: { cookie: admin.cookie },
    });
    expect(badCursor.statusCode).toBe(422);
    expect(badCursor.json()).toMatchObject({ code: 'validation_failed' });

    const llmService = app.get(DevSessionsService);
    const prevFetch = llmService.fetchImpl;
    const prevEnv = {
      LLM_ENABLED: process.env.LLM_ENABLED,
      LLM_BASE_URL: process.env.LLM_BASE_URL,
      LLM_API_KEY: process.env.LLM_API_KEY,
      LLM_MODEL: process.env.LLM_MODEL,
    };
    process.env.LLM_BASE_URL = 'https://llm.mock.local/v1';
    process.env.LLM_MODEL = 'mock-model';
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_ENABLED;
    llmService.fetchImpl = async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply: '已收到需求', spec: null, missingItems: [] }) } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    try {
      const msg = await fastify.inject({
        method: 'POST',
        url: `/api/v1/dev/sessions/${sessionA.id}/messages`,
        headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
        payload: { content: '我要一个出差申请模块' },
      });
      expect(msg.statusCode).toBe(201);
      expect(msg.json()).toMatchObject({
        sessionId: sessionA.id,
        role: 'user',
        content: '我要一个出差申请模块',
        assistant: { role: 'assistant', content: '已收到需求' },
      });

      const emptyMsg = await fastify.inject({
        method: 'POST',
        url: `/api/v1/dev/sessions/${sessionA.id}/messages`,
        headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
        payload: { content: '   ' },
      });
      expect(emptyMsg.statusCode).toBe(422);
    } finally {
      llmService.fetchImpl = prevFetch;
      for (const [key, value] of Object.entries(prevEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it('files：上传/下载/列表/版本/重命名/归档/删除/限额/越权', async () => {
    const admin = await login('admin@example.local');
    const fileSessionRes = await fastify.inject({
      method: 'POST',
      url: '/api/v1/dev/sessions',
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload: { title: '附件测试会话' },
    });
    expect(fileSessionRes.statusCode).toBe(201);
    const fileSessionId = (fileSessionRes.json() as { id: string }).id;
    const tenantId = admin.body.tenantId as string;

    const png1 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const upload = async (
      fields: Record<string, string>,
      file: { filename: string; mime: string; data: Buffer } | null,
      who: LoginInfo = admin,
    ) => {
      const { payload, contentType } = multipart(fields, file);
      return fastify.inject({
        method: 'POST',
        url: '/api/v1/files',
        payload,
        headers: { cookie: who.cookie, 'x-csrf-token': who.csrf, 'content-type': contentType },
      });
    };

    // 上传 v1
    const up1 = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: '设计图.png', mime: 'image/png', data: png1 },
    );
    expect(up1.statusCode).toBe(201);
    const fileA1 = up1.json() as { id: string; rootId: string; version: number; name: string; mime: string; size: number; status: string; downloadUrl: string };
    expect(fileA1).toMatchObject({ version: 1, name: '设计图.png', mime: 'image/png', size: png1.length, status: 'active' });
    expect(fileA1.downloadUrl).toBe(`/api/v1/files/${fileA1.id}/download`);
    await access(path.join(fileDir, tenantId, fileA1.rootId, '1'));
    const storedKey1 = await querySystem<{ storage_key: string }>(
      'SELECT storage_key FROM file_objects WHERE id = $1',
      [fileA1.id],
    );
    expect(storedKey1[0]?.storage_key).toBe(`${fileA1.rootId}/1`);

    // 列表 + 下载
    const list1 = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files?refType=dev_session&refId=${fileSessionId}`,
      headers: { cookie: admin.cookie },
    });
    expect(list1.statusCode).toBe(200);
    expect((list1.json() as { items: Array<{ id: string }> }).items.map((f) => f.id)).toContain(fileA1.id);

    const dl1 = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files/${fileA1.id}/download`,
      headers: { cookie: admin.cookie },
    });
    expect(dl1.statusCode).toBe(200);
    expect(dl1.rawPayload.equals(png1)).toBe(true);
    expect(dl1.headers['content-type']).toContain('image/png');
    expect(dl1.headers['x-content-type-options']).toBe('nosniff');
    expect(dl1.headers['cache-control']).toBe('private, no-store');
    expect(dl1.headers['content-disposition']).toContain("attachment; filename*=UTF-8''");
    expect(dl1.headers['content-disposition']).toContain(encodeURIComponent('设计图.png'));

    // 非法类型 / 文件名 / 缺文件 / 超限
    const badMime = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: 'x.html', mime: 'text/html', data: Buffer.from('<script>') },
    );
    expect(badMime.statusCode).toBe(422);
    expect((badMime.json() as { code: string }).code).toBe('validation_failed');

    const badName = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: '../evil.png', mime: 'image/png', data: png1 },
    );
    expect(badName.statusCode).toBe(422);
    expect(badName.json()).toMatchObject({ code: 'validation_failed' });

    const missingFile = await upload({ refType: 'dev_session', refId: fileSessionId }, null);
    expect(missingFile.statusCode).toBe(422);

    const tooBig = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: 'big.png', mime: 'image/png', data: Buffer.alloc(1024 * 1024 + 1, 1) },
    );
    expect(tooBig.statusCode).toBe(413);
    expect(tooBig.json()).toMatchObject({ code: 'file_too_large', status: 413 });

    // 超过 multipart parser bodyLimit（FILE_MAX + 1MB）由 Fastify 抛 413 → filter 映射 file_too_large。
    const wayTooBig = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: 'huge.png', mime: 'image/png', data: Buffer.alloc(2 * 1024 * 1024 + 1024, 1) },
    );
    expect(wayTooBig.statusCode).toBe(413);
    expect(wayTooBig.json()).toMatchObject({ code: 'file_too_large', status: 413 });

    // 全局 JSON bodyLimit 为 20MB（非 Fastify 默认 1MiB）：2MB JSON 可解析并进入业务校验，而不是 413。
    const largeJson = await fastify.inject({
      method: 'POST',
      url: '/api/v1/files',
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf, 'content-type': 'application/json' },
      payload: JSON.stringify({ name: 'x'.repeat(2 * 1024 * 1024) }),
    });
    expect(largeJson.statusCode).toBe(422);
    expect(largeJson.json()).toMatchObject({ code: 'validation_failed' });

    // 第二个 root（达到 ATTACHMENT_MAX_COUNT_PER_REF=2）
    const pngB = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 8, 7]);
    const upB = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: 'b.png', mime: 'image/png', data: pngB },
    );
    expect(upB.statusCode).toBe(201);
    const fileB = upB.json() as { id: string; rootId: string };

    const thirdRoot = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: 'c.png', mime: 'image/png', data: pngB },
    );
    expect(thirdRoot.statusCode).toBe(422);
    expect(thirdRoot.json()).toMatchObject({ code: 'quota_exceeded', status: 422 });

    // 新版本（同 rootId，version 2）
    const png2 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8, 9]);
    const up2 = await upload(
      { refType: 'dev_session', refId: fileSessionId, rootId: fileA1.rootId },
      { filename: '设计图-v2.png', mime: 'image/png', data: png2 },
    );
    expect(up2.statusCode).toBe(201);
    const fileA2 = up2.json() as { id: string; rootId: string; version: number; parentFileId: string };
    expect(fileA2).toMatchObject({ rootId: fileA1.rootId, version: 2, parentFileId: fileA1.id });
    const storedKey2 = await querySystem<{ storage_key: string }>(
      'SELECT storage_key FROM file_objects WHERE id = $1',
      [fileA2.id],
    );
    expect(storedKey2[0]?.storage_key).toBe(`${fileA1.rootId}/2`);

    const dl2 = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files/${fileA2.id}/download`,
      headers: { cookie: admin.cookie },
    });
    expect(dl2.statusCode).toBe(200);
    expect(dl2.rawPayload.equals(png2)).toBe(true);

    // 重命名（按 root 最新版本）
    const renamed = await fastify.inject({
      method: 'PATCH',
      url: `/api/v1/files/${fileA1.id}`,
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload: { name: '最终设计图.png' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({ id: fileA2.id, name: '最终设计图.png', version: 2 });

    const badRename = await fastify.inject({
      method: 'PATCH',
      url: `/api/v1/files/${fileA2.id}`,
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload: { name: '../x.png' },
    });
    expect(badRename.statusCode).toBe(422);

    // 归档：不可下载（410）、默认列表不返回、includeArchived=true 返回、不可新版本
    const archived = await fastify.inject({
      method: 'POST',
      url: `/api/v1/files/${fileA1.id}/archive`,
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json()).toMatchObject({ rootId: fileA1.rootId, status: 'archived' });

    const dlArchived = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files/${fileA2.id}/download`,
      headers: { cookie: admin.cookie },
    });
    expect(dlArchived.statusCode).toBe(404);
    expect(dlArchived.headers['content-type']).toContain('application/problem+json');
    expect(dlArchived.json()).toMatchObject({ status: 404, code: 'not_found' });

    const listActive = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files?refType=dev_session&refId=${fileSessionId}`,
      headers: { cookie: admin.cookie },
    });
    const activeIds = (listActive.json() as { items: Array<{ id: string }> }).items.map((f) => f.id);
    expect(activeIds).toEqual([fileB.id]);

    const listAll = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files?refType=dev_session&refId=${fileSessionId}&includeArchived=true`,
      headers: { cookie: admin.cookie },
    });
    const allIds = (listAll.json() as { items: Array<{ id: string }> }).items.map((f) => f.id);
    expect(allIds).toEqual(expect.arrayContaining([fileB.id, fileA1.id, fileA2.id]));

    const versionOnArchived = await upload(
      { refType: 'dev_session', refId: fileSessionId, rootId: fileA1.rootId },
      { filename: 'x.png', mime: 'image/png', data: png2 },
    );
    expect(versionOnArchived.statusCode).toBe(409);
    expect(versionOnArchived.json()).toMatchObject({ code: 'conflict' });

    // 软删 B
    const del = await fastify.inject({
      method: 'DELETE',
      url: `/api/v1/files/${fileB.id}`,
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
    });
    expect(del.statusCode).toBe(204);
    const dlDeleted = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files/${fileB.id}/download`,
      headers: { cookie: admin.cookie },
    });
    expect(dlDeleted.statusCode).toBe(404);

    // 租户配额（运行时调整 env 验证 422 quota_exceeded）
    const secondSession = await fastify.inject({
      method: 'POST',
      url: '/api/v1/dev/sessions',
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload: { title: '配额测试会话' },
    });
    const secondSessionId = (secondSession.json() as { id: string }).id;
    process.env.TENANT_FILE_QUOTA_MB = '0.000001';
    try {
      const quotaHit = await upload(
        { refType: 'dev_session', refId: secondSessionId },
        { filename: 'q.png', mime: 'image/png', data: png2 },
      );
      expect(quotaHit.statusCode).toBe(422);
      expect(quotaHit.json()).toMatchObject({ code: 'quota_exceeded' });
    } finally {
      delete process.env.TENANT_FILE_QUOTA_MB;
    }

    // 越权：无 dev.* 权限的用户不可列出/下载 dev 对象附件
    const employee = await login('employee@example.local');
    const empList = await fastify.inject({
      method: 'GET',
      url: `/api/v1/files?refType=dev_session&refId=${fileSessionId}&includeArchived=true`,
      headers: { cookie: employee.cookie },
    });
    expect(empList.statusCode).toBe(403);
    expect(empList.json()).toMatchObject({ code: 'forbidden' });

    // 审计事件齐全
    const events = await querySystem<{ event_type: string }>(
      `SELECT event_type FROM audit_events WHERE event_type LIKE 'file.%' AND params->>'refId' = $1`,
      [fileSessionId],
    );
    const types = new Set(events.map((e) => e.event_type));
    for (const expected of [
      'file.uploaded',
      'file.version.created',
      'file.downloaded',
      'file.renamed',
      'file.archived',
      'file.deleted',
    ]) {
      expect(types.has(expected)).toBe(true);
    }

    // 并发同一 rootId 上传新版本：租户级 advisory xact lock 串行化版本号，不出现 23505→500。
    const fresh = await upload(
      { refType: 'dev_session', refId: fileSessionId },
      { filename: 'fresh.png', mime: 'image/png', data: png2 },
    );
    expect(fresh.statusCode).toBe(201);
    const freshId = (fresh.json() as { rootId: string; version: number });
    expect(freshId.version).toBe(1);
    const concurrent = await Promise.all([
      upload(
        { refType: 'dev_session', refId: fileSessionId, rootId: freshId.rootId },
        { filename: 'c1.png', mime: 'image/png', data: png2 },
      ),
      upload(
        { refType: 'dev_session', refId: fileSessionId, rootId: freshId.rootId },
        { filename: 'c2.png', mime: 'image/png', data: png2 },
      ),
    ]);
    expect(concurrent.map((r) => r.statusCode).sort()).toEqual([201, 201]);
    const versions = concurrent.map((r) => (r.json() as { version: number }).version).sort();
    expect(versions).toEqual([2, 3]);
  });
});

const ERROR_TITLE = '未授权';
