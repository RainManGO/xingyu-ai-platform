/**
 * W1-14 · pg-boss + outbox-dispatcher 集成测试（真实 Postgres）。
 *
 * 运行方式（本机 / CI 有 PG 时自动真跑；无 PG 时显式 skip 并打印原因）：
 *   QUEUE_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/xingyu_test \
 *     pnpm --filter @xingyu/api test -- queue.integration
 * 连接串也可取 MIGRATE_DATABASE_URL / DATABASE_URL / TEST_DATABASE_URL（后两者推导 migrator）。
 * REQUIRE_QUEUE_TESTS=1 时不跳过，连不上直接失败。
 *
 * 覆盖：① 测试队列投递 / 消费；② 同 singletonKey 重复投递只执行一次（queued + active）；
 *       ③ 重启后未完成任务重放（queued job 落库，新实例消费一次）；
 *       ④ 条件更新幂等（重复消费同一业务行 0 副作用，模拟 outbox 重投 / 重放）。
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { sendQueueJob, startPgBoss, workQueue } from '../src/queue/boss';
import { testRunPayloadSchema, type QueueDefinition, type TestRunPayload } from '../src/queue/queues';

function resolveTestUrl(): string | undefined {
  const direct =
    process.env.QUEUE_TEST_DATABASE_URL || process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
  if (direct) return direct;
  const app = process.env.TEST_DATABASE_URL;
  if (!app) return undefined;
  return app.replace(/postgresql:\/\/[^@]+@/, 'postgresql://xingyu_migrator:xingyu_migrator@');
}

const TEST_DATABASE_URL = resolveTestUrl();
const TEST_SCHEMA = 'pgboss_w114_test';
const TEST_TABLE = 'w114_idempotency_demo';

const TEST_QUEUE: QueueDefinition<TestRunPayload> = {
  name: 'xingyu.w114.test',
  payloadSchema: testRunPayloadSchema,
  singletonKey: (p) => p.testRunId,
  expireInMinutes: 15,
};

async function waitFor(cond: () => boolean, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 25));
  }
}

const describePg = TEST_DATABASE_URL ? describe : describe.skip;

if (process.env.REQUIRE_QUEUE_TESTS === '1' && !TEST_DATABASE_URL) {
  throw new Error(
    'REQUIRE_QUEUE_TESTS=1 但未设置 QUEUE_TEST_DATABASE_URL / MIGRATE_DATABASE_URL / DATABASE_URL / TEST_DATABASE_URL',
  );
}

describePg('W1-14 pg-boss 队列 / 幂等 / 重放（真实 Postgres）', () => {
  let pool: Pool;
  let boss: PgBoss;
  let connected = false;
  let skipAll = false;
  let skipReason = '';

  const payload = (testRunId = randomUUID()): TestRunPayload => ({
    tenantId: randomUUID(),
    testRunId,
  });

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });
    try {
      await pool.query('SELECT 1');
      connected = true;
    } catch (err) {
      const reason = `[W1-14] 无法连接 QUEUE_TEST_DATABASE_URL，跳过队列集成测试：${String(err)}`;
      if (process.env.REQUIRE_QUEUE_TESTS === '1') throw new Error(reason);
      console.log(reason);
      skipAll = true;
      skipReason = reason;
      return;
    }
    await pool.query(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
    await pool.query(`DROP TABLE IF EXISTS ${TEST_TABLE}`);
    // 运行期角色不自建 schema（迁移负责）；测试用 migrator 显式建测试 schema。
    await pool.query(`CREATE SCHEMA ${TEST_SCHEMA}`);
    boss = await startPgBoss(TEST_DATABASE_URL!, {
      schema: TEST_SCHEMA,
      queues: [TEST_QUEUE],
    });
  }, 30_000);

  afterAll(async () => {
    if (!connected || skipAll) {
      await pool?.end();
      return;
    }
    await boss?.stop();
    await pool.query(`DROP TABLE IF EXISTS ${TEST_TABLE}`);
    await pool.query(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
    await pool.end();
  }, 30_000);

  it('测试 job 可投递 / 消费', async (ctx) => {
    if (skipAll) return ctx.skip();
    const p = payload();
    const received: TestRunPayload[] = [];
    const jobId = await sendQueueJob(boss, TEST_QUEUE, p);
    expect(jobId).toBeTruthy();

    const workerId = await workQueue(
      boss,
      TEST_QUEUE,
      async (data) => {
        received.push(data);
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      await waitFor(() => received.length === 1);
      expect(received[0]).toEqual(p);
    } finally {
      await boss.offWork(TEST_QUEUE.name, { id: workerId, wait: true });
    }
  }, 20_000);

  it('同 singletonKey 重复投递只执行一次（queued 去重）', async (ctx) => {
    if (skipAll) return ctx.skip();
    const p = payload();
    const first = await sendQueueJob(boss, TEST_QUEUE, p);
    const second = await sendQueueJob(boss, TEST_QUEUE, p);
    expect(first).toBeTruthy();
    expect(second).toBeNull();
    expect((await boss.findJobs(TEST_QUEUE.name, { where: { singletonKey: p.testRunId } })).length).toBe(1);

    let count = 0;
    const workerId = await workQueue(
      boss,
      TEST_QUEUE,
      async () => {
        count += 1;
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      await waitFor(() => count === 1);
      await new Promise((r) => setTimeout(r, 600));
      expect(count).toBe(1);
    } finally {
      await boss.offWork(TEST_QUEUE.name, { id: workerId, wait: true });
    }
  }, 20_000);

  it('同 singletonKey 在 active 期间重复投递也只执行一次', async (ctx) => {
    if (skipAll) return ctx.skip();
    const p = payload();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let started = false;
    let count = 0;
    const workerId = await workQueue(
      boss,
      TEST_QUEUE,
      async (data) => {
        if (data.testRunId !== p.testRunId) return;
        started = true;
        count += 1;
        await gate;
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      const first = await sendQueueJob(boss, TEST_QUEUE, p);
      expect(first).toBeTruthy();
      await waitFor(() => started);
      const dup = await sendQueueJob(boss, TEST_QUEUE, p);
      expect(dup).toBeNull();
      release();
      await new Promise((r) => setTimeout(r, 600));
      expect(count).toBe(1);
    } finally {
      release();
      await boss.offWork(TEST_QUEUE.name, { id: workerId, wait: true });
    }
  }, 20_000);

  it('重启后未完成任务重放（新实例消费 queued job 一次）', async (ctx) => {
    if (skipAll) return ctx.skip();
    const p = payload();
    const jobId = await sendQueueJob(boss, TEST_QUEUE, p);
    expect(jobId).toBeTruthy();

    // 模拟进程重启：停掉旧实例（未启动消费者），新建实例后消费落库的 queued job。
    await boss.stop();
    boss = await startPgBoss(TEST_DATABASE_URL!, {
      schema: TEST_SCHEMA,
      queues: [TEST_QUEUE],
    });

    const received: TestRunPayload[] = [];
    const workerId = await workQueue(
      boss,
      TEST_QUEUE,
      async (data) => {
        if (data.testRunId === p.testRunId) received.push(data);
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      await waitFor(() => received.length === 1);
      await new Promise((r) => setTimeout(r, 600));
      expect(received).toHaveLength(1);
      expect(received[0]).toEqual(p);
    } finally {
      await boss.offWork(TEST_QUEUE.name, { id: workerId, wait: true });
    }
  }, 30_000);

  it('条件更新幂等：重复消费同一业务行 0 副作用', async (ctx) => {
    if (skipAll) return ctx.skip();
    await pool.query(
      `CREATE TABLE ${TEST_TABLE} (id uuid PRIMARY KEY, status text NOT NULL, side_effects int NOT NULL DEFAULT 0)`,
    );
    const rowId = randomUUID();
    await pool.query(`INSERT INTO ${TEST_TABLE} (id, status) VALUES ($1, 'pending')`, [rowId]);

    // 消费方模式（W2 澄清 §1.3）：先条件更新 pending → running；0 行直接 return，幂等。
    const handle = async (): Promise<void> => {
      const { rowCount } = await pool.query(
        `UPDATE ${TEST_TABLE} SET status = 'running', side_effects = side_effects + 1
         WHERE id = $1 AND status = 'pending'`,
        [rowId],
      );
      expect(rowCount === 1 || rowCount === 0).toBe(true);
    };

    const processed: string[] = [];
    const workerId = await workQueue(
      boss,
      TEST_QUEUE,
      async (data) => {
        await handle();
        processed.push(data.testRunId);
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      const p1 = payload();
      const p2 = payload(); // 新 singletonKey，模拟重放 / 重复投递（同业务行）
      const job1 = await sendQueueJob(boss, TEST_QUEUE, p1);
      expect(job1).toBeTruthy();
      await waitFor(() => processed.includes(p1.testRunId));
      // 等第一条完成后再发第二条（exclusive 只拦 queued/active，完成后可再次入队 → 模拟重复消费）
      await new Promise((r) => setTimeout(r, 200));
      const job2 = await sendQueueJob(boss, TEST_QUEUE, p2);
      expect(job2).toBeTruthy();
      await waitFor(() => processed.includes(p2.testRunId));
    } finally {
      await boss.offWork(TEST_QUEUE.name, { id: workerId, wait: true });
    }

    const { rows } = await pool.query<{ status: string; side_effects: number }>(
      `SELECT status, side_effects FROM ${TEST_TABLE} WHERE id = $1`,
      [rowId],
    );
    expect(rows[0]).toEqual({ status: 'running', side_effects: 1 });
    expect(skipReason).toBe('');
  }, 30_000);
});
