/**
 * W1-16 runner 骨架服务层：
 * - RUNNER_ROLE=sandbox|deploy（缺失/未知 fail closed）；
 * - 启动：连接 Postgres → 幂等创建本角色队列 → 注册 worker → Docker 可用性仅告警 → 对账桩；
 * - handler：Zod 校验 → 条件更新 claim（0 行幂等 return）→ stub 业务（TODO）→ 条件更新 failed；
 * - 事务只包 DB 状态变更，不包外部（docker）调用。
 */
import { Pool, type PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { startPgBoss, workQueue } from '../queue/boss';
import { createInvalidQueuePayloadAuditor } from '../queue/invalid-payload-audit';
import {
  DEPLOY_QUEUE,
  TEST_RUN_QUEUE,
  deployPayloadSchema,
  testRunPayloadSchema,
  type DeployPayload,
  type TestRunPayload,
} from '../queue/queues';
import { dockerVersion, type DockerExec } from './docker';
import { startReconcileLoop } from './reconcile';

export type RunnerRole = 'sandbox' | 'deploy';

export const RUNNER_QUEUE_NAMES: Record<RunnerRole, string> = {
  sandbox: TEST_RUN_QUEUE.name,
  deploy: DEPLOY_QUEUE.name,
};

export function parseRunnerRole(raw: string | undefined = process.env.RUNNER_ROLE): RunnerRole {
  if (raw === 'sandbox' || raw === 'deploy') return raw;
  const got = raw === undefined ? 'unset' : JSON.stringify(raw);
  throw new Error(`RUNNER_ROLE 必须为 "sandbox" 或 "deploy"（当前 ${got}）`);
}

export interface RunnerConfig {
  role: RunnerRole;
  databaseUrl: string;
  reconcileIntervalMs: number;
  reconcileEnabled: boolean;
  dataDir?: string;
}

export function resolveRunnerConfig(env: NodeJS.ProcessEnv = process.env): RunnerConfig {
  const role = parseRunnerRole(env.RUNNER_ROLE);
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('runner 需要 DATABASE_URL');
  let reconcileIntervalMs = 60_000;
  if (env.RUNNER_RECONCILE_INTERVAL_MS !== undefined && env.RUNNER_RECONCILE_INTERVAL_MS !== '') {
    const parsed = Number(env.RUNNER_RECONCILE_INTERVAL_MS);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`RUNNER_RECONCILE_INTERVAL_MS 非法：${env.RUNNER_RECONCILE_INTERVAL_MS}`);
    }
    reconcileIntervalMs = parsed;
  }
  return {
    role,
    databaseUrl,
    reconcileIntervalMs,
    reconcileEnabled: env.RUNNER_RECONCILE_DISABLED !== '1',
    dataDir: env.XINGYU_DATA_DIR,
  };
}

export interface RunnerLogger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export const consoleLogger: RunnerLogger = {
  info: (message, context) => console.log(JSON.stringify({ level: 'info', msg: message, ...context })),
  warn: (message, context) => console.warn(JSON.stringify({ level: 'warn', msg: message, ...context })),
  error: (message, context) => console.error(JSON.stringify({ level: 'error', msg: message, ...context })),
};

export interface RunnerTask {
  role: RunnerRole;
  id: string;
  tenantId: string;
}

export type RunnerPayload = TestRunPayload | DeployPayload;

/** 入口二次 Zod 校验（workQueue 已 parse 一次；handler 独立调用时也 fail closed）。 */
export function parseRunnerPayload(role: RunnerRole, raw: unknown): RunnerTask {
  if (role === 'sandbox') {
    const payload = testRunPayloadSchema.parse(raw);
    return { role, id: payload.testRunId, tenantId: payload.tenantId };
  }
  const payload = deployPayloadSchema.parse(raw);
  return { role, id: payload.deploymentId, tenantId: payload.tenantId };
}

export interface RunnerStore {
  /** 条件更新待处理态 → 执行中（sandbox: queued→running；deploy: pending→building）。0 行返回 false。 */
  claim(task: RunnerTask): Promise<boolean>;
  /** W1 stub：条件更新执行中 → failed（fail closed，不产出 passed）。0 行返回 false。 */
  finishStub(task: RunnerTask): Promise<boolean>;
}

export const STUB_ERROR_MESSAGE = 'W1 runner stub: execution not implemented';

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

export class PgRunnerStore implements RunnerStore {
  constructor(private readonly pool: Pool) {}

  async claim(task: RunnerTask): Promise<boolean> {
    const sql =
      task.role === 'sandbox'
        ? `UPDATE test_runs
              SET status = 'running', started_at = now()
            WHERE id = $1 AND tenant_id = $2 AND status = 'queued'
            RETURNING id`
        : `UPDATE app_deployments
              SET status = 'building', started_at = now()
            WHERE id = $1 AND tenant_id = $2 AND status = 'pending'
            RETURNING id`;
    const result = await withTenantTx(this.pool, task.tenantId, (client) =>
      client.query(sql, [task.id, task.tenantId]),
    );
    return (result.rowCount ?? 0) === 1;
  }

  async finishStub(task: RunnerTask): Promise<boolean> {
    const sql =
      task.role === 'sandbox'
        ? `UPDATE test_runs
              SET status = 'failed', failure_reason = 'infra', finished_at = now()
            WHERE id = $1 AND tenant_id = $2 AND status = 'running'
            RETURNING id`
        : `UPDATE app_deployments
              SET status = 'failed', error_code = 'internal_error', error_message = $3, finished_at = now()
            WHERE id = $1 AND tenant_id = $2 AND status = 'building'
            RETURNING id`;
    const params =
      task.role === 'sandbox'
        ? [task.id, task.tenantId]
        : [task.id, task.tenantId, STUB_ERROR_MESSAGE];
    const result = await withTenantTx(this.pool, task.tenantId, (client) =>
      client.query(sql, params),
    );
    return (result.rowCount ?? 0) === 1;
  }
}

export type RunnerTaskExecutor = (task: RunnerTask, logger: RunnerLogger) => Promise<void>;

/** W1 stub：不执行真实 docker；TODO(W2 #142) 接入 sandbox 容器组 / deploy 流程。 */
export const stubExecute: RunnerTaskExecutor = async (task, logger) => {
  logger.warn('[runner] TODO(W2): stub executor, no container operation performed', {
    role: task.role,
    taskId: task.id,
  });
};

export interface HandleRunnerMessageDeps {
  store: RunnerStore;
  execute?: RunnerTaskExecutor;
  logger?: RunnerLogger;
}

export interface HandleRunnerMessageResult {
  claimed: boolean;
  finished: boolean;
}

export async function handleRunnerMessage(
  role: RunnerRole,
  rawPayload: unknown,
  deps: HandleRunnerMessageDeps,
): Promise<HandleRunnerMessageResult> {
  const logger = deps.logger ?? consoleLogger;
  const task = parseRunnerPayload(role, rawPayload);
  const claimed = await deps.store.claim(task);
  if (!claimed) {
    logger.info('[runner] task already claimed or not pending, skip', {
      role,
      taskId: task.id,
    });
    return { claimed: false, finished: false };
  }
  // 外部/docker 调用不在 DB 事务内（claim 与 finishStub 各自短事务）。
  await (deps.execute ?? stubExecute)(task, logger);
  const finished = await deps.store.finishStub(task);
  return { claimed: true, finished };
}

export interface StartRunnerOptions {
  env?: NodeJS.ProcessEnv;
  logger?: RunnerLogger;
  pool?: Pool;
  boss?: PgBoss;
  dockerExec?: DockerExec;
  pingDocker?: boolean;
}

export interface RunningRunner {
  role: RunnerRole;
  boss: PgBoss;
  pool: Pool;
  stop(): Promise<void>;
}

export async function startRunner(options: StartRunnerOptions = {}): Promise<RunningRunner> {
  const env = options.env ?? process.env;
  const logger = options.logger ?? consoleLogger;
  const config = resolveRunnerConfig(env);

  logger.info('[runner] starting', { role: config.role, queue: RUNNER_QUEUE_NAMES[config.role] });

  const ownsPool = options.pool === undefined;
  const pool = options.pool ?? new Pool({ connectionString: config.databaseUrl, max: Number(env.DB_POOL_MAX ?? 10) });
  let boss: PgBoss | undefined = options.boss;
  let ownsBoss = false;
  let reconcile: { stop: () => void } | undefined;

  try {
    await pool.query('SELECT 1');
    const queueDef = config.role === 'sandbox' ? TEST_RUN_QUEUE : DEPLOY_QUEUE;
    if (!boss) {
      boss = await startPgBoss(config.databaseUrl, {
        queues: [queueDef],
        onError: (err) => logger.error('[runner] pg-boss error', { role: config.role, error: err.message }),
      });
      ownsBoss = true;
    }
    const store = new PgRunnerStore(pool);
    const workOptions = { localConcurrency: 1, pollingIntervalSeconds: 2 };
    const hooks = { onInvalidPayload: createInvalidQueuePayloadAuditor(pool, logger) };
    if (config.role === 'sandbox') {
      await workQueue(
        boss,
        TEST_RUN_QUEUE,
        (payload) => handleRunnerMessage('sandbox', payload, { store, logger }).then(() => undefined),
        workOptions,
        hooks,
      );
    } else {
      await workQueue(
        boss,
        DEPLOY_QUEUE,
        (payload) => handleRunnerMessage('deploy', payload, { store, logger }).then(() => undefined),
        workOptions,
        hooks,
      );
    }

    if (options.pingDocker !== false) {
      try {
        const version = await dockerVersion(options.dockerExec, 3000);
        logger.info('[runner] docker available', { role: config.role, version });
      } catch (err) {
        // Docker daemon 不可用时仅告警，不阻塞队列注册与空跑（W1-16）。
        logger.warn('[runner] docker unavailable, starting without container operations', {
          role: config.role,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    reconcile = startReconcileLoop({
      role: config.role,
      pool,
      dockerExec: options.dockerExec,
      logger,
      intervalMs: config.reconcileIntervalMs,
      enabled: config.reconcileEnabled,
    });

    logger.info('[runner] started', { role: config.role, queue: RUNNER_QUEUE_NAMES[config.role] });

    let stopped = false;
    const stop = async (): Promise<void> => {
      if (stopped) return;
      stopped = true;
      reconcile?.stop();
      if (ownsBoss) await boss?.stop();
      if (ownsPool) await pool.end();
      logger.info('[runner] stopped', { role: config.role });
    };
    return { role: config.role, boss: boss!, pool, stop };
  } catch (err) {
    reconcile?.stop();
    if (ownsBoss) await boss?.stop().catch(() => undefined);
    if (ownsPool) await pool.end().catch(() => undefined);
    throw err;
  }
}
