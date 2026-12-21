import type { FieldError } from '@xingyu/api-types';

/**
 * 运行端 API 薄封装（不抽公共 API client 包）。
 * 同源 Cookie / CSRF / RFC7807 / 401 跳转，类型来自 @xingyu/api-types。
 */

export class ApiError extends Error {
  readonly code: string;
  readonly requestId?: string;
  readonly fieldErrors?: FieldError[];
  readonly status?: number;

  constructor(code: string, message: string, requestId?: string, fieldErrors?: FieldError[], status?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.requestId = requestId;
    this.fieldErrors = fieldErrors;
    this.status = status;
  }
}

function getCsrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)xingyu_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : '';
  // TODO: CSRF token 由 auth 接口（/api/v1/auth/csrf）下发并写入 cookie；API 未就绪前缺失时传空串。
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const isLoginPage = () => location.pathname === '/login';

function redirectToLogin(): void {
  if (isLoginPage()) return; // 避免 /login 自身 /me 401 的死循环
  const next = location.pathname + location.search;
  location.assign('/login?next=' + encodeURIComponent(next));
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) headers.set('Content-Type', 'application/json; charset=utf-8');
  if (WRITE_METHODS.has(method)) headers.set('X-CSRF-Token', getCsrfToken());

  const response = await fetch(url, { ...init, method, headers, credentials: 'same-origin' });
  if (response.status === 401) {
    redirectToLogin();
    throw new ApiError('unauthorized', '登录状态已过期，请重新登录', response.headers.get('X-Request-Id') ?? undefined, undefined, 401);
  }
  if (!response.ok) {
    const requestId = response.headers.get('X-Request-Id') ?? undefined;
    if (response.status === 204 || !response.headers.get('Content-Type')?.includes('json')) {
      throw new ApiError('internal_error', `请求失败（${response.status}）`, requestId, undefined, response.status);
    }
    let problem: {
      code?: string; detail?: string; title?: string; requestId?: string; errors?: FieldError[];
    };
    try {
      problem = await response.json();
    } catch {
      throw new ApiError('internal_error', `请求失败（${response.status}）`, requestId, undefined, response.status);
    }
    throw new ApiError(
      problem.code ?? 'internal_error',
      problem.detail ?? problem.title ?? '请求失败',
      problem.requestId ?? requestId,
      problem.errors,
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
