import { describe, expect, it, vi } from 'vitest';
import type { PgBoss } from 'pg-boss';
import type { Pool, PoolClient } from 'pg';
import {
  ALL_QUEUES,
  DEPLOY_QUEUE,
  PLAN_GENERATE_QUEUE,
  QUEUE_NAMES,
  TEST_RUN_QUEUE,
  deployPayloadSchema,
  planGeneratePayloadSchema,
  testRunPayloadSchema,
} from '../src/queue/queues';
import { sendQueueJob } from '../src/queue/boss';
import { OUTBOX_SOURCES, dispatchOutbox, startOutboxDispatcher } from '../src/queue/outbox-dispatcher';
import { handlePlanGenerateMessage, resolveWorkerConfig } from '../src/worker';

const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('C5 §1 队列 payload 与配置', () => {
  it('三个队列名称与 singletonKey / expireInMinutes 对齐 C5 §1 + W2 澄清 §1', () => {
    expect(QUEUE_NAMES).toEqual({
      planGenerate: 'dev.plan.generate',
      testRun: 'dev.test.run',
      deploy: 'app.deploy',
    });
    expect(ALL_QUEUES).toHaveLength(3);
    expect(PLAN_GENERATE_QUEUE).toMatchObject({ name: 'dev.plan.generate', expireInMinutes: 5 });
    expect(TEST_RUN_QUEUE).toMatchObject({ name: 'dev.test.run', expireInMinutes: 15 });
    expect(DEPLOY_QUEUE).toMatchObject({ name: 'app.deploy', expireInMinutes: 20 });

    expect(PLAN_GENERATE_QUEUE.singletonKey(planGeneratePayloadSchema.parse({
      tenantId: uuid(1), sessionId: uuid(2), specId: uuid(3), planId: uuid(4),
    }))).toBe(uuid(4));
    expect(TEST_RUN_QUEUE.singletonKey(testRunPayloadSchema.parse({
      tenantId: uuid(1), testRunId: uuid(5),
    }))).toBe(uuid(5));
    expect(DEPLOY_QUEUE.singletonKey(deployPayloadSchema.parse({
      tenantId: uuid(1), deploymentId: uuid(6),
    }))).toBe(uuid(6));
  });

  it('payload 缺字段 / 错 UUID 被拒', () => {
    expect(planGeneratePayloadSchema.safeParse({ tenantId: uuid(1) }).success).toBe(false);
    expect(testRunPayloadSchema.safeParse({ tenantId: 'not-uuid', testRunId: uuid(2) }).success).toBe(false);
    expect(deployPayloadSchema.safeParse({ tenantId: uuid(1), deploymentId: 123 }).success).toBe(false);
  });

  it('sendQueueJob 先 Zod 校验，不合法不调用 boss.send', async () => {
    const send = vi.fn();
    const fakeBoss = { send } as unknown as PgBoss;
    await expect(sendQueueJob(fakeBoss, TEST_RUN_QUEUE, { tenantId: uuid(1) })).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();

    send.mockResolvedValue('job-1');
    const id = await sendQueueJob(fakeBoss, TEST_RUN_QUEUE, { tenantId: uuid(1), testRunId: uuid(2) });
    expect(id).toBe('job-1');
    expect(send).toHaveBeenCalledWith(
      'dev.test.run',
      { tenantId: uuid(1), testRunId: uuid(2) },
      { singletonKey: uuid(2), retryLimit: 0, expireInSeconds: 15 * 60 },
    );
  });
});

describe('outbox-dispatcher（mock pg / boss）', () => {
  it('advisory lock 抢不到时跳过本轮，不发任何 job', async () => {
    const query = vi.fn(async () => ({ rows: [{ locked: false }] }));
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
    const send = vi.fn();
    const result = await dispatchOutbox(pool, { send } as unknown as PgBoss, { sources: OUTBOX_SOURCES });
    expect(result.skippedLock).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalled();
  });

  it('扫描 stale 业务行并用 singletonKey 去重语义重发', async () => {
    const planRow = { planId: uuid(11), tenantId: uuid(1), sessionId: uuid(2), specId: uuid(3) };
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('pg_try_advisory_lock')) return { rows: [{ locked: true }] };
      if (sql.includes('FROM design_plans')) return { rows: [planRow] };
      return { rows: [] };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
    const send = vi.fn(async (): Promise<string | null> => 'job-42');
    const source = OUTBOX_SOURCES.find((s) => s.name === 'design_plans')!;

    const first = await dispatchOutbox(pool, { send } as unknown as PgBoss, {
      sources: [source],
      staleSeconds: 30,
      limit: 10,
    });
    expect(first).toMatchObject({ skippedLock: false, scanned: 1, dispatched: 1, deduped: 0, failed: 0 });
    expect(send).toHaveBeenCalledWith(
      'dev.plan.generate',
      planRow,
      { singletonKey: uuid(11), retryLimit: 0, expireInSeconds: 5 * 60 },
    );
    expect(query).toHaveBeenCalledWith(source.staleSql, [30, 10]);

    send.mockResolvedValue(null);
    const second = await dispatchOutbox(pool, { send } as unknown as PgBoss, { sources: [source] });
    expect(second).toMatchObject({ scanned: 1, dispatched: 0, deduped: 1, failed: 0 });
  });
});

describe('worker 入口配置与方案消费占位（F-01）', () => {
  it('resolveWorkerConfig：缺 DATABASE_URL fail closed；默认 5s 开启；env 可调间隔/关闭', () => {
    expect(() => resolveWorkerConfig({})).toThrow(/DATABASE_URL/);
    expect(resolveWorkerConfig({ DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db' })).toEqual({
      databaseUrl: 'postgresql://u:p@127.0.0.1:5432/db',
      outboxIntervalMs: 5000,
      outboxEnabled: true,
    });
    expect(
      resolveWorkerConfig({
        DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db',
        WORKER_OUTBOX_INTERVAL_MS: '1500',
        WORKER_OUTBOX_DISABLED: '1',
      }),
    ).toMatchObject({ outboxIntervalMs: 1500, outboxEnabled: false });
    expect(() =>
      resolveWorkerConfig({ DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db', WORKER_OUTBOX_INTERVAL_MS: '-1' }),
    ).toThrow(/WORKER_OUTBOX_INTERVAL_MS/);
    expect(() =>
      resolveWorkerConfig({ DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db', WORKER_OUTBOX_INTERVAL_MS: 'abc' }),
    ).toThrow(/WORKER_OUTBOX_INTERVAL_MS/);
  });

  it('handlePlanGenerateMessage：Zod 校验后执行 stub，不改状态不写产物', async () => {
    const execute = vi.fn(async () => undefined);
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    await expect(handlePlanGenerateMessage({ tenantId: uuid(1) }, { execute, logger })).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
    const payload = { tenantId: uuid(1), sessionId: uuid(2), specId: uuid(3), planId: uuid(4) };
    await handlePlanGenerateMessage(payload, { execute, logger });
    expect(execute).toHaveBeenCalledWith(payload, logger);
  });
});

describe('outbox-dispatcher 边界与定时器（Q-07 / Q-08）', () => {
  it('Q-07 单行入队失败不阻断其余行和其他 source；onError 收到 {source,row} 且异常不外抛', async () => {
    const planRows = [
      { planId: uuid(11), tenantId: uuid(1), sessionId: uuid(2), specId: uuid(3) },
      { planId: uuid(12), tenantId: uuid(1), sessionId: uuid(2), specId: uuid(3) },
    ];
    const testRow = { testRunId: uuid(21), tenantId: uuid(1) };
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('pg_try_advisory_lock')) return { rows: [{ locked: true }] };
      if (sql.includes('FROM design_plans')) return { rows: planRows };
      if (sql.includes('FROM test_runs')) return { rows: [testRow] };
      return { rows: [] };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
    const boom = new Error('send failed');
    const send = vi.fn(async (_name: string, payload: { planId?: string }) => {
      if (payload.planId === uuid(12)) throw boom;
      return 'job-id';
    });
    const onError = vi.fn();
    const sources = [
      OUTBOX_SOURCES.find((s) => s.name === 'design_plans')!,
      OUTBOX_SOURCES.find((s) => s.name === 'test_runs')!,
    ];

    const result = await dispatchOutbox(pool, { send } as unknown as PgBoss, { sources, onError });
    expect(result).toEqual({ skippedLock: false, scanned: 3, dispatched: 2, deduped: 0, failed: 1 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(boom, { source: 'design_plans', row: planRows[1] });
  });

  it('Q-08 startOutboxDispatcher：首次立即 tick、按间隔触发、stop 后不再触发', async () => {
    vi.useFakeTimers();
    try {
      const query = vi.fn(async (sql: string) =>
        sql.includes('pg_try_advisory_lock') ? { rows: [{ locked: true }] } : { rows: [] },
      );
      const client = { query, release: vi.fn() } as unknown as PoolClient;
      const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
      const boss = { send: vi.fn() } as unknown as PgBoss;
      const dispatcher = startOutboxDispatcher(pool, boss, { intervalMs: 1000, sources: [] });

      expect(pool.connect).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(0);
      expect(query).toHaveBeenCalledWith('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [
        'xingyu:outbox-dispatcher',
      ]);
      expect(client.release).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1000);
      expect(pool.connect).toHaveBeenCalledTimes(2);

      dispatcher.stop();
      await vi.advanceTimersByTimeAsync(5000);
      expect(pool.connect).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q-08 startOutboxDispatcher：上一轮未完成时不重入，完成后下一周期恢复', async () => {
    vi.useFakeTimers();
    try {
      let releaseFirst!: () => void;
      let firstStarted!: () => void;
      const started = new Promise<void>((resolve) => {
        firstStarted = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      let designQueries = 0;
      const query = vi.fn(async (sql: string) => {
        if (sql.includes('pg_try_advisory_lock')) return { rows: [{ locked: true }] };
        if (sql.includes('FROM design_plans')) {
          designQueries += 1;
          if (designQueries === 1) {
            firstStarted();
            await gate;
          }
          return { rows: [] };
        }
        return { rows: [] };
      });
      const client = { query, release: vi.fn() } as unknown as PoolClient;
      const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
      const boss = { send: vi.fn() } as unknown as PgBoss;
      const planSource = OUTBOX_SOURCES.find((s) => s.name === 'design_plans')!;
      const dispatcher = startOutboxDispatcher(pool, boss, { intervalMs: 1000, sources: [planSource] });

      await started;
      await vi.advanceTimersByTimeAsync(1000);
      expect(pool.connect).toHaveBeenCalledTimes(1);
      expect(designQueries).toBe(1);

      releaseFirst();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(pool.connect).toHaveBeenCalledTimes(2);
      expect(designQueries).toBe(2);
      dispatcher.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
