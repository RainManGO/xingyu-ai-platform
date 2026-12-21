/**
 * C7 §2 错误码表（22 项）—— HTTP 状态 + 中文 title 的单一来源。
 * 全局异常过滤器与业务代码共用，禁止在别处硬编码 code/status/title。
 */
export const ERROR_CODES = {
  unauthorized: { status: 401, title: '未授权' },
  forbidden: { status: 403, title: '权限不足' },
  csrf_failed: { status: 403, title: 'CSRF 校验失败' },
  not_found: { status: 404, title: '资源不存在' },
  validation_failed: { status: 422, title: '入参校验失败' },
  conflict: { status: 409, title: '请求冲突' },
  invalid_transition: { status: 409, title: '状态转移不合法' },
  guard_plan_not_confirmed: { status: 409, title: '方案尚未确认' },
  guard_code_not_reviewed: { status: 409, title: '代码尚未通过评审' },
  guard_test_not_confirmed: { status: 409, title: '测试尚未确认' },
  stale_report: { status: 409, title: '报告已过期' },
  hash_mismatch: { status: 409, title: '哈希不一致' },
  artifact_immutable: { status: 409, title: '产物已冻结不可修改' },
  artifact_out_of_scope: { status: 422, title: '产物超出白名单' },
  deploy_in_progress: { status: 409, title: '已有部署进行中' },
  app_unavailable: { status: 503, title: '应用不可用' },
  file_too_large: { status: 413, title: '文件过大' },
  quota_exceeded: { status: 422, title: '配额超限' },
  rate_limited: { status: 429, title: '请求过于频繁' },
  model_unavailable: { status: 503, title: '模型不可用' },
  internal_error: { status: 500, title: '内部错误' },
  alias_conflict: { status: 422, title: '能力别名冲突' },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

/** 字段级校验错误码（C7 §1 errors[].code）。 */
export const FIELD_ERROR_CODES = [
  'required',
  'invalid_type',
  'gte',
  'lte',
  'min_length',
  'max_length',
  'format',
  'enum',
  'invalid',
] as const;

export type FieldErrorCode = (typeof FIELD_ERROR_CODES)[number];

export type ProblemErrors = {
  field: string;
  code: FieldErrorCode;
  message: string;
};

/** RFC 7807 problem+json 响应体（C7 §1）。 */
export type ProblemDocument = {
  type: 'about:blank';
  title: string;
  status: number;
  detail: string;
  code: ErrorCode;
  requestId: string;
  errors?: ProblemErrors[];
};
