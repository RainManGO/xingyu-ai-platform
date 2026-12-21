/**
 * C5 §1：队列 payload 消费前 Zod parse 失败 → job 失败（retryLimit=0 不重试）+ 审计 dev.step.failed
 *（reason=internal_error）。所有队列消费者（worker / runner）共用。
 */
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { insertAudit } from '../common/audit';

const uuidSchema = z.string().uuid();

export interface QueueLogger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface InvalidQueuePayloadContext {
  queue: string;
  jobId: string;
  raw: unknown;
  error: unknown;
}

export type InvalidQueuePayloadAuditor = (ctx: InvalidQueuePayloadContext) => Promise<void>;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function withTenantTx<T>(
  pool: Pool,
  tenantId: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * payload 缺合法 tenantId 时无法归属租户（audit_events.tenant_id NOT NULL + RLS），仅记录错误日志。
 */
export function createInvalidQueuePayloadAuditor(
  pool: Pool,
  logger: QueueLogger,
): InvalidQueuePayloadAuditor {
  return async (ctx) => {
    const rawTenant = typeof ctx.raw === 'object' && ctx.raw !== null && 'tenantId' in ctx.raw
      ? (ctx.raw as { tenantId?: unknown }).tenantId
      : undefined;
    const tenant = uuidSchema.safeParse(rawTenant);
    if (!tenant.success) {
      logger.error('[queue] invalid payload without valid tenantId, audit skipped', {
        queue: ctx.queue,
        jobId: ctx.jobId,
        error: errorMessage(ctx.error),
      });
      return;
    }
    try {
      await withTenantTx(pool, tenant.data, (client) =>
        insertAudit(
          client,
          tenant.data,
          'dev.step.failed',
          {
            reason: 'internal_error',
            queue: ctx.queue,
            jobId: ctx.jobId,
            error: errorMessage(ctx.error),
          },
          { result: 'failure' },
        ),
      );
    } catch (err) {
      logger.error('[queue] failed to write dev.step.failed audit', {
        queue: ctx.queue,
        jobId: ctx.jobId,
        error: errorMessage(err),
      });
    }
  };
}
