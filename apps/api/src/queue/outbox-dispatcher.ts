import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { schemaOfBoss, sendQueueJob } from './boss';
import {
  DEPLOY_QUEUE,
  PLAN_GENERATE_QUEUE,
  TEST_RUN_QUEUE,
  type QueueDefinition,
} from './queues';

// 异构队列定义集合：payload 在 sendQueueJob 内按各自 schema 校验。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyQueueDefinition = QueueDefinition<any>;

/**
 * outbox-dispatcher 骨架（W2 澄清 §1）：
 * 业务表是事实源；每 5s 扫描「仍为待处理且超过阈值」的业务行，重新 boss.send。
 * 幂等双保险：① pg_try_advisory_lock 防多实例并发扫描；② singletonKey + exclusive 去重；
 * ③ 消费方进入后条件更新（pending/queued → running，0 行直接 return）。
 *
 * 注意：design_plans 的待处理态在 C8 schema 为 ArtifactStatus.draft（未确认）；
 * 阈值取 created_at（三张表均无 updated_at 列）。
 */
export interface OutboxSource {
  name: string;
  queue: AnyQueueDefinition;
  /** $1 = staleSeconds, $2 = limit；返回对象必须包含队列 payload 字段（camelCase 别名）。 */
  staleSql: string;
}

export const OUTBOX_SOURCES: OutboxSource[] = [
  {
    name: 'design_plans',
    queue: PLAN_GENERATE_QUEUE,
    staleSql: `
      SELECT id AS "planId", tenant_id AS "tenantId", session_id AS "sessionId", spec_id AS "specId"
      FROM design_plans
      WHERE status = 'draft' AND created_at < now() - ($1 * interval '1 second')
        AND NOT EXISTS (
          SELECT 1 FROM pgboss.job j
          WHERE j.name = 'dev.plan.generate'
            AND j.singleton_key = design_plans.id::text
            AND j.state IN ('created', 'retry', 'active', 'completed')
        )
      ORDER BY created_at ASC
      LIMIT $2`,
  },
  {
    name: 'test_runs',
    queue: TEST_RUN_QUEUE,
    staleSql: `
      SELECT id AS "testRunId", tenant_id AS "tenantId"
      FROM test_runs
      WHERE status = 'queued' AND created_at < now() - ($1 * interval '1 second')
        AND NOT EXISTS (
          SELECT 1 FROM pgboss.job j
          WHERE j.name = 'dev.test.run'
            AND j.singleton_key = test_runs.id::text
            AND j.state IN ('created', 'retry', 'active', 'completed')
        )
      ORDER BY created_at ASC
      LIMIT $2`,
  },
  {
    name: 'app_deployments',
    queue: DEPLOY_QUEUE,
    staleSql: `
      SELECT id AS "deploymentId", tenant_id AS "tenantId"
      FROM app_deployments
      WHERE status = 'pending' AND created_at < now() - ($1 * interval '1 second')
        AND NOT EXISTS (
          SELECT 1 FROM pgboss.job j
          WHERE j.name = 'app.deploy'
            AND j.singleton_key = app_deployments.id::text
            AND j.state IN ('created', 'retry', 'active', 'completed')
        )
      ORDER BY created_at ASC
      LIMIT $2`,
  },
];

export interface OutboxDispatcherOptions {
  staleSeconds?: number;
  limit?: number;
  sources?: OutboxSource[];
  onError?: (err: unknown, context: { source: string; row?: unknown }) => void;
}

export interface OutboxDispatchResult {
  skippedLock: boolean;
  dispatched: number;
  deduped: number;
  failed: number;
  scanned: number;
}

const OUTBOX_LOCK_KEY = 'xingyu:outbox-dispatcher';

const SAFE_SCHEMA_RE = /^[a-z_][a-z0-9_]*$/;

/**
 * R-6：解析 pg-boss job 表实际所在 schema。
 * 已知 boss 优先；测试/假 boss 或未初始化 pg-boss 时回退查找 pgboss* schema 中的 job 表；
 * 全部探测失败时保持默认 pgboss.job。
 */
async function resolveJobRelation(client: PoolClient, boss: PgBoss): Promise<string> {
  const known = schemaOfBoss(boss);
  // 只选当前连接可读的 job 表：测试/多 schema 下同名表可能属于其他角色。
  const { rows } = await client.query<{ reg: string | null; readable: boolean }>(
    `SELECT to_regclass($1)::text AS reg,
            CASE WHEN to_regclass($1) IS NULL THEN false
                 ELSE has_table_privilege(current_user, to_regclass($1), 'SELECT') END AS readable`,
    [`${known}.job`],
  );
  if (rows[0]?.reg && rows[0]?.readable) return `${known}.job`;
  const { rows: candidates } = await client.query<{ schema: string }>(
    `SELECT n.nspname AS schema
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relname = 'job' AND c.relkind IN ('r', 'p') AND n.nspname LIKE 'pgboss%'
       AND has_table_privilege(current_user, c.oid, 'SELECT')
     ORDER BY CASE WHEN n.nspname = $1 THEN 0 ELSE 1 END, n.nspname
     LIMIT 1`,
    [known],
  );
  const found = candidates[0]?.schema;
  return found && SAFE_SCHEMA_RE.test(found) ? `${found}.job` : 'pgboss.job';
}

async function withAdvisoryLock<T>(
  client: PoolClient,
  key: string,
  fn: () => Promise<T>,
): Promise<T | null> {
  const { rows } = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
    [key],
  );
  if (!rows[0]?.locked) return null;
  try {
    return await fn();
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [key]);
  }
}

export async function dispatchOutbox(
  pool: Pool,
  boss: PgBoss,
  options: OutboxDispatcherOptions = {},
): Promise<OutboxDispatchResult> {
  const staleSeconds = options.staleSeconds ?? 60;
  const limit = options.limit ?? 100;
  const sources = options.sources ?? OUTBOX_SOURCES;
  const onError = options.onError ?? ((err, ctx) => console.error('[outbox] dispatch failed', ctx, err));

  const result: OutboxDispatchResult = { skippedLock: true, dispatched: 0, deduped: 0, failed: 0, scanned: 0 };
  const client = await pool.connect();
  try {
    const locked = await withAdvisoryLock(client, OUTBOX_LOCK_KEY, async () => {
      // 平台表 FORCE RLS：扫描跨租户业务行需系统上下文（事务本地，仅包扫描查询，不包 boss.send）。
      await client.query('BEGIN');
      const batches: Array<{ source: OutboxSource; rows: unknown[] }> = [];
      try {
        await client.query("SELECT set_config('app.is_system', 'true', true)");
        const jobRelation = await resolveJobRelation(client, boss);
        for (const source of sources) {
          const sql =
            jobRelation === 'pgboss.job'
              ? source.staleSql
              : source.staleSql.replace(/\bpgboss\.job\b/g, jobRelation);
          const { rows } = await client.query(sql, [staleSeconds, limit]);
          batches.push({ source, rows });
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }

      for (const { source, rows } of batches) {
        result.scanned += rows.length;
        for (const row of rows) {
          try {
            const jobId = await sendQueueJob(boss, source.queue, row);
            if (jobId) result.dispatched += 1;
            else result.deduped += 1;
          } catch (err) {
            result.failed += 1;
            onError(err, { source: source.name, row });
          }
        }
      }
      return true;
    });
    result.skippedLock = locked === null;
  } finally {
    client.release();
  }
  return result;
}

/** 启动定时扫描（默认 5s）；返回 stop 句柄。 */
export function startOutboxDispatcher(
  pool: Pool,
  boss: PgBoss,
  options: OutboxDispatcherOptions & { intervalMs?: number } = {},
): { stop: () => void } {
  const intervalMs = options.intervalMs ?? 5000;
  const onError =
    options.onError ??
    ((err: unknown, context: { source: string; row?: unknown }) =>
      console.error('[outbox] dispatch failed', context, err));
  let running = false;
  const tick = (): void => {
    if (running) return;
    running = true;
    void dispatchOutbox(pool, boss, options)
      .catch((err: unknown) => onError(err, { source: 'tick' }))
      .finally(() => {
        running = false;
      });
  };
  const timer = setInterval(tick, intervalMs);
  tick();
  return { stop: () => clearInterval(timer) };
}
