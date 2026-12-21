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

const bossSchemas = new WeakMap<object, string>();

export function schemaOfBoss(boss: PgBoss | undefined): string {
  const schema = boss ? bossSchemas.get(boss) : undefined;
  return schema && /^[a-z_][a-z0-9_]*$/.test(schema) ? schema : PG_BOSS_SCHEMA;
}

export function createPgBoss(connectionString: string, schema: string = PG_BOSS_SCHEMA): PgBoss {
  // schema 由平台迁移创建并授权（澄清 §1.6）；运行期角色无 CREATE DATABASE，避免 pg-boss 自建 schema。
  const boss = new PgBoss({
    connectionString,
    schema,
    application_name: 'xingyu-queue',
    createSchema: false,
  });
  bossSchemas.set(boss, schema);
  return boss;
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

/** 消费前 Zod parse 失败回调（用于写审计 dev.step.failed；错误仍抛出使 job 失败不重试）。 */
export interface WorkQueueHooks {
  onInvalidPayload?: (ctx: {
    queue: string;
    jobId: string;
    raw: unknown;
    error: unknown;
  }) => Promise<void> | void;
}

/** 注册消费者：消费前再次 Zod parse；不合法直接抛错 → job 失败（retryLimit=0 不重试）。 */
export async function workQueue<P>(
  boss: PgBoss,
  def: QueueDefinition<P>,
  handler: (payload: P, jobId: string) => Promise<void>,
  options: WorkOptions = {},
  hooks: WorkQueueHooks = {},
): Promise<string> {
  return boss.work<P>(def.name, options, async (jobs) => {
    for (const job of jobs) {
      let parsed: P;
      try {
        parsed = def.payloadSchema.parse(job.data);
      } catch (err) {
        if (hooks.onInvalidPayload) {
          try {
            await hooks.onInvalidPayload({ queue: def.name, jobId: job.id, raw: job.data, error: err });
          } catch (hookErr) {
            console.error(
              JSON.stringify({
                level: 'error',
                msg: '[queue] onInvalidPayload hook failed',
                queue: def.name,
                jobId: job.id,
                error: hookErr instanceof Error ? hookErr.message : String(hookErr),
              }),
            );
          }
        }
        throw err;
      }
      await handler(parsed, job.id);
    }
  });
}
