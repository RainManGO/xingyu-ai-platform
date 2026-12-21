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
import { OUTBOX_SOURCES, dispatchOutbox } from '../src/queue/outbox-dispatcher';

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
