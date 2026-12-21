import { PgBoss, type WorkOptions } from 'pg-boss';
import { ALL_QUEUES, type QueueConfig, type QueueDefinition } from './queues';

/**
 * pg-boss 初始化（C5 §1 / W2 澄清 §1）：
 * - 独立 schema `pgboss`，与业务表同库；成员/migrate 服务需有该 schema 权限（W2 迁移 GRANT）。
 * - 入队前 Zod 校验；消费前再 parse（invalid → 抛错，队列 retryLimit=0 不重试）。
 * - 队列 retryLimit=0（业务状态机自管重试）；policy=exclusive + singletonKey = 业务主键：
 *   同 singletonKey 在 queued/active 期间重复 send 被 pg-boss 去重（返回 null）。
 */
export const PG_BOSS_SCHEMA = 'pgboss';

export function createPgBoss(connectionString: string, schema: string = PG_BOSS_SCHEMA): PgBoss {
  // schema 由平台迁移创建并授权（澄清 §1.6）；运行期角色无 CREATE DATABASE，避免 pg-boss 自建 schema。
  return new PgBoss({
    connectionString,
    schema,
    application_name: 'xingyu-queue',
    createSchema: false,
  });
}

export async function ensureQueues(
  boss: PgBoss,
  queues: readonly QueueConfig[] = ALL_QUEUES,
): Promise<void> {
  for (const q of queues) {
    await boss.createQueue(q.name, {
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: q.expireInMinutes * 60,
    });
  }
}

export async function startPgBoss(
  connectionString: string,
  options: { schema?: string; queues?: readonly QueueConfig[]; onError?: (err: Error) => void } = {},
): Promise<PgBoss> {
  const boss = createPgBoss(connectionString, options.schema);
  const onError = options.onError ?? ((err: Error) => console.error('[pg-boss] error', err));
  boss.on('error', onError);
  await boss.start();
  await ensureQueues(boss, options.queues ?? ALL_QUEUES);
  return boss;
}

/** 业务事务提交后入队；返回 job id（同 singletonKey 已有 queued/active job 时返回 null）。 */
export async function sendQueueJob<P>(
  boss: PgBoss,
  def: QueueDefinition<P>,
  payload: unknown,
): Promise<string | null> {
  const parsed = def.payloadSchema.parse(payload);
  return boss.send(def.name, parsed as object, {
    singletonKey: def.singletonKey(parsed),
    retryLimit: 0,
    expireInSeconds: def.expireInMinutes * 60,
  });
}

/** 注册消费者：消费前再次 Zod parse；不合法直接抛错 → job 失败（retryLimit=0 不重试）。 */
export async function workQueue<P>(
  boss: PgBoss,
  def: QueueDefinition<P>,
  handler: (payload: P, jobId: string) => Promise<void>,
  options: WorkOptions = {},
): Promise<string> {
  return boss.work<P>(def.name, options, async (jobs) => {
    for (const job of jobs) {
      const parsed = def.payloadSchema.parse(job.data);
      await handler(parsed, job.id);
    }
  });
}
