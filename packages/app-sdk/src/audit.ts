import type { AuditResult, AuditEventInput, Tx } from './types';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toJsonParam(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value);
}

async function currentTenantId(tx: Tx): Promise<string> {
  const rows = await tx.$queryRawUnsafe<Array<{ tenant_id: string | null }>>(
    "SELECT NULLIF(current_setting('app.tenant_id', true), '') AS tenant_id",
  );
  const tenantId = rows[0]?.tenant_id;
  if (!tenantId) {
    throw new Error('missing app.tenant_id GUC; call inside withUserContext/withSystemContext');
  }
  return tenantId;
}

/**
 * 写 public.audit_events（同事务，追加只写）。
 *
 * 契约/表结构差异（已在阶段报告记录，不改冻结 schema）：
 * - C2 AuditEventInput 有 confirmationId，但 C8/Prisma audit_events 无 confirmation_id 列；
 *   原样归入 params JSON（params.confirmationId）保留。
 * - C2 result?: unknown，但 audit_events.result 是 AuditResult(success|failure) 枚举；
 *   'success'/'failure' 直接写列，其他值按成功记录并把原值归入 params.result。
 */
export async function auditRecord(tx: Tx, e: AuditEventInput): Promise<void> {
  const tenantId = await currentTenantId(tx);

  const extras: Record<string, unknown> = {};
  if (e.confirmationId !== undefined) extras.confirmationId = e.confirmationId;

  let result: AuditResult | null = null;
  if (e.result === 'success' || e.result === 'failure') {
    result = e.result;
  } else if (e.result !== undefined && e.result !== null) {
    result = 'success';
    extras.result = e.result;
  }

  let params = e.params;
  if (Object.keys(extras).length > 0) {
    if (isPlainObject(params)) params = { ...params, ...extras };
    else if (params === undefined || params === null) params = extras;
    else params = { value: params, ...extras };
  }

  await tx.$executeRawUnsafe(
    `INSERT INTO public.audit_events
       (id, tenant_id, event_type, capability_key, session_id, spec_version, plan_version,
        code_version, test_run_id, deployment_id, result, params, before_data, after_data)
     VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb)`,
    tenantId,
    e.eventType,
    e.capabilityKey ?? null,
    e.sessionId ?? null,
    e.specVersion ?? null,
    e.planVersion ?? null,
    e.codeVersion ?? null,
    e.testRunId ?? null,
    e.deploymentId ?? null,
    result,
    toJsonParam(params),
    toJsonParam(e.beforeData),
    toJsonParam(e.afterData),
  );
}
