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
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client, Pool, type PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { sendQueueJob, startPgBoss, workQueue } from '../src/queue/boss';
import {
  ALL_QUEUES,
  DEPLOY_QUEUE,
  PLAN_GENERATE_QUEUE,
  TEST_RUN_QUEUE,
  deployPayloadSchema,
  planGeneratePayloadSchema,
  testRunPayloadSchema,
  type DeployPayload,
  type PlanGeneratePayload,
  type QueueDefinition,
  type TestRunPayload,
} from '../src/queue/queues';
import { OUTBOX_SOURCES, dispatchOutbox } from '../src/queue/outbox-dispatcher';
import { createInvalidQueuePayloadAuditor } from '../src/worker';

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

const EXPIRE_QUEUE: QueueDefinition<TestRunPayload> = {
  name: 'xingyu.w116.expire',
  payloadSchema: testRunPayloadSchema,
  singletonKey: (p) => p.testRunId,
  expireInMinutes: 1 / 60,
};

const OUTBOX_TENANT = 'dddddddd-4444-4444-8444-444444444444';
const OUTBOX_USER = 'dddddddd-4444-4444-8444-4444444444a1';
const OUTBOX_LOCK_KEY = 'xingyu:outbox-dispatcher';
const PLAN_SOURCE = OUTBOX_SOURCES.find((s) => s.name === 'design_plans')!;
const TEST_RUN_SOURCE = OUTBOX_SOURCES.find((s) => s.name === 'test_runs')!;

async function withSystem<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_system', 'true', true)");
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

async function querySystem<T extends Record<string, unknown>>(
  pool: Pool,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return withSystem(pool, async (client) => (await client.query<T>(sql, params)).rows);
}

async function cleanupOutboxAudit(): Promise<void> {
  const adminUrl = process.env.ADMIN_DATABASE_URL;
  if (!adminUrl) return;
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(
      "DELETE FROM public.audit_events WHERE event_type = 'dev.step.failed' AND tenant_id = $1",
      [OUTBOX_TENANT],
    );
  } finally {
    await client.end();
  }
}

async function cleanupOutboxFixtures(pool: Pool): Promise<void> {
  await withSystem(pool, async (c) => {
    await c.query('DELETE FROM public.app_deployments WHERE tenant_id = $1', [OUTBOX_TENANT]);
    await c.query('DELETE FROM public.test_runs WHERE tenant_id = $1', [OUTBOX_TENANT]);
    await c.query('DELETE FROM public.design_plans WHERE tenant_id = $1', [OUTBOX_TENANT]);
    await c.query('DELETE FROM public.code_versions WHERE tenant_id = $1', [OUTBOX_TENANT]);
    await c.query('DELETE FROM public.applications WHERE tenant_id = $1', [OUTBOX_TENANT]);
    await c.query('DELETE FROM public.dev_sessions WHERE tenant_id = $1', [OUTBOX_TENANT]);
  });
  await cleanupOutboxAudit();
}

async function createDevSession(client: PoolClient): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO public.dev_sessions (id, tenant_id, state, created_by, updated_at)
     VALUES ($1, $2, 'DRAFT', $3, now())`,
    [id, OUTBOX_TENANT, OUTBOX_USER],
  );
  return id;
}

async function createCodeVersion(client: PoolClient, sessionId: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO public.code_versions
       (id, tenant_id, session_id, plan_id, plan_version, version, template_version, source,
        content_hash, artifacts, status, created_by, created_at)
     VALUES ($1, $2, $3, $4, 1, 1, '0.1.0+sha256.7f55b01f6e3a', 'generated',
             'test-hash', '{}'::jsonb, 'generated', $5, now())`,
    [id, OUTBOX_TENANT, sessionId, randomUUID(), OUTBOX_USER],
  );
  return id;
}

async function insertDesignPlan(
  client: PoolClient,
  opts: { ageSeconds?: number; status?: 'draft' | 'confirmed' | 'superseded' } = {},
): Promise<PlanGeneratePayload> {
  const id = randomUUID();
  const sessionId = await createDevSession(client);
  const specId = randomUUID();
  const base = [id, OUTBOX_TENANT, sessionId, specId, 1, 1, '{}', opts.status ?? 'draft', 'test-hash', OUTBOX_USER];
  if (opts.ageSeconds === undefined) {
    await client.query(
      `INSERT INTO public.design_plans
         (id, tenant_id, session_id, spec_id, spec_version, version, content, status, content_hash, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
      base,
    );
  } else {
    await client.query(
      `INSERT INTO public.design_plans
         (id, tenant_id, session_id, spec_id, spec_version, version, content, status, content_hash, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, now() - ($11 * interval '1 second'))`,
      [...base, opts.ageSeconds],
    );
  }
  return { tenantId: OUTBOX_TENANT, sessionId, specId, planId: id };
}

async function insertTestRun(
  client: PoolClient,
  sessionId: string,
  codeVersionId: string,
  opts: { ageSeconds?: number; status?: 'queued' | 'running' | 'passed' | 'failed' } = {},
): Promise<TestRunPayload> {
  const id = randomUUID();
  const base = [id, OUTBOX_TENANT, codeVersionId, sessionId, opts.status ?? 'queued'];
  if (opts.ageSeconds === undefined) {
    await client.query(
      `INSERT INTO public.test_runs
         (id, tenant_id, code_version_id, session_id, status, trigger, template_version, image_version)
       VALUES ($1, $2, $3, $4, $5, 'auto', '0.1.0+sha256.7f55b01f6e3a', 'test-image')`,
      base,
    );
  } else {
    await client.query(
      `INSERT INTO public.test_runs
         (id, tenant_id, code_version_id, session_id, status, trigger, template_version, image_version, created_at)
       VALUES ($1, $2, $3, $4, $5, 'auto', '0.1.0+sha256.7f55b01f6e3a', 'test-image',
               now() - ($6 * interval '1 second'))`,
      [...base, opts.ageSeconds],
    );
  }
  return { tenantId: OUTBOX_TENANT, testRunId: id };
}

async function insertApplication(client: PoolClient): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO public.applications (id, tenant_id, key, name, status, manifest, updated_at)
     VALUES ($1, $2, $3, 'Queue Test App', 'draft', '{}'::jsonb, now())`,
    [id, OUTBOX_TENANT, `w116-${id.slice(0, 8)}`],
  );
  return id;
}

async function insertDeployment(
  client: PoolClient,
  applicationId: string,
  codeVersionId: string,
  opts: { ageSeconds?: number; status?: 'pending' | 'healthy' } = {},
): Promise<DeployPayload> {
  const id = randomUUID();
  const base = [id, OUTBOX_TENANT, applicationId, codeVersionId, opts.status ?? 'pending'];
  if (opts.ageSeconds === undefined) {
    await client.query(
      `INSERT INTO public.app_deployments
         (id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, created_by)
       VALUES ($1, $2, $3, $4, 'deploy', $5, '0.1.0+sha256.7f55b01f6e3a', 'test-image', $6)`,
      [...base, OUTBOX_USER],
    );
  } else {
    await client.query(
      `INSERT INTO public.app_deployments
         (id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, created_by, created_at)
       VALUES ($1, $2, $3, $4, 'deploy', $5, '0.1.0+sha256.7f55b01f6e3a', 'test-image', $6,
               now() - ($7 * interval '1 second'))`,
      [...base, OUTBOX_USER, opts.ageSeconds],
    );
  }
  return { tenantId: OUTBOX_TENANT, deploymentId: id };
}

async function ensureOutboxTenant(pool: Pool): Promise<void> {
  await withSystem(pool, async (c) => {
    await c.query(
      `INSERT INTO public.tenants (id, name, updated_at) VALUES ($1, 'Queue Integration Tenant', now())
       ON CONFLICT (id) DO NOTHING`,
      [OUTBOX_TENANT],
    );
  });
}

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
    pool = new Pool({ connectionString: TEST_DATABASE_URL, application_name: 'w116_queue_test' });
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
      queues: [TEST_QUEUE, EXPIRE_QUEUE, ...ALL_QUEUES],
    });
    await ensureOutboxTenant(pool);
    await cleanupOutboxFixtures(pool);
  }, 30_000);

  afterEach(async () => {
    if (!connected || skipAll) return;
    await cleanupOutboxFixtures(pool);
  });

  afterAll(async () => {
    if (!connected || skipAll) {
      await pool?.end();
      return;
    }
    await boss?.stop();
    await pool.query(`DROP TABLE IF EXISTS ${TEST_TABLE}`);
    await pool.query(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
    await withSystem(pool, async (c) => {
      await c.query('DELETE FROM public.tenants WHERE id = $1', [OUTBOX_TENANT]);
    }).catch(() => undefined);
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
      queues: [TEST_QUEUE, EXPIRE_QUEUE, ...ALL_QUEUES],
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


  // -------------------------------------------------------------------------
  // W2 F-01/F-02 + Q-01..Q-10（outbox 真实 PG / worker 消费审计 / 定时器）
  // -------------------------------------------------------------------------

  async function jobsFor(queue: string, singletonKey: string) {
    return boss.findJobs<Record<string, unknown>>(queue, { where: { singletonKey } });
  }

  async function waitForJobState(queue: string, jobId: string, state: string, timeoutMs = 8000) {
    const start = Date.now();
    for (;;) {
      const jobs = await boss.findJobs<Record<string, unknown>>(queue, { where: { id: jobId } });
      if (jobs[0]?.state === state) return jobs[0];
      if (Date.now() - start > timeoutMs) {
        throw new Error(`waitForJobState timeout: ${queue}/${jobId} want=${state} got=${jobs[0]?.state}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  it('Q-01 入队失败不回滚业务行；下一轮重投且只消费一次/不重复 job（真实 PG）', async (ctx) => {
    if (skipAll) return ctx.skip();
    const row = await withSystem(pool, async (c) => {
      const sessionId = await createDevSession(c);
      const cv = await createCodeVersion(c, sessionId);
      return insertTestRun(c, sessionId, cv, { ageSeconds: 120 });
    });

    const failedCalls: unknown[] = [];
    const failingBoss = {
      send: vi.fn(async (...args: unknown[]) => {
        failedCalls.push(args);
        throw new Error('pg-boss unavailable');
      }),
    } as unknown as PgBoss;
    const failedResult = await dispatchOutbox(pool, failingBoss, {
      sources: [TEST_RUN_SOURCE],
      staleSeconds: 60,
      limit: 100,
      onError: () => undefined,
    });
    expect(failedResult).toMatchObject({ skippedLock: false, scanned: 1, dispatched: 0, failed: 1 });
    expect(failedCalls).toHaveLength(1);

    const stillThere = await querySystem<{ status: string; tenant_id: string }>(
      pool,
      'SELECT status, tenant_id FROM public.test_runs WHERE id = $1',
      [row.testRunId],
    );
    expect(stillThere).toEqual([{ status: 'queued', tenant_id: OUTBOX_TENANT }]);
    expect(await jobsFor(TEST_RUN_QUEUE.name, row.testRunId)).toHaveLength(0);

    const received: TestRunPayload[] = [];
    const workerId = await workQueue(
      boss,
      TEST_RUN_QUEUE,
      async (data) => {
        if (data.testRunId === row.testRunId) received.push(data);
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      const retried = await dispatchOutbox(pool, boss, {
        sources: [TEST_RUN_SOURCE],
        staleSeconds: 60,
        limit: 100,
      });
      expect(retried).toMatchObject({ skippedLock: false, scanned: 1, dispatched: 1, deduped: 0, failed: 0 });
      await waitFor(() => received.length === 1);
      await new Promise((r) => setTimeout(r, 700));
      expect(received).toEqual([row]);
      const jobs = await jobsFor(TEST_RUN_QUEUE.name, row.testRunId);
      expect(jobs).toHaveLength(1);
      expect(jobs[0].data).toEqual(row);
    } finally {
      await boss.offWork(TEST_RUN_QUEUE.name, { id: workerId, wait: true });
    }
  }, 30_000);

  it('Q-02 F-02 真实表 stale 扫描：三张表新鲜行不投，stale 行投递且 payload 匹配 schema', async (ctx) => {
    if (skipAll) return ctx.skip();
    const fresh = await withSystem(pool, async (c) => {
      const plan = await insertDesignPlan(c);
      const sessionId = await createDevSession(c);
      const cv = await createCodeVersion(c, sessionId);
      const testRun = await insertTestRun(c, sessionId, cv);
      const appId = await insertApplication(c);
      const deployment = await insertDeployment(c, appId, cv);
      return { plan, testRun, deployment };
    });

    const freshResult = await dispatchOutbox(pool, boss, { staleSeconds: 60, limit: 100 });
    expect(freshResult).toMatchObject({ skippedLock: false, scanned: 0, dispatched: 0, deduped: 0, failed: 0 });
    expect(await jobsFor(PLAN_GENERATE_QUEUE.name, fresh.plan.planId)).toHaveLength(0);
    expect(await jobsFor(TEST_RUN_QUEUE.name, fresh.testRun.testRunId)).toHaveLength(0);
    expect(await jobsFor(DEPLOY_QUEUE.name, fresh.deployment.deploymentId)).toHaveLength(0);

    const stale = await withSystem(pool, async (c) => {
      const plan = await insertDesignPlan(c, { ageSeconds: 120 });
      const sessionId = await createDevSession(c);
      const cv = await createCodeVersion(c, sessionId);
      const testRun = await insertTestRun(c, sessionId, cv, { ageSeconds: 120 });
      const appId = await insertApplication(c);
      const deployment = await insertDeployment(c, appId, cv, { ageSeconds: 120 });
      return { plan, testRun, deployment };
    });

    const staleResult = await dispatchOutbox(pool, boss, { staleSeconds: 60, limit: 100 });
    expect(staleResult).toMatchObject({ skippedLock: false, scanned: 3, dispatched: 3, deduped: 0, failed: 0 });

    const planJobs = await jobsFor(PLAN_GENERATE_QUEUE.name, stale.plan.planId);
    const testJobs = await jobsFor(TEST_RUN_QUEUE.name, stale.testRun.testRunId);
    const deployJobs = await jobsFor(DEPLOY_QUEUE.name, stale.deployment.deploymentId);
    expect(planJobs).toHaveLength(1);
    expect(testJobs).toHaveLength(1);
    expect(deployJobs).toHaveLength(1);
    expect(planGeneratePayloadSchema.parse(planJobs[0].data)).toEqual(stale.plan);
    expect(testRunPayloadSchema.parse(testJobs[0].data)).toEqual(stale.testRun);
    expect(deployPayloadSchema.parse(deployJobs[0].data)).toEqual(stale.deployment);

    expect(await jobsFor(PLAN_GENERATE_QUEUE.name, fresh.plan.planId)).toHaveLength(0);
    expect(await jobsFor(TEST_RUN_QUEUE.name, fresh.testRun.testRunId)).toHaveLength(0);
    expect(await jobsFor(DEPLOY_QUEUE.name, fresh.deployment.deploymentId)).toHaveLength(0);
  }, 30_000);

  it('Q-03 limit 截断按 created_at ASC；消费释放后剩余行下一轮继续（不丢）', async (ctx) => {
    if (skipAll) return ctx.skip();
    const rows = await withSystem(pool, async (c) => {
      const sessionId = await createDevSession(c);
      const cv = await createCodeVersion(c, sessionId);
      const ages = [400, 300, 200, 100];
      const out: Array<TestRunPayload & { age: number }> = [];
      for (const age of ages) {
        const row = await insertTestRun(c, sessionId, cv, { ageSeconds: age });
        out.push({ ...row, age });
      }
      return out;
    });

    const first = await dispatchOutbox(pool, boss, {
      sources: [TEST_RUN_SOURCE],
      staleSeconds: 60,
      limit: 2,
    });
    expect(first).toMatchObject({ skippedLock: false, scanned: 2, dispatched: 2, failed: 0 });
    // 最早的两条（age 400 / 300）先投；后两条本轮不投
    for (const row of rows) {
      const jobs = await jobsFor(TEST_RUN_QUEUE.name, row.testRunId);
      expect(jobs.length, `age=${row.age}`).toBe(row.age >= 300 ? 1 : 0);
    }

    // 模拟消费方条件更新 queued → running（释放前两条的扫描占位），下一轮应继续投剩余行
    await withSystem(pool, async (c) => {
      await c.query("UPDATE public.test_runs SET status = 'running' WHERE id = ANY($1::uuid[])", [
        rows.filter((r) => r.age >= 300).map((r) => r.testRunId),
      ]);
    });
    const second = await dispatchOutbox(pool, boss, {
      sources: [TEST_RUN_SOURCE],
      staleSeconds: 60,
      limit: 2,
    });
    expect(second).toMatchObject({ skippedLock: false, scanned: 2, dispatched: 2, failed: 0 });
    for (const row of rows) {
      expect(await jobsFor(TEST_RUN_QUEUE.name, row.testRunId), `after age=${row.age}`).toHaveLength(1);
    }
  }, 30_000);

  it('Q-03 边界：created_at 恰等于阈值（同一 now()）按严格 < 不投，超阈值才投', async (ctx) => {
    if (skipAll) return ctx.skip();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_system', 'true', true)");
      const sessionId = await createDevSession(client);
      const cv = await createCodeVersion(client, sessionId);
      const equal = await insertTestRun(client, sessionId, cv, { ageSeconds: 60 });
      const older = await insertTestRun(client, sessionId, cv, { ageSeconds: 61 });
      const newer = await insertTestRun(client, sessionId, cv, { ageSeconds: 59 });

      // 外层事务固定 now()（事务开始时间）；dispatchOutbox 的 BEGIN/COMMIT 在该事务内合并提交，
      // 使 staleSql 的 now() 与插入时一致，从而精确验证 "created_at < now() - staleSeconds" 的等号语义。
      const wrappedClient = {
        query: (text: string, params?: unknown[]) => client.query(text, params),
        release: () => undefined,
      } as unknown as PoolClient;
      const scanPool = { connect: async () => wrappedClient } as unknown as Pool;

      const result = await dispatchOutbox(scanPool, boss, {
        sources: [TEST_RUN_SOURCE],
        staleSeconds: 60,
        limit: 10,
      });
      expect(result).toMatchObject({ skippedLock: false, scanned: 1, dispatched: 1, deduped: 0, failed: 0 });
      expect(await jobsFor(TEST_RUN_QUEUE.name, equal.testRunId)).toHaveLength(0);
      expect(await jobsFor(TEST_RUN_QUEUE.name, older.testRunId)).toHaveLength(1);
      expect(await jobsFor(TEST_RUN_QUEUE.name, newer.testRunId)).toHaveLength(0);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }, 30_000);

  it('Q-04 消费前 Zod parse 失败：job failed 且 retryLimit=0 不重试；写审计 dev.step.failed(internal_error)', async (ctx) => {
    if (skipAll) return ctx.skip();
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const handlerCalls: Array<{ payload: unknown; jobId: string }> = [];
    const workerId = await workQueue(
      boss,
      PLAN_GENERATE_QUEUE,
      async (payload, jobId) => {
        handlerCalls.push({ payload, jobId });
      },
      { pollingIntervalSeconds: 0.5 },
      { onInvalidPayload: createInvalidQueuePayloadAuditor(pool, logger) },
    );
    try {
      // 绕过 sendQueueJob 直接投递畸形 payload（缺 sessionId/specId/planId，但 tenantId 合法可归属审计）
      const malformed = { tenantId: OUTBOX_TENANT };
      const jobId = await boss.send(PLAN_GENERATE_QUEUE.name, malformed, {
        retryLimit: 0,
        expireInSeconds: 300,
      });
      expect(jobId).toBeTruthy();
      const failedJob = await waitForJobState(PLAN_GENERATE_QUEUE.name, jobId!, 'failed');
      expect(failedJob).toMatchObject({ state: 'failed', retryLimit: 0, retryCount: 0 });
      await new Promise((r) => setTimeout(r, 700));
      expect(handlerCalls.some((c) => c.jobId === jobId)).toBe(false);

      const audits = await querySystem<{
        tenant_id: string;
        event_type: string;
        result: string;
        params: Record<string, unknown>;
      }>(
        pool,
        `SELECT tenant_id, event_type, result, params FROM public.audit_events
         WHERE tenant_id = $1 AND event_type = 'dev.step.failed' AND params->>'jobId' = $2`,
        [OUTBOX_TENANT, jobId],
      );
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        tenant_id: OUTBOX_TENANT,
        event_type: 'dev.step.failed',
        result: 'failure',
      });
      expect(audits[0].params).toMatchObject({
        reason: 'internal_error',
        queue: PLAN_GENERATE_QUEUE.name,
        jobId,
      });
      expect(typeof audits[0].params.error).toBe('string');
    } finally {
      await boss.offWork(PLAN_GENERATE_QUEUE.name, { id: workerId, wait: true });
    }
  }, 30_000);

  it('Q-05 长外部调用不在 DB 事务内：慢 send 期间另一连接写同表不阻塞（lock_timeout 成功）', async (ctx) => {
    if (skipAll) return ctx.skip();
    const plan = await withSystem(pool, async (c) => insertDesignPlan(c, { ageSeconds: 120 }));
    let markSendStarted!: () => void;
    let releaseSend!: () => void;
    const sendStarted = new Promise<void>((resolve) => {
      markSendStarted = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseSend = resolve;
    });
    const slowBoss = {
      send: vi.fn(async () => {
        markSendStarted();
        await gate;
        return 'job-slow';
      }),
    } as unknown as PgBoss;

    const dispatchPromise = dispatchOutbox(pool, slowBoss, {
      sources: [PLAN_SOURCE],
      staleSeconds: 60,
      limit: 10,
    });
    await sendStarted;
    try {
      const idleInTx = await pool.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM pg_stat_activity
         WHERE application_name = 'w116_queue_test' AND state = 'idle in transaction'`,
      );
      expect(idleInTx.rows[0].count).toBe(0);
      const updated = await withSystem(pool, async (c) => {
        await c.query("SET LOCAL lock_timeout = '500ms'");
        const res = await c.query('UPDATE public.design_plans SET content = content WHERE id = $1', [
          plan.planId,
        ]);
        return res.rowCount;
      });
      expect(updated).toBe(1);
    } finally {
      releaseSend();
    }
    const result = await dispatchPromise;
    expect(result).toMatchObject({ skippedLock: false, scanned: 1, dispatched: 1, failed: 0 });
  }, 30_000);

  it('Q-06 真实 PG advisory lock：外部占锁跳过、释放后可执行；异常路径 finally 释放', async (ctx) => {
    if (skipAll) return ctx.skip();
    const holder = new Client({ connectionString: TEST_DATABASE_URL });
    await holder.connect();
    try {
      const locked = await holder.query<{ locked: boolean }>(
        'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
        [OUTBOX_LOCK_KEY],
      );
      expect(locked.rows[0]?.locked).toBe(true);
      const skipped = await dispatchOutbox(pool, boss, { sources: [] });
      expect(skipped.skippedLock).toBe(true);
      expect(skipped.scanned).toBe(0);
      await holder.query('SELECT pg_advisory_unlock(hashtext($1))', [OUTBOX_LOCK_KEY]);

      const acquired = await dispatchOutbox(pool, boss, { sources: [] });
      expect(acquired.skippedLock).toBe(false);
    } finally {
      await holder.end();
    }

    // 扫描查询抛错（异常路径）后 finally 也必须解锁
    const brokenSource = { name: 'broken', queue: TEST_RUN_QUEUE, staleSql: 'SELECT * FROM public.w116_no_such_table' };
    await expect(
      dispatchOutbox(pool, boss, { sources: [brokenSource] }),
    ).rejects.toThrow(/w116_no_such_table/);
    const afterError = await dispatchOutbox(pool, boss, { sources: [] });
    expect(afterError.skippedLock).toBe(false);
  }, 30_000);

  it('Q-06 真实 PG 并发 dispatchOutbox：仅一个实例执行，另一个 skippedLock=true', async (ctx) => {
    if (skipAll) return ctx.skip();
    await withSystem(pool, async (c) => {
      await insertDesignPlan(c, { ageSeconds: 120 });
    });
    let markSendStarted!: () => void;
    let releaseSend!: () => void;
    const sendStarted = new Promise<void>((resolve) => {
      markSendStarted = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseSend = resolve;
    });
    const slowBoss = {
      send: vi.fn(async () => {
        markSendStarted();
        await gate;
        return 'job-concurrent';
      }),
    } as unknown as PgBoss;

    const firstPromise = dispatchOutbox(pool, slowBoss, {
      sources: [PLAN_SOURCE],
      staleSeconds: 60,
      limit: 10,
    });
    await sendStarted;
    try {
      const second = await dispatchOutbox(pool, boss, { sources: [] });
      expect(second.skippedLock).toBe(true);
    } finally {
      releaseSend();
    }
    const first = await firstPromise;
    expect(first).toMatchObject({ skippedLock: false, scanned: 1, dispatched: 1, failed: 0 });
  }, 30_000);

  it('Q-09 retryLimit=0：handler 抛错后 job failed、retryCount=0 且不再重试（真实 pg-boss）', async (ctx) => {
    if (skipAll) return ctx.skip();
    const p = payload();
    let calls = 0;
    const workerId = await workQueue(
      boss,
      TEST_QUEUE,
      async (data) => {
        if (data.testRunId !== p.testRunId) return;
        calls += 1;
        throw new Error('handler boom');
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      const jobId = await boss.send(TEST_QUEUE.name, p, {
        singletonKey: p.testRunId,
        retryLimit: 0,
        expireInSeconds: 300,
      });
      expect(jobId).toBeTruthy();
      const failedJob = await waitForJobState(TEST_QUEUE.name, jobId!, 'failed');
      expect(failedJob).toMatchObject({ state: 'failed', retryLimit: 0, retryCount: 0 });
      await new Promise((r) => setTimeout(r, 900));
      expect(calls).toBe(1);
      expect(await jobsFor(TEST_QUEUE.name, p.testRunId)).toHaveLength(1);
    } finally {
      await boss.offWork(TEST_QUEUE.name, { id: workerId, wait: true });
    }
  }, 30_000);

  it('Q-09 过期 active job（expireInSeconds=1）：supervise 后 failed 且不重复消费', async (ctx) => {
    if (skipAll) return ctx.skip();
    const p = payload();
    let calls = 0;
    let markStarted!: () => void;
    let releaseHandler!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseHandler = resolve;
    });
    const workerId = await workQueue(
      boss,
      EXPIRE_QUEUE,
      async (data) => {
        if (data.testRunId !== p.testRunId) return;
        calls += 1;
        markStarted();
        await gate;
      },
      { pollingIntervalSeconds: 0.5 },
    );
    let jobId: string | null = null;
    try {
      jobId = await sendQueueJob(boss, EXPIRE_QUEUE, p);
      expect(jobId).toBeTruthy();
      await started;
      await new Promise((r) => setTimeout(r, 1200));
      await boss.supervise(EXPIRE_QUEUE.name);
      const failedJob = await waitForJobState(EXPIRE_QUEUE.name, jobId!, 'failed');
      expect(failedJob).toMatchObject({ state: 'failed', retryLimit: 0 });
      releaseHandler();
      await new Promise((r) => setTimeout(r, 900));
      expect(calls).toBe(1);
      expect(await jobsFor(EXPIRE_QUEUE.name, p.testRunId)).toHaveLength(1);
    } finally {
      releaseHandler();
      await boss.offWork(EXPIRE_QUEUE.name, { id: workerId, wait: true });
    }
  }, 30_000);

  it('R-6 outbox：同一 draft 连续两轮只投一次；job completed 后仍为 draft 不再重投', async (ctx) => {
    if (skipAll) return ctx.skip();
    const plan = await withSystem(pool, async (c) => insertDesignPlan(c, { ageSeconds: 120 }));

    const first = await dispatchOutbox(pool, boss, {
      sources: [PLAN_SOURCE],
      staleSeconds: 60,
      limit: 100,
    });
    expect(first).toMatchObject({ skippedLock: false, scanned: 1, dispatched: 1, deduped: 0, failed: 0 });
    const second = await dispatchOutbox(pool, boss, {
      sources: [PLAN_SOURCE],
      staleSeconds: 60,
      limit: 100,
    });
    expect(second).toMatchObject({ skippedLock: false, scanned: 0, dispatched: 0, deduped: 0, failed: 0 });
    const jobs = await jobsFor(PLAN_GENERATE_QUEUE.name, plan.planId);
    expect(jobs).toHaveLength(1);
    const jobId = String(jobs[0].id);

    // 消费方不改变 design_plans.status（stub / 未完成状态变化场景，仍为 draft）
    const workerId = await workQueue(
      boss,
      PLAN_GENERATE_QUEUE,
      async (data) => {
        if (data.planId !== plan.planId) return;
      },
      { pollingIntervalSeconds: 0.5 },
    );
    try {
      await waitForJobState(PLAN_GENERATE_QUEUE.name, jobId, 'completed');
    } finally {
      await boss.offWork(PLAN_GENERATE_QUEUE.name, { id: workerId, wait: true });
    }
    const stillDraft = await querySystem<{ status: string }>(
      pool,
      'SELECT status::text AS status FROM public.design_plans WHERE id = $1',
      [plan.planId],
    );
    expect(stillDraft).toEqual([{ status: 'draft' }]);

    const third = await dispatchOutbox(pool, boss, {
      sources: [PLAN_SOURCE],
      staleSeconds: 60,
      limit: 100,
    });
    expect(third).toMatchObject({ skippedLock: false, scanned: 0, dispatched: 0, deduped: 0, failed: 0 });
    expect(await jobsFor(PLAN_GENERATE_QUEUE.name, plan.planId)).toHaveLength(1);
  }, 30_000);
});
