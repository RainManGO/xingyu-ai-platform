import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoginResponse, MeResponse } from '@xingyu/api-types';
import { apiFetch, ApiError, ERROR_MESSAGES } from './client';

function jsonResponse(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  const status = init.status ?? 200;
  const headers = new Headers(init.headers ?? {});
  if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    json: async () => body,
  } as unknown as Response;
}

beforeEach(() => {
  vi.stubGlobal('document', { cookie: '', location: { pathname: '/portal/' } });
  vi.stubGlobal('location', { pathname: '/portal/', assign: vi.fn() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** C7 定稿 22 个错误码（含部署阶段码 alias_conflict）。 */
const C7_CODES = [
  'unauthorized',
  'forbidden',
  'csrf_failed',
  'not_found',
  'validation_failed',
  'conflict',
  'invalid_transition',
  'guard_plan_not_confirmed',
  'guard_code_not_reviewed',
  'guard_test_not_confirmed',
  'stale_report',
  'hash_mismatch',
  'artifact_immutable',
  'artifact_out_of_scope',
  'deploy_in_progress',
  'app_unavailable',
  'file_too_large',
  'quota_exceeded',
  'rate_limited',
  'model_unavailable',
  'internal_error',
  'alias_conflict',
];

describe('ERROR_MESSAGES（C7 22 码）', () => {
  it('恰好覆盖 22 个错误码且文案非空', () => {
    expect(C7_CODES).toHaveLength(22);
    expect(Object.keys(ERROR_MESSAGES).sort()).toEqual([...C7_CODES].sort());
    for (const code of C7_CODES) {
      expect(ERROR_MESSAGES[code].length).toBeGreaterThan(0);
      expect(ERROR_MESSAGES[code]).not.toContain('undefined');
    }
  });

  it('关键文案与交互稿一致', () => {
    expect(ERROR_MESSAGES.forbidden).toBe('无权限执行此操作');
    expect(ERROR_MESSAGES.not_found).toBe('资源不存在或无权访问');
    expect(ERROR_MESSAGES.app_unavailable).toBe('应用暂不可用，请稍后重试');
    expect(ERROR_MESSAGES.rate_limited).toBe('操作太快，请稍后再试');
    expect(ERROR_MESSAGES.unauthorized).toBe('登录状态已过期，请重新登录');
  });

  it('ApiError 保留 code/status/requestId/fieldErrors', () => {
    const err = new ApiError('conflict', ERROR_MESSAGES.conflict, 'req-1', [{ field: 'status', code: 'enum', message: '非法' }], 409);
    expect(err.code).toBe('conflict');
    expect(err.message).toBe('操作冲突，请刷新后重试');
    expect(err.status).toBe(409);
    expect(err.requestId).toBe('req-1');
    expect(err.fieldErrors).toHaveLength(1);
  });
});

describe('apiFetch — 与后端 RFC7807 / CSRF / 登录契约对齐', () => {
  it('写请求自动附带 X-CSRF-Token（取值自可读 cookie xingyu_csrf），并带 Idempotency-Key', async () => {
    vi.stubGlobal('document', { cookie: 'xingyu_csrf=csrf%2Dtoken; other=1' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/api/v1/dev/sessions', {
      method: 'POST',
      body: JSON.stringify({ title: 'x' }),
    }, { idempotencyKey: 'fixed-key' });

    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('X-CSRF-Token')).toBe('csrf-token');
    expect(headers.get('Idempotency-Key')).toBe('fixed-key');
    expect(headers.get('Content-Type')).toContain('application/json');
  });

  it('门户 route 请求体使用契约字段 utterance（非 query）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ type: 'fallback', menu: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await apiFetch<{ type: string }>('/api/v1/portal/route', {
      method: 'POST',
      body: JSON.stringify({ utterance: '我想看我的出差申请' }),
    });
    expect(result.type).toBe('fallback');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toEqual({ utterance: '我想看我的出差申请' });
    expect(body).not.toHaveProperty('query');
  });

  it('RFC7807 problem 解析 code/requestId/errors，并优先使用中文文案', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      type: 'about:blank',
      title: '入参校验失败',
      status: 422,
      detail: '入参校验失败',
      code: 'validation_failed',
      requestId: 'req-body-1',
      errors: [{ field: 'username', code: 'required', message: '字段必填' }],
    }, { status: 422, headers: { 'x-request-id': 'req-header-1' } }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/api/v1/auth/login', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      code: 'validation_failed',
      message: ERROR_MESSAGES.validation_failed,
      requestId: 'req-body-1',
      status: 422,
      fieldErrors: [{ field: 'username', code: 'required', message: '字段必填' }],
    });
  });

  it('requestId 在 problem body 缺失时回退到 X-Request-Id 响应头', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(
      { type: 'about:blank', title: '权限不足', status: 403, detail: '权限不足', code: 'forbidden' },
      { status: 403, headers: { 'x-request-id': 'req-header-2' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/api/v1/me')).rejects.toMatchObject({
      code: 'forbidden',
      requestId: 'req-header-2',
      status: 403,
    });
  });

  it('204 空响应返回 undefined，不尝试解析 JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      headers: new Headers(),
      json: () => { throw new Error('should not parse'); },
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiFetch('/api/v1/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('登录响应字段（csrfToken / expiresAt / permissions）与后端 MeResponse 对齐', async () => {
    const body: LoginResponse = {
      userId: 'user-1', id: 'user-1', email: 'admin@example.local', username: 'admin@example.local',
      displayName: '管理员', tenantId: 'tenant-1', roles: ['platform_admin'], permissions: ['dev.request.create'],
      csrfToken: 'csrf-1', expiresAt: '2026-12-22T00:00:00.000Z',
    };
    expect(body.csrfToken).toBe('csrf-1');
    expect(body.permissions).toContain('dev.request.create');
    const me: MeResponse = body;
    expect(me.userId).toBe('user-1');
  });
});
