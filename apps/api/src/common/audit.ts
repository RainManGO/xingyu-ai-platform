import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

/** C8 §5 审计事件写入（xingyu_app 仅 SELECT/INSERT audit_events）。 */
export async function insertAudit(
  client: PoolClient,
  tenantId: string,
  eventType: string,
  params: Record<string, unknown>,
  opts: {
    sessionId?: string;
    result?: 'success' | 'failure';
    actorId?: string;
    capabilityKey?: string | null;
  } = {},
): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO audit_events
       (id, tenant_id, event_type, capability_key, session_id, result, params, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, now())`,
    [
      id,
      tenantId,
      eventType,
      opts.capabilityKey ?? null,
      opts.sessionId ?? null,
      opts.result ?? 'success',
      JSON.stringify(opts.actorId ? { ...params, actorId: opts.actorId } : params),
    ],
  );
  return id;
}
