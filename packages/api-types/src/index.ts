import type { components } from './openapi';

export type Problem = components['schemas']['Problem'];
export type FieldError = NonNullable<Problem['errors']>[number];

export type { paths, components, operations } from './openapi';

/** GET /api/v1/me 与 POST /api/v1/auth/login 响应共用（apps/api/src/auth/auth.service.ts MeResponse）。 */
export interface MeResponse {
  userId: string;
  id: string;
  email: string | null;
  username: string | null;
  displayName: string | null;
  tenantId: string;
  roles: string[];
  permissions: string[];
}

/** POST /api/v1/auth/login 响应：MeResponse + csrfToken + expiresAt（ISO-8601）。 */
export interface LoginResponse extends MeResponse {
  csrfToken: string;
  expiresAt: string;
}

/** POST /api/v1/auth/login 请求体。 */
export interface LoginRequest {
  username: string;
  password: string;
}

/** GET /api/v1/auth/csrf 响应；token 同时写入可读 cookie xingyu_csrf。 */
export interface CsrfResponse {
  csrfToken: string;
}

/** 游标分页响应（apps/api/src/common/pagination.ts）。 */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** GET /api/v1/dev/sessions 列表项 / POST 创建响应（apps/api/src/dev-sessions）。 */
export interface DevSession {
  id: string;
  title: string | null;
  state: string;
  createdBy: string;
  specId: string | null;
  planId: string | null;
  codeVersionId: string | null;
  testRunId: string | null;
  deploymentId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/v1/dev/sessions/:id 详情：附带 allowedActions / canDeploy。 */
export interface DevSessionDetail extends DevSession {
  allowedActions: string[];
  canDeploy: boolean;
}

/** POST /api/v1/dev/sessions 请求体。 */
export interface DevSessionCreateRequest {
  title?: string;
}

/** POST /api/v1/dev/sessions/:id/messages 请求/响应。 */
export interface DevSessionMessageRequest {
  content: string;
}

export interface DevSessionMessage {
  id: string;
  sessionId: string;
  role: string;
  content: string;
  createdAt: string;
}

/** GET /api/v1/files 列表项 / 上传 / 重命名 / 归档响应（apps/api/src/files）。 */
export interface FileObject {
  id: string;
  rootId: string;
  name: string;
  mime: string;
  mimeType: string;
  size: number;
  version: number;
  parentFileId: string | null;
  refType: string | null;
  refId: string | null;
  uploadedBy: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  downloadUrl: string;
}

/** GET /api/v1/files 查询参数（refType/refId 必填；includeArchived 为 'true'/'false' 字符串）。 */
export interface FileListQuery {
  refType: 'trip_request' | 'dev_session' | 'design_plan' | 'test_report';
  refId: string;
  includeArchived?: 'true' | 'false';
  limit?: number;
  cursor?: string;
}

/** POST /api/v1/files 的 multipart 字段（File 另以 'file' 字段上传）。 */
export interface FileUploadFields {
  refType: FileListQuery['refType'];
  refId: string;
  rootId?: string;
}

/** PATCH /api/v1/files/:id 请求体。 */
export interface FileRenameRequest {
  name: string;
}

// 以下为门户（portal）占位契约：apps/api 尚未提供 /api/v1/portal/* 端点，保持类型供 MOCK 使用。
export interface PortalRouteRequest {
  query: string;
}

export interface PortalMenuItem {
  key: string;
  name: string;
  type: 'page' | 'tool';
  route?: string;
  capabilityKey?: string;
}

export interface PortalClarifyOption {
  label: string;
  capabilityKey?: string;
  params?: Record<string, unknown>;
}

export interface PortalConfirmation {
  confirmationId: string;
  capabilityKey: string;
  capabilityName?: string;
  params?: Record<string, unknown>;
  summary?: string;
  /** 该动作是否必须填写审批意见（reject 必填 / approve 可选）。 */
  commentRequired?: boolean;
  /** ISO-8601；缺省按创建时间 + 5 分钟计。 */
  expiresAt?: string;
}

export interface PortalRouteResult {
  kind: 'navigate' | 'confirm_action' | 'clarify' | 'denied' | 'fallback';
  route?: string;
  capability?: { key: string; name: string };
  confirmation?: PortalConfirmation;
  options?: PortalClarifyOption[];
  missingParams?: string[];
  degraded?: boolean;
  menu?: PortalMenuItem[];
  message?: string;
}

export interface ConfirmExecuteRequest {
  confirmationId: string;
  comment?: string;
  idempotencyKey?: string;
}

// 通知与待办接口后端尚未提供，保持占位类型。
export interface Notification {
  id: string;
  type?: string;
  title: string;
  body?: string;
  link?: string;
  readAt?: string | null;
  createdAt: string;
}

export interface Todo {
  id: string;
  type?: string;
  title: string;
  status: 'open' | 'done';
  link?: string;
  createdAt: string;
}
