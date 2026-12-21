import type { IncomingHttpHeaders } from 'node:http';

export type { IncomingHttpHeaders };

/** C2 §2：网关透传到应用的用户上下文（已验签）。 */
export type UserContext = {
  tenantId: string;
  userId: string;
  permissions: string[];
  roles: string[];
  requestId: string;
  confirmationId?: string;
};

/** C8 §3 NotificationType。 */
export type NotificationType =
  | 'trip.submitted'
  | 'trip.approved'
  | 'trip.rejected'
  | 'trip.withdrawn'
  | 'dev.gate.pending'
  | 'deploy.succeeded'
  | 'deploy.failed'
  | 'todo.assigned'
  | 'todo.reassigned';

/** C8 §3 TodoTaskType。 */
export type TodoType =
  | 'trip_approval'
  | 'dev.spec_confirm'
  | 'dev.plan_confirm'
  | 'dev.code_review'
  | 'dev.test_confirm'
  | 'deploy_failure'
  | 'confirmation_reassigned';

export type AuditResult = 'success' | 'failure';

/**
 * Prisma.TransactionClient 的结构子集（只依赖 SDK 用到的两个 raw 方法）。
 * 不 import @prisma/client：生成应用自己生成 client，平台侧无生成产物也能编译/测试。
 */
export interface Tx {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}

/** PrismaClient 的结构子集（只要求 interactive transaction）。 */
export interface PrismaClient {
  $transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

export type AuditEventInput = {
  eventType: string;
  capabilityKey?: string;
  params?: unknown;
  beforeData?: unknown;
  afterData?: unknown;
  confirmationId?: string;
  result?: unknown;
  sessionId?: string;
  specVersion?: number;
  planVersion?: number;
  codeVersion?: string;
  testRunId?: string;
  deploymentId?: string;
};

export type NotifyInput = {
  tenantId: string;
  userIds: string[];
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  refType: string;
  refId: string;
  dedupeKey: string;
  requiredPermissions?: string[];
};

export type TodoInput = {
  tenantId: string;
  userId: string;
  type: TodoType;
  refType: string;
  refId: string;
  title: string;
  source: 'trip' | 'dev' | 'deploy';
  dueHint?: string;
  requiredPermissions?: string[];
};

export type TodoCompleteInput = {
  refType: string;
  refId: string;
  type?: TodoType;
  userIds?: string[];
};
