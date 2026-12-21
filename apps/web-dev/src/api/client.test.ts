import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  vi.stubGlobal('document', { cookie: '' });
  vi.stubGlobal('location', { pathname: '/dev/', assign: vi.fn() });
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

describe('apiFetch — 与后端 RFC7807 / CSRF 对齐', () => {
  it('写请求自动附带 X-CSRF-Token（cookie xingyu_csrf）', async () => {
    vi.stubGlobal('document', { cookie: 'xingyu_csrf=csrf%2Dtoken' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/api/v1/dev/sessions', { method: 'POST', body: '{}' });
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('X-CSRF-Token')).toBe('csrf-token');
  });

  it('RFC7807 problem 解析 code/requestId/errors，中文文案优先', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      type: 'about:blank', title: '入参校验失败', status: 422, detail: '入参校验失败',
      code: 'validation_failed', requestId: 'req-body-1',
      errors: [{ field: 'title', code: 'min_length', message: '标题过短' }],
    }, { status: 422 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiFetch('/api/v1/dev/sessions', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      code: 'validation_failed',
      message: ERROR_MESSAGES.validation_failed,
      requestId: 'req-body-1',
      status: 422,
      fieldErrors: [{ field: 'title', code: 'min_length', message: '标题过短' }],
    });
  });

  it('204 响应返回 undefined', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 204, headers: new Headers(),
      json: () => { throw new Error('should not parse'); },
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiFetch('/api/v1/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });
});
