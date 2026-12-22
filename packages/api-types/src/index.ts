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
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
}

// ===== 模型配置 / 会话对话 G1 增量类型（C3/C7/C8-2026-12-22-01 权威契约） =====

/** 租户级模型配置（仅 platform_admin，权限 platform.model.manage）。响应永不回显 apiKey / 密文，只给 hasApiKey + apiKeyLast4。 */
export interface ModelConfig {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyLast4: string | null;
  timeoutMs: number;
  isDefault: boolean;
  enabled: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

/** 新增/编辑请求体；apiKey 只写不读，省略 = 无鉴权/不变（空串非法，前端省略）。 */
export interface ModelConfigInput {
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  timeoutMs?: number;
  isDefault?: boolean;
  enabled?: boolean;
}

/** POST /admin/model-configs/:id/test 成功响应；失败为非 2xx 的 503 model_unavailable（RFC7807）。 */
export interface ModelConfigTestResult {
  ok: true;
  latencyMs: number;
  model: string;
}

/** POST /dev/sessions/:id/messages 响应：顶层字段即本轮用户消息（兼容旧单条响应），另带 assistant/spec/missingItems。 */
export interface MessagesSendResult extends DevSessionMessage {
  assistant: DevSessionMessage;
  spec: ModuleSpecVersionDto | null;
  missingItems: string[];
}

/** GET /dev/sessions/:id/spec 与规约写入响应；content 为 JSON 对象，status 仅 draft/confirmed。 */
export interface ModuleSpecVersionDto {
  id: string;
  sessionId: string;
  version: number;
  status: 'draft' | 'confirmed';
  content: Record<string, unknown>;
  contentHash: string;
  missingItems: string[];
  createdBy: string;
  createdAt: string;
}

/** 兼容别名：旧导出名继续指向最终 DTO。 */
export type ModuleSpecDraft = ModuleSpecVersionDto;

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

// ===== C8 平台表只读视图类型（apps/api 尚未提供对应查询端点，供后续对接；字段取自 C8 §2） =====
// 注意：applications.db_password 属平台内部凭据，契约禁止进入 API 响应，故不在此声明。

/** users + user_directory 视图（C8 §1 #1、视图定义见 C4 §5）。 */
export interface AdminUser {
  id: string;
  tenantId: string;
  displayName: string | null;
  email: string | null;
  username: string | null;
  departmentId: string | null;
  departmentName?: string | null;
  status: string;
  roles: string[];
  createdAt: string;
}

/** roles（C8 §1 #4）。 */
export interface AdminRole {
  id: string;
  tenantId: string | null;
  key: string;
  name: string;
  permissions: string[];
}

/** permissions（C8 §1 #3）。 */
export interface AdminPermission {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

/** capabilities（C8 §2.7）。 */
export interface AdminCapability {
  id: string;
  key: string;
  name: string;
  type: 'page' | 'tool';
  permissionCode: string;
  status: 'draft' | 'published' | 'deprecated';
  applicationId: string | null;
  source: 'seed' | 'deployment';
  description?: string;
  createdAt: string;
  updatedAt: string;
}

/** audit_events（C8 §1 #11）；params 中的敏感字段由服务端脱敏。 */
export interface AdminAuditEvent {
  id: string;
  tenantId: string;
  eventType: string;
  actorId: string | null;
  sessionId: string | null;
  capabilityKey?: string | null;
  params?: Record<string, unknown>;
  result?: 'success' | 'failure';
  createdAt: string;
}

/** applications（C8 §2.5，不含 db_password）。 */
export interface AdminApplication {
  id: string;
  tenantId: string;
  key: string;
  name: string;
  status: 'draft' | 'active' | 'offline';
  activeDeploymentId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** app_deployments（C8 §2.5）。 */
export interface AdminDeployment {
  id: string;
  applicationId: string;
  codeVersionId: string;
  mode: 'deploy' | 'rollback';
  status: 'pending' | 'building' | 'migrating' | 'starting' | 'healthy' | 'failed' | 'superseded';
  templateVersion: string;
  imageTag: string;
  errorCode: string | null;
  errorMessage: string | null;
  logsRef: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdBy: string;
  createdAt: string;
}

/** GET /api/v1/app-deployments/:id（契约 §7.11；/apps/:key/deployments/:id/logs 仅后端兼容别名）。 */
export interface DeploymentLogs {
  deploymentId: string;
  items: string[];
  truncated: boolean;
}

/** todo_tasks（C8 §2.6）。 */
export interface AdminTodo {
  id: string;
  tenantId: string;
  userId: string;
  type: string;
  refType: string;
  refId: string;
  title: string;
  source: string;
  status: 'open' | 'done' | 'reassigned';
  dueHint?: string | null;
  doneAt?: string | null;
  reassignedFrom?: string | null;
  createdAt: string;
}

// 以下为门户（portal）类型：apps/api 尚未提供 /api/v1/portal/* 端点，契约取自架构 §8.4 / C7 §3，供 MOCK 使用。
export interface PortalRouteRequest {
  /** 用户话语；架构 §8.4 时序图与 portal.route 审计字段统一称 utterance。 */
  utterance: string;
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

/** 五态返回（架构 §8.4）：以 type 判别；denied 不得携带任何能力细节。 */
export type PortalRouteResult =
  | { type: 'navigate'; capability: { key: string; name: string }; route: string }
  | { type: 'confirm_action'; confirmation: PortalConfirmation }
  | { type: 'clarify'; options: PortalClarifyOption[]; missingParams?: string[] }
  | { type: 'denied'; message: string }
  | { type: 'fallback'; menu: PortalMenuItem[]; degraded?: boolean };

/** POST /api/v1/portal/actions/prepare（C7 §3）：由 route 阶段服务端生成一次性确认单，前端不直接调用。 */
export interface PortalActionPrepareRequest {
  capabilityKey: string;
  params: Record<string, unknown>;
}

/** action_confirmations（C8 §2.8）：status 为 pending/used/expired，有效期 5 分钟。 */
export interface PortalActionConfirmation {
  confirmationId: string;
  capabilityKey: string;
  params: Record<string, unknown>;
  summary: string;
  expiresAt: string;
  status: 'pending' | 'used' | 'expired';
}

/** POST /api/v1/portal/actions/execute（C7 §3 必带 Idempotency-Key 头）。 */
export interface ConfirmExecuteRequest {
  confirmationId: string;
  comment?: string;
}

/** 执行结果（架构 §8.4 时序图：ok + result + auditId）。 */
export interface ConfirmExecuteResult {
  ok: true;
  result?: Record<string, unknown>;
  auditId: string;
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
