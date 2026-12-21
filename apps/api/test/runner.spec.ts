import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  PgRunnerStore,
  RUNNER_QUEUE_NAMES,
  STUB_ERROR_MESSAGE,
  handleRunnerMessage,
  parseRunnerPayload,
  parseRunnerRole,
  resolveRunnerConfig,
  startRunner,
  type RunnerLogger,
  type RunnerStore,
  type RunnerTask,
} from '../src/runner';
import type { DockerExec } from '../src/runner/docker';

const TENANT = '11111111-1111-4111-8111-111111111111';
const TASK_ID = '22222222-2222-4222-8222-222222222222';

function captureLogger(): { logs: Array<{ level: string; message: string; context?: Record<string, unknown> }>; logger: RunnerLogger } {
  const logs: Array<{ level: string; message: string; context?: Record<string, unknown> }> = [];
  const logger: RunnerLogger = {
    info: (message, context) => logs.push({ level: 'info', message, context }),
    warn: (message, context) => logs.push({ level: 'warn', message, context }),
    error: (message, context) => logs.push({ level: 'error', message, context }),
  };
  return { logs, logger };
}

describe('runner RUNNER_ROLE / 配置解析', () => {
  it('仅接受 sandbox / deploy，缺失或未知 fail closed', () => {
    expect(parseRunnerRole('sandbox')).toBe('sandbox');
    expect(parseRunnerRole('deploy')).toBe('deploy');
    for (const bad of [undefined, '', 'worker', 'SANDBOX', 'admin', ' sandbox']) {
      expect(() => parseRunnerRole(bad), String(bad)).toThrow(/RUNNER_ROLE/);
    }
  });

  it('角色到队列映射对齐 C5', () => {
    expect(RUNNER_QUEUE_NAMES).toEqual({ sandbox: 'dev.test.run', deploy: 'app.deploy' });
  });

  it('resolveRunnerConfig 校验 DATABASE_URL 与 reconcile env', () => {
    expect(() => resolveRunnerConfig({ RUNNER_ROLE: 'sandbox' })).toThrow(/DATABASE_URL/);
    expect(resolveRunnerConfig({ RUNNER_ROLE: 'sandbox', DATABASE_URL: 'postgresql://x' })).toMatchObject({
      role: 'sandbox',
      reconcileIntervalMs: 60_000,
      reconcileEnabled: true,
    });
    expect(
      resolveRunnerConfig({
        RUNNER_ROLE: 'deploy',
        DATABASE_URL: 'postgresql://x',
        RUNNER_RECONCILE_INTERVAL_MS: '0',
        RUNNER_RECONCILE_DISABLED: '1',
      }),
    ).toMatchObject({ reconcileIntervalMs: 0, reconcileEnabled: false });
    expect(() =>
      resolveRunnerConfig({ RUNNER_ROLE: 'deploy', DATABASE_URL: 'postgresql://x', RUNNER_RECONCILE_INTERVAL_MS: '-1' }),
    ).toThrow(/RUNNER_RECONCILE_INTERVAL_MS/);
  });

  it('parseRunnerPayload 按角色 Zod 校验', () => {
    expect(parseRunnerPayload('sandbox', { tenantId: TENANT, testRunId: TASK_ID })).toEqual({
      role: 'sandbox',
      id: TASK_ID,
      tenantId: TENANT,
    });
    expect(parseRunnerPayload('deploy', { tenantId: TENANT, deploymentId: TASK_ID })).toEqual({
      role: 'deploy',
      id: TASK_ID,
      tenantId: TENANT,
    });
    expect(() => parseRunnerPayload('sandbox', { tenantId: TENANT })).toThrow();
    expect(() => parseRunnerPayload('deploy', { tenantId: TENANT, testRunId: TASK_ID })).toThrow();
    expect(() => parseRunnerPayload('sandbox', { tenantId: 'not-uuid', testRunId: TASK_ID })).toThrow();
  });
});

describe('runner handler 条件更新幂等（mock store）', () => {
  function fakeStore(claimResult: boolean, finishResult = true) {
    const events: string[] = [];
    const store: RunnerStore = {
      claim: vi.fn(async (task: RunnerTask) => {
        events.push(`claim:${task.role}:${task.id}`);
        return claimResult;
      }),
      finishStub: vi.fn(async (task: RunnerTask) => {
        events.push(`finish:${task.role}:${task.id}`);
        return finishResult;
      }),
    };
    return { store, events };
  }

  it('payload 非法时在 claim 前拒绝', async () => {
    const { store } = fakeStore(true);
    const { logger } = captureLogger();
    await expect(
      handleRunnerMessage('sandbox', { tenantId: TENANT }, { store, logger }),
    ).rejects.toThrow();
    expect(store.claim).not.toHaveBeenCalled();
    expect(store.finishStub).not.toHaveBeenCalled();
  });

  it('claim 0 行时直接 return（重复消费幂等，不执行 stub / 不写终态）', async () => {
    const { store, events } = fakeStore(false);
    const execute = vi.fn(async () => undefined);
    const { logger } = captureLogger();
    const result = await handleRunnerMessage(
      'sandbox',
      { tenantId: TENANT, testRunId: TASK_ID },
      { store, execute, logger },
    );
    expect(result).toEqual({ claimed: false, finished: false });
    expect(execute).not.toHaveBeenCalled();
    expect(events).toEqual([`claim:sandbox:${TASK_ID}`]);
  });

  it('claim 成功 → 外部执行 → stub 终态（顺序明确，DB 事务不包外部调用）', async () => {
    const { store, events } = fakeStore(true);
    const execute = vi.fn(async () => {
      events.push('execute');
    });
    const { logger } = captureLogger();
    const result = await handleRunnerMessage(
      'deploy',
      { tenantId: TENANT, deploymentId: TASK_ID },
      { store, execute, logger },
    );
    expect(result).toEqual({ claimed: true, finished: true });
    expect(events).toEqual([`claim:deploy:${TASK_ID}`, 'execute', `finish:deploy:${TASK_ID}`]);
  });

  it('默认 stub executor 明确 TODO 并 fail closed 落 failed', async () => {
    const { store, events } = fakeStore(true);
    const { logs, logger } = captureLogger();
    const result = await handleRunnerMessage(
      'sandbox',
      { tenantId: TENANT, testRunId: TASK_ID },
      { store, logger },
    );
    expect(result).toEqual({ claimed: true, finished: true });
    expect(events).toEqual([`claim:sandbox:${TASK_ID}`, `finish:sandbox:${TASK_ID}`]);
    expect(logs.some((l) => l.level === 'warn' && l.message.includes('TODO(W2)'))).toBe(true);
  });
});

describe('PgRunnerStore 条件更新 SQL（fake pool）', () => {
  function fakePool(options: { rowCount?: number; failUpdate?: boolean } = {}) {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const client = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
        if (options.failUpdate && sql.startsWith('UPDATE')) throw new Error('update failed');
        if (sql.startsWith('UPDATE')) {
          const rowCount = options.rowCount ?? 1;
          return { rows: rowCount ? [{ id: TASK_ID }] : [], rowCount };
        }
        return { rows: [], rowCount: 0 };
      }),
      release: vi.fn(),
    };
    const pool = { connect: vi.fn(async () => client as unknown as PoolClient) } as unknown as Pool;
    return { pool, client, queries };
  }

  it('sandbox claim 在租户事务内条件更新 queued→running', async () => {
    const { pool, client, queries } = fakePool({ rowCount: 1 });
    const store = new PgRunnerStore(pool);
    await expect(store.claim({ role: 'sandbox', id: TASK_ID, tenantId: TENANT })).resolves.toBe(true);
    expect(queries[0]?.sql).toBe('BEGIN');
    expect(queries[1]?.sql).toContain("set_config('app.tenant_id'");
    expect(queries[1]?.params).toEqual([TENANT]);
    expect(queries[2]?.sql).toMatch(/UPDATE test_runs[\s\S]*status = 'running'[\s\S]*status = 'queued'/);
    expect(queries[2]?.params).toEqual([TASK_ID, TENANT]);
    expect(queries[3]?.sql).toBe('COMMIT');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('deploy claim 条件更新 pending→building；0 行提交并返回 false', async () => {
    const { pool, queries } = fakePool({ rowCount: 0 });
    const store = new PgRunnerStore(pool);
    await expect(store.claim({ role: 'deploy', id: TASK_ID, tenantId: TENANT })).resolves.toBe(false);
    expect(queries[2]?.sql).toMatch(/UPDATE app_deployments[\s\S]*status = 'building'[\s\S]*status = 'pending'/);
    expect(queries[3]?.sql).toBe('COMMIT');
  });

  it('更新异常时 ROLLBACK 并释放连接', async () => {
    const { pool, client, queries } = fakePool({ failUpdate: true });
    const store = new PgRunnerStore(pool);
    await expect(store.claim({ role: 'sandbox', id: TASK_ID, tenantId: TENANT })).rejects.toThrow('update failed');
    expect(queries.some((q) => q.sql === 'ROLLBACK')).toBe(true);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('finishStub 条件更新 failed（sandbox infra / deploy internal_error）', async () => {
    const sandbox = fakePool({ rowCount: 1 });
    await expect(
      new PgRunnerStore(sandbox.pool).finishStub({ role: 'sandbox', id: TASK_ID, tenantId: TENANT }),
    ).resolves.toBe(true);
    expect(sandbox.queries[2]?.sql).toMatch(/UPDATE test_runs[\s\S]*status = 'failed'[\s\S]*failure_reason = 'infra'[\s\S]*status = 'running'/);

    const deploy = fakePool({ rowCount: 1 });
    await expect(
      new PgRunnerStore(deploy.pool).finishStub({ role: 'deploy', id: TASK_ID, tenantId: TENANT }),
    ).resolves.toBe(true);
    expect(deploy.queries[2]?.sql).toMatch(/UPDATE app_deployments[\s\S]*status = 'failed'[\s\S]*status = 'building'/);
    expect(deploy.queries[2]?.params).toEqual([TASK_ID, TENANT, STUB_ERROR_MESSAGE]);
  });
});

describe('startRunner 启动骨架（注入 pool/boss/docker exec）', () => {
  function fakeBoss() {
    const work = vi.fn(
      async (_name: string, _options?: Record<string, unknown>, _handler?: unknown) => 'worker-1',
    );
    const stop = vi.fn(async () => undefined);
    return { boss: { work, stop } as unknown as PgBoss, work, stop };
  }

  function fakePool() {
    const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    const end = vi.fn(async () => undefined);
    return { pool: { query, connect: vi.fn(), end } as unknown as Pool, query, end };
  }

  it.each([
    ['sandbox', 'dev.test.run'],
    ['deploy', 'app.deploy'],
  ] as const)('角色 %s 只注册 %s 队列 consumer，启动日志含 role', async (role, queueName) => {
    const { boss, work } = fakeBoss();
    const { pool } = fakePool();
    const { logs, logger } = captureLogger();
    const exec: DockerExec = async () => ({ stdout: '27.1.0\n', stderr: '' });
    const runner = await startRunner({
      env: { RUNNER_ROLE: role, DATABASE_URL: 'postgresql://x@localhost/db', RUNNER_RECONCILE_INTERVAL_MS: '0' },
      pool,
      boss,
      dockerExec: exec,
      logger,
    });
    expect(runner.role).toBe(role);
    expect(work).toHaveBeenCalledTimes(1);
    expect(work.mock.calls[0]?.[0]).toBe(queueName);
    expect(work.mock.calls[0]?.[1]).toMatchObject({ localConcurrency: 1 });
    expect(logs.some((l) => l.message === '[runner] started' && l.context?.role === role)).toBe(true);
    expect(logs.some((l) => l.message === '[runner] docker available')).toBe(true);
    await runner.stop();
  });

  it('Docker 不可用时仅告警，不阻塞启动（空队列空跑）', async () => {
    const { boss } = fakeBoss();
    const { pool } = fakePool();
    const { logs, logger } = captureLogger();
    const exec: DockerExec = async () => {
      throw new Error('Cannot connect to the Docker daemon');
    };
    const runner = await startRunner({
      env: { RUNNER_ROLE: 'sandbox', DATABASE_URL: 'postgresql://x@localhost/db', RUNNER_RECONCILE_INTERVAL_MS: '0' },
      pool,
      boss,
      dockerExec: exec,
      logger,
    });
    expect(logs.some((l) => l.level === 'warn' && l.message.includes('docker unavailable'))).toBe(true);
    expect(logs.some((l) => l.message === '[runner] started' && l.context?.role === 'sandbox')).toBe(true);
    await runner.stop();
  });

  it('RUNNER_ROLE 缺失/未知时启动失败，不尝试连接/注册队列', async () => {
    const { pool, query } = fakePool();
    const { boss, work } = fakeBoss();
    await expect(
      startRunner({ env: { DATABASE_URL: 'postgresql://x@localhost/db' }, pool, boss }),
    ).rejects.toThrow(/RUNNER_ROLE/);
    await expect(
      startRunner({ env: { RUNNER_ROLE: 'worker', DATABASE_URL: 'postgresql://x@localhost/db' }, pool, boss }),
    ).rejects.toThrow(/RUNNER_ROLE/);
    expect(query).not.toHaveBeenCalled();
    expect(work).not.toHaveBeenCalled();
  });
});
