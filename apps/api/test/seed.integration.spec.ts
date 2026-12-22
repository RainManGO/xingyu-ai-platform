/**
 * W1-22 种子 / demo:reset 幂等集成测试（真实 Postgres，需表已建：prisma db push）。
 *   SEED_TEST_DATABASE_URL=postgresql://... pnpm --filter @xingyu/api test -- seed.integration
 * 仅当显式设置 SEED_TEST_DATABASE_URL 时运行（会清空 public 平台表，勿指向有数据的库）。
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { CAPABILITIES, PERMISSIONS, ROLES, SEED_TENANT_ID, seedDatabase } from '../prisma/seed';
import { resetDemoData } from '../scripts/demo-reset';

const TEST_URL = process.env.SEED_TEST_DATABASE_URL;
if (process.env.REQUIRE_SEED_TESTS === '1' && !TEST_URL) {
  throw new Error('REQUIRE_SEED_TESTS=1 但未设置 SEED_TEST_DATABASE_URL');
}
const describePg = TEST_URL ? describe : describe.skip;

/** 平台表 FORCE RLS：夹具读写以系统上下文事务执行（migrator + 事务级 app.is_system）。 */
async function withSystem<T>(pool: Pool, fn: (c: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_system', 'true', true)");
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

async function snapshot(pool: Pool) {
  return withSystem(pool, async (client) => {
    const scalar = async (sql: string): Promise<number> => Number((await client.query(sql)).rows[0].count);
    const matrix = await client.query<{ key: string; code: string }>(
      `SELECT r.key, p.code FROM role_permissions rp
       JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
       ORDER BY r.key, p.code`,
    );
    const userRows = await client.query<{ email: string; role: string; department: string }>(
      `SELECT u.email, r.key AS role, d.name AS department FROM users u
       JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
       JOIN departments d ON d.id = u.department_id ORDER BY u.email`,
    );
    const capRows = await client.query<{ key: string; ctype: string; status: string; source: string; version: number }>(
      `SELECT c.key, c.type::text AS ctype, c.status::text AS status, c.source, cv.version
       FROM capabilities c JOIN capability_versions cv ON cv.capability_id = c.id ORDER BY c.key, cv.version`,
    );
    const aliasCount = await scalar('SELECT count(*) FROM capability_aliases');
    return {
      tenants: await scalar('SELECT count(*) FROM tenants'),
      departments: await scalar('SELECT count(*) FROM departments'),
      users: await scalar('SELECT count(*) FROM users'),
      permissions: await scalar('SELECT count(*) FROM permissions'),
      roles: await scalar('SELECT count(*) FROM roles'),
      rolePermissions: await scalar('SELECT count(*) FROM role_permissions'),
      userRoles: await scalar('SELECT count(*) FROM user_roles'),
      capabilities: await scalar('SELECT count(*) FROM capabilities'),
      capabilityVersions: await scalar('SELECT count(*) FROM capability_versions'),
      capabilityAliases: aliasCount,
      matrix: matrix.rows,
      userRows: userRows.rows,
      capRows: capRows.rows,
    };
  });
}

describePg('W1-22 种子 / demo:reset 幂等（真实 Postgres）', () => {
  let pool: Pool;

  beforeAll(() => {
    pool = new Pool({ connectionString: TEST_URL });
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('reset 两次结果完全一致；数量/矩阵/能力符合验收', async () => {
    const first = await resetDemoData(pool, { DEMO_SEED: 'true' });
    expect(first.clearedTables).toContain('users');
    const snap1 = await snapshot(pool);
    expect(snap1).toMatchObject({
      tenants: 1,
      departments: 2,
      users: 3,
      permissions: 25,
      roles: 5,
      capabilities: 7,
      capabilityVersions: 7,
    });
    expect(snap1.matrix).toHaveLength(ROLES.reduce((n, r) => n + r.permissions.length, 0));
    expect(snap1.matrix).toHaveLength(
      ROLES.flatMap((r) => r.permissions.map((code) => `${r.key}|${code}`)).length,
    );
    expect(snap1.userRows).toEqual([
      { email: 'admin@example.local', role: 'platform_admin', department: '市场部' },
      { email: 'approver@example.local', role: 'approver', department: '产品部' },
      { email: 'employee@example.local', role: 'employee', department: '产品部' },
    ]);
    expect(snap1.capRows.every((c) => c.status === 'published' && c.source === 'seed' && c.version === 1)).toBe(true);
    expect(snap1.capRows.map((c) => c.key).sort()).toEqual(CAPABILITIES.map((c) => c.key).sort());
    expect(snap1.capabilityAliases).toBe(CAPABILITIES.flatMap((c) => c.aliases).length);

    const second = await resetDemoData(pool, { DEMO_SEED: 'true' });
    const snap2 = await snapshot(pool);
    expect(snap2).toEqual(snap1);
    expect(second.seed.permissions).toBe(PERMISSIONS.length);
    expect(second.seed.capabilities).toBe(CAPABILITIES.length);
  });

  it('仅重复执行 seed（不 reset）幂等，不产生重复行', async () => {
    const before = await snapshot(pool);
    await seedDatabase(pool, { DEMO_SEED: 'true' });
    await seedDatabase(pool, { DEMO_SEED: 'true' });
    expect(await snapshot(pool)).toEqual(before);
  });

  it('reset 清空业务/开发链数据并重建种子；DEMO_SEED=false 时拒绝', async () => {
    await withSystem(pool, async (c) => {
      await c.query(
        `INSERT INTO audit_events (id, tenant_id, event_type) VALUES ($1, $2, 'seed.test')`,
        [randomUUID(), SEED_TENANT_ID],
      );
      const extra = randomUUID();
      await c.query(
        `INSERT INTO users (id, tenant_id, email, display_name, status, updated_at) VALUES ($1, $2, 'extra@example.local', 'extra', 'active', now())`,
        [extra, SEED_TENANT_ID],
      );
    });
    const after = await resetDemoData(pool, { DEMO_SEED: 'true' });
    expect(after.clearedTables).toContain('audit_events');
    const snap = await snapshot(pool);
    expect(snap.users).toBe(3);
    const auditCount = await withSystem(pool, async (c) => (await c.query('SELECT count(*) FROM audit_events')).rows[0].count);
    expect(auditCount).toBe('0');
    await expect(resetDemoData(pool, { DEMO_SEED: 'false' })).rejects.toThrow(/DEMO_SEED=false/);
    await expect(resetDemoData(pool, { NODE_ENV: 'production' })).rejects.toThrow(/production/);
  });

  it('DEMO_SEED=false 时 seed 跳过不写入', async () => {
    const before = await snapshot(pool);
    const summary = await seedDatabase(pool, { DEMO_SEED: 'false' });
    expect(summary.skipped).toBe(true);
    expect(await snapshot(pool)).toEqual(before);
  });
});
