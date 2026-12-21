import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

/** C8 §5 审计事件写入（xingyu_app 仅 SELECT/INSERT audit_events）。 */
export async function insertAudit(
  client: PoolClient,
  tenantId: string,
  eventType: string,
  params: Record<string, unknown>,
  opts: { sessionId?: string; result?: 'success' | 'failure' } = {},
): Promise<void> {
  await client.query(
    `INSERT INTO audit_events (id, tenant_id, event_type, session_id, result, params, created_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, now())`,
    [randomUUID(), tenantId, eventType, opts.sessionId ?? null, opts.result ?? 'success', JSON.stringify(params)],
  );
}
