import type { FieldError } from '@xingyu/api-types';

/**
 * 运行端 API 薄封装（不抽公共 API client 包）。
 * 同源 Cookie / CSRF / RFC7807 / 401 跳转，类型来自 @xingyu/api-types。
 */

/** RFC7807 22 个错误码的中文文案（C7 errors.md；alias_conflict 为部署阶段码）。 */
export const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: '登录状态已过期，请重新登录',
  forbidden: '无权限执行此操作',
  csrf_failed: '请求校验失败，请刷新页面后重试',
  not_found: '资源不存在或无权访问',
  validation_failed: '提交的内容不符合要求，请检查后重试',
  conflict: '操作冲突，请刷新后重试',
  invalid_transition: '当前状态不允许该操作，请刷新后重试',
  guard_plan_not_confirmed: '方案尚未确认，请先完成方案确认',
  guard_code_not_reviewed: '代码尚未通过审查，请先完成代码审查',
  guard_test_not_confirmed: '测试报告尚未确认，请先确认测试报告',
  stale_report: '代码已变更，测试报告已失效，请重新测试',
  hash_mismatch: '产物校验不一致，请刷新后重试',
  artifact_immutable: '产物已冻结，修改需生成新版本',
  artifact_out_of_scope: '生成物超出允许范围',
  deploy_in_progress: '已有部署正在进行，请稍后再试',
  app_unavailable: '应用暂不可用，请稍后重试',
  file_too_large: '文件过大，超出大小限制',
  quota_exceeded: '已达配额上限，请清理后再试',
  rate_limited: '操作太快，请稍后再试',
  model_unavailable: '智能服务暂不可用，请稍后重试',
  internal_error: '服务异常，请稍后重试',
  alias_conflict: '能力别名与已发布能力冲突',
};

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

/** 后端在 login 与 GET /api/v1/auth/csrf 时下发可读 cookie xingyu_csrf；写请求头名 X-CSRF-Token。 */
function getCsrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)xingyu_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : '';
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const isLoginPage = () => location.pathname === '/login';

function redirectToLogin(): void {
  if (isLoginPage()) return; // 避免 /login 自身 /me 401 的死循环
  const next = location.pathname + location.search;
  location.assign('/login?next=' + encodeURIComponent(next) + '&expired=1');
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 14)}`;
}

export interface ApiFetchOptions {
  /** true → 自动生成 uuid；字符串 → 使用指定 key（如失败重试复用同一 key）。 */
  idempotencyKey?: string | true;
}

export async function apiFetch<T>(url: string, init?: RequestInit, options?: ApiFetchOptions): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) headers.set('Content-Type', 'application/json; charset=utf-8');
  if (WRITE_METHODS.has(method)) {
    headers.set('X-CSRF-Token', getCsrfToken());
    if (options?.idempotencyKey) {
      headers.set('Idempotency-Key', options.idempotencyKey === true ? newIdempotencyKey() : options.idempotencyKey);
    }
  }

  const response = await fetch(url, { ...init, method, headers, credentials: 'same-origin' });
  if (response.status === 401) {
    redirectToLogin();
    throw new ApiError(
      'unauthorized',
      ERROR_MESSAGES.unauthorized,
      response.headers.get('X-Request-Id') ?? undefined,
      undefined,
      401,
    );
  }
  if (!response.ok) {
    const requestId = response.headers.get('X-Request-Id') ?? undefined;
    if (response.status === 204 || !response.headers.get('Content-Type')?.includes('json')) {
      throw new ApiError('internal_error', ERROR_MESSAGES.internal_error, requestId, undefined, response.status);
    }
    let problem: {
      code?: string; detail?: string; title?: string; requestId?: string; errors?: FieldError[];
    };
    try {
      problem = await response.json();
    } catch {
      throw new ApiError('internal_error', ERROR_MESSAGES.internal_error, requestId, undefined, response.status);
    }
    const code = problem.code ?? 'internal_error';
    throw new ApiError(
      code,
      ERROR_MESSAGES[code] ?? problem.detail ?? problem.title ?? ERROR_MESSAGES.internal_error,
      problem.requestId ?? requestId,
      problem.errors,
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** 退出登录：调用 API 后回 /login（失败也回登录页）。 */
export async function logout(): Promise<void> {
  try {
    await apiFetch('/api/v1/auth/logout', { method: 'POST' });
  } catch {
    /* 退出接口不可用时仍回登录页 */
  }
  location.assign('/login');
}
