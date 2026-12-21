import type { components } from './openapi';

export type Problem = components['schemas']['Problem'];
export type FieldError = NonNullable<Problem['errors']>[number];

export type { paths, components, operations } from './openapi';

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface MeResponse {
  userId: string;
  permissions: string[];
  displayName?: string;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface LoginRequest {
  username: string;
  password: string;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface PortalRouteRequest {
  query: string;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface PortalMenuItem {
  key: string;
  name: string;
  type: 'page' | 'tool';
  route?: string;
  capabilityKey?: string;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface PortalClarifyOption {
  label: string;
  capabilityKey?: string;
  params?: Record<string, unknown>;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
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

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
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

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface ConfirmExecuteRequest {
  confirmationId: string;
  comment?: string;
  idempotencyKey?: string;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface Notification {
  id: string;
  type?: string;
  title: string;
  body?: string;
  link?: string;
  readAt?: string | null;
  createdAt: string;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface Todo {
  id: string;
  type?: string;
  title: string;
  status: 'open' | 'done';
  link?: string;
  createdAt: string;
}

/** 占位契约类型：后端未就绪，字段以后羿 OpenAPI 为准。 */
export interface FileObject {
  id: string;
  name: string;
  size: number;
  mimeType?: string;
  updatedAt: string;
  downloadUrl?: string;
}
