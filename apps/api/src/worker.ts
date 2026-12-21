/**
 * W2 F-01 worker 入口（架构 §4.5 / §7.3：`node dist/worker.js`）：
 * - pg-boss（schema 由迁移创建）+ 幂等 ensureQueues；
 * - dev.plan.generate 消费者（消费前 Zod parse；不合法标失败并审计 dev.step.failed）；
 * - outbox-dispatcher 定时扫描（默认 5s，WORKER_OUTBOX_INTERVAL_MS / WORKER_OUTBOX_DISABLED 可调）；
 * - cleanup / reconcile 占位（TODO W2）；
 * - fail-closed：缺 DATABASE_URL 明确报错退出 1；SIGINT/SIGTERM 优雅停止退出 0。
 */
import { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { startPgBoss, workQueue, type WorkQueueHooks } from './queue/boss';
import { createInvalidQueuePayloadAuditor } from './queue/invalid-payload-audit';
import { startOutboxDispatcher } from './queue/outbox-dispatcher';
import {
  ALL_QUEUES,
  PLAN_GENERATE_QUEUE,
  planGeneratePayloadSchema,
  type PlanGeneratePayload,
} from './queue/queues';

export {
  createInvalidQueuePayloadAuditor,
  type InvalidQueuePayloadAuditor,
  type InvalidQueuePayloadContext,
} from './queue/invalid-payload-audit';

export interface WorkerConfig {
  databaseUrl: string;
  outboxIntervalMs: number;
  outboxEnabled: boolean;
}

export function resolveWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('worker 需要 DATABASE_URL');
  let outboxIntervalMs = 5000;
  if (env.WORKER_OUTBOX_INTERVAL_MS !== undefined && env.WORKER_OUTBOX_INTERVAL_MS !== '') {
    const parsed = Number(env.WORKER_OUTBOX_INTERVAL_MS);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`WORKER_OUTBOX_INTERVAL_MS 非法：${env.WORKER_OUTBOX_INTERVAL_MS}`);
    }
    outboxIntervalMs = parsed;
  }
  return {
    databaseUrl,
    outboxIntervalMs,
    outboxEnabled: env.WORKER_OUTBOX_DISABLED !== '1',
  };
}

export interface WorkerLogger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export const consoleLogger: WorkerLogger = {
  info: (message, context) => console.log(JSON.stringify({ level: 'info', msg: message, ...context })),
  warn: (message, context) => console.warn(JSON.stringify({ level: 'warn', msg: message, ...context })),
  error: (message, context) => console.error(JSON.stringify({ level: 'error', msg: message, ...context })),
};

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export type PlanGenerateExecutor = (payload: PlanGeneratePayload, logger: WorkerLogger) => Promise<void>;

/**
 * W2 占位：C5 §1 规定 worker 只填 design_plans.content + missingItems，状态由 api 写；
 * C8 ArtifactStatus 仅 draft|confirmed|superseded，没有 running 态，因此这里不改状态、不写假产物。
 * TODO(W2): 生成模板 + 可选 LLM 文本，Zod/artifact-validator 校验后条件更新 draft 行内容；
 * 失败重试（handler 内 2 次退避）与终态由 api/状态机口径落实。状态不变期间 outbox 会按 5s 重扫并去重。
 */
export const stubPlanGenerate: PlanGenerateExecutor = async (payload, logger) => {
  logger.warn('[worker] TODO(W2): dev.plan.generate stub, design_plans left unchanged', {
    tenantId: payload.tenantId,
    planId: payload.planId,
  });
};

export async function handlePlanGenerateMessage(
  rawPayload: unknown,
  deps: { execute?: PlanGenerateExecutor; logger?: WorkerLogger } = {},
): Promise<void> {
  const logger = deps.logger ?? consoleLogger;
  const payload = planGeneratePayloadSchema.parse(rawPayload);
  await (deps.execute ?? stubPlanGenerate)(payload, logger);
}

/** 占位清理（TODO W2）：过期 pg-boss 消息 / 临时目录 / 孤儿容器（label）。 */
export async function runWorkerCleanup(options: { pool: Pool; logger?: WorkerLogger }): Promise<{
  expiredJobs: number;
  removedDirs: number;
  orphanContainers: number;
}> {
  void options;
  // TODO(W2): 清理过期 pg-boss 消息、/data/sandbox 临时目录、按 label 查询孤儿容器/网络。
  return { expiredJobs: 0, removedDirs: 0, orphanContainers: 0 };
}

/** 占位对账（TODO W2）：running 超时 test_runs / 在途 app_deployments 置 failed 并清理孤儿资源。 */
export async function runWorkerReconcile(options: { pool: Pool; logger?: WorkerLogger }): Promise<{
  staleTestRuns: number;
  staleDeployments: number;
  orphanContainers: number;
  orphanNetworks: number;
}> {
  void options;
  // TODO(W2): 以系统上下文扫描超时 running 行 → failed（runner_crash）+ 审计，并清理带 label 的孤儿资源；
  // DB 状态变更与外部清理分开，不把外部调用包进 DB 事务。
  return { staleTestRuns: 0, staleDeployments: 0, orphanContainers: 0, orphanNetworks: 0 };
}

export interface StartWorkerOptions {
  env?: NodeJS.ProcessEnv;
  logger?: WorkerLogger;
  pool?: Pool;
  boss?: PgBoss;
  planExecutor?: PlanGenerateExecutor;
}

export interface RunningWorker {
  boss: PgBoss;
  pool: Pool;
  stop(): Promise<void>;
}

export async function startWorker(options: StartWorkerOptions = {}): Promise<RunningWorker> {
  const env = options.env ?? process.env;
  const logger = options.logger ?? consoleLogger;
  const config = resolveWorkerConfig(env);

  logger.info('[worker] starting', {
    queue: PLAN_GENERATE_QUEUE.name,
    outboxEnabled: config.outboxEnabled,
    outboxIntervalMs: config.outboxIntervalMs,
  });

  const ownsPool = options.pool === undefined;
  const pool = options.pool ?? new Pool({ connectionString: config.databaseUrl, max: Number(env.DB_POOL_MAX ?? 10) });
  let boss: PgBoss | undefined = options.boss;
  let ownsBoss = false;
  let outbox: { stop: () => void } | undefined;

  try {
    await pool.query('SELECT 1');
    if (!boss) {
      boss = await startPgBoss(config.databaseUrl, {
        queues: ALL_QUEUES,
        onError: (err) => logger.error('[worker] pg-boss error', { error: err.message }),
      });
      ownsBoss = true;
    }

    if (config.outboxEnabled) {
      outbox = startOutboxDispatcher(pool, boss, {
        intervalMs: config.outboxIntervalMs,
        onError: (err, context) =>
          logger.error('[worker] outbox dispatch failed', {
            source: context.source,
            error: errorMessage(err),
          }),
      });
    }

    const hooks: WorkQueueHooks = {
      onInvalidPayload: createInvalidQueuePayloadAuditor(pool, logger),
    };
    await workQueue(
      boss,
      PLAN_GENERATE_QUEUE,
      (payload) => handlePlanGenerateMessage(payload, { execute: options.planExecutor, logger }),
      { localConcurrency: 1, pollingIntervalSeconds: 2 },
      hooks,
    );

    logger.info('[worker] started', {
      queue: PLAN_GENERATE_QUEUE.name,
      outboxEnabled: config.outboxEnabled,
      outboxIntervalMs: config.outboxIntervalMs,
    });

    let stopped = false;
    const stop = async (): Promise<void> => {
      if (stopped) return;
      stopped = true;
      outbox?.stop();
      if (ownsBoss) await boss?.stop();
      if (ownsPool) await pool.end();
      logger.info('[worker] stopped');
    };
    return { boss: boss!, pool, stop };
  } catch (err) {
    outbox?.stop();
    if (ownsBoss) await boss?.stop().catch(() => undefined);
    if (ownsPool) await pool.end().catch(() => undefined);
    throw err;
  }
}

export async function main(
  env: NodeJS.ProcessEnv = process.env,
  deps: { logger?: WorkerLogger } = {},
): Promise<void> {
  const logger = deps.logger ?? consoleLogger;
  const worker = await startWorker({ env, logger });

  let stopping = false;
  const onSignal = (signal: NodeJS.Signals): void => {
    if (stopping) return;
    stopping = true;
    process.removeListener('SIGINT', onSigint);
    process.removeListener('SIGTERM', onSigterm);
    logger.info('[worker] signal received, shutting down gracefully', { signal });
    void worker
      .stop()
      .then(() => {
        process.exitCode = 0;
      })
      .catch((err: unknown) => {
        logger.error('[worker] shutdown failed', { error: errorMessage(err) });
        process.exitCode = 1;
      });
  };
  const onSigint = (): void => onSignal('SIGINT');
  const onSigterm = (): void => onSignal('SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
}

export function runCli(): void {
  void main().catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: '[worker] failed to start',
        error: errorMessage(err),
      }),
    );
    process.exit(1);
  });
}

if (require.main === module) {
  runCli();
}
