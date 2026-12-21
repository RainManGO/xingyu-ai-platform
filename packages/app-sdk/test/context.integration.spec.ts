/**
 * W1-18 · @xingyu/app-sdk 集成测试（真实 Postgres）。
 *
 * 运行方式（无 PG 时显式 skip 并打印原因；REQUIRE_APP_SDK_TESTS=1 强制真跑）：
 *   APP_SDK_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/xingyu_test \
 *     pnpm --filter @xingyu/app-sdk test
 * 连接串也可取 MIGRATE_DATABASE_URL / DATABASE_URL / TEST_DATABASE_URL（后两者推导 migrator）。
 * 建议指向独立测试库：不存在时会 CREATE TABLE IF NOT EXISTS 最小平台表，仅删除本测试写入的数据。
 *
 * 覆盖：withUserContext GUC / 无 is_system 断言 / 跨租户 RLS 0 行；withSystemContext；
 *       auditRecord / notify / todoOpen / todoComplete 同事务写入与回滚；runMigrations 幂等/checksum/单文件回滚。
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import {
  MigrationChecksumError,
  auditRecord,
  healthHandler,
  notify,
  runMigrations,
  todoComplete,
  todoOpen,
  withSystemContext,
  withUserContext,
  type PrismaClient,
  type Tx,
  type UserContext,
} from '../src/index';

function resolveTestUrl(): string | undefined {
  const direct =
    process.env.APP_SDK_TEST_DATABASE_URL ||
    process.env.MIGRATE_DATABASE_URL ||
    process.env.DATABASE_URL;
  if (direct) return direct;
  const app = process.env.TEST_DATABASE_URL;
  if (!app) return undefined;
  return app.replace(/postgresql:\/\/[^@]+@/, 'postgresql://xingyu_migrator:xingyu_migrator@');
}

const TEST_DATABASE_URL = resolveTestUrl();
if (process.env.REQUIRE_APP_SDK_TESTS === '1' && !TEST_DATABASE_URL) {
  throw new Error(
    'REQUIRE_APP_SDK_TESTS=1 但未设置 APP_SDK_TEST_DATABASE_URL / MIGRATE_DATABASE_URL / DATABASE_URL / TEST_DATABASE_URL',
  );
}
const describePg = TEST_DATABASE_URL ? describe : describe.skip;

const RLS_ROLE = 'xingyu_app_sdk_test';

function makePrisma(client: Client): PrismaClient {
  return {
    async $transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
      await client.query('BEGIN');
      try {
        const tx: Tx = {
          $queryRawUnsafe: async <R>(sql: string, ...values: unknown[]) =>
            (await client.query(sql, values)).rows as R,
          $executeRawUnsafe: async (sql: string, ...values: unknown[]) =>
            (await client.query(sql, values)).rowCount ?? 0,
        };
        const out = await fn(tx);
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    },
  };
}

function ctxFor(tenantId: string, overrides: Partial<UserContext> = {}): UserContext {
  return {
    tenantId,
    userId: randomUUID(),
    permissions: [],
    roles: [],
    requestId: `req-${randomUUID().slice(0, 8)}`,
    ...overrides,
  };
}

/**
 * 测试夹具写入平台表（roles/notifications/sdk_rls_demo 等）：迁移启用 FORCE RLS，
 * 以 migrator 会话走事务级 app.is_system（对齐 withSystemContext 的内部系统上下文）。
 */
async function withSystemSetup<T>(client: Client, fn: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_system', 'true', true)");
    const out = await fn();
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  }
}

async function withTenantSetup<T>(client: Client, tenantId: string, fn: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const out = await fn();
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  }
}

describePg('W1-18 @xingyu/app-sdk（真实 Postgres）', () => {
  let client: Client;
  let connected = false;
  let skipAll = false;
  let rlsReady = false;

  const trackedTenants = new Set<string>();
  const trackedAppKeys = new Set<string>();
  const trackedSchemas = new Set<string>();
  const trackedPermissions = new Set<string>();
  const trackedRoles = new Set<string>();
  const trackedUsers = new Set<string>();
  const createdTables = new Set<string>();

  const trackTenant = (tenantId: string): string => {
    trackedTenants.add(tenantId);
    return tenantId;
  };

  async function ensureTable(name: string, ddl: string): Promise<void> {
    const exists = await client.query<{ reg: string | null }>(
      `SELECT to_regclass('public.${name}')::text AS reg`,
    );
    if (!exists.rows[0]?.reg) createdTables.add(name);
    await client.query(ddl);
  }

  async function grantPermission(userId: string, code: string, tenantId: string): Promise<void> {
    trackedUsers.add(userId);
    trackedTenants.add(tenantId);
    await withSystemSetup(client, async () => {
      // 真实 schema：user_roles→users→tenants 外键；缺行时补夹具。
      await client.query(
        `INSERT INTO public.tenants (id, name, updated_at) VALUES ($1, 'sdk-test', now())
         ON CONFLICT (id) DO NOTHING`,
        [tenantId],
      );
      await client.query(
        `INSERT INTO public.users (id, tenant_id, email, display_name, status, updated_at)
         VALUES ($1, $2, $3, 'sdk test user', 'active', now())
         ON CONFLICT (id) DO NOTHING`,
        [userId, tenantId, `sdk-${userId.slice(0, 8)}@test.local`],
      );
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM public.permissions WHERE code = $1',
        [code],
      );
      let permissionId = existing.rows[0]?.id;
      if (!permissionId) {
        permissionId = randomUUID();
        await client.query('INSERT INTO public.permissions (id, code, name) VALUES ($1, $2, $3)', [
          permissionId,
          code,
          code,
        ]);
        trackedPermissions.add(permissionId);
      }
      const roleId = randomUUID();
      await client.query(
        'INSERT INTO public.roles (id, key, name, updated_at) VALUES ($1, $2, $3, now())',
        [roleId, `role-${roleId.slice(0, 8)}`, 'test role'],
      );
      trackedRoles.add(roleId);
      await client.query(
        'INSERT INTO public.role_permissions (role_id, permission_id) VALUES ($1, $2)',
        [roleId, permissionId],
      );
      await client.query('INSERT INTO public.user_roles (user_id, role_id) VALUES ($1, $2)', [
        userId,
        roleId,
      ]);
    });
  }

  beforeAll(async () => {
    client = new Client({ connectionString: TEST_DATABASE_URL });
    try {
      await client.connect();
      await client.query('SELECT 1');
      connected = true;
    } catch (err) {
      const reason = `[W1-18] 无法连接 APP_SDK_TEST_DATABASE_URL，跳过 app-sdk 集成测试：${String(err)}`;
      if (process.env.REQUIRE_APP_SDK_TESTS === '1') throw new Error(reason);
      console.log(reason);
      skipAll = true;
      return;
    }

    await ensureTable(
      'audit_events',
      `CREATE TABLE IF NOT EXISTS public.audit_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        event_type text NOT NULL,
        capability_key text,
        session_id uuid,
        spec_version int,
        plan_version int,
        code_version text,
        test_run_id uuid,
        deployment_id uuid,
        result text,
        params jsonb,
        before_data jsonb,
        after_data jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
    );
    await ensureTable(
      'notifications',
      `CREATE TABLE IF NOT EXISTS public.notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        user_id uuid NOT NULL,
        type text NOT NULL,
        title text NOT NULL,
        body text NOT NULL,
        link text,
        ref_type text NOT NULL,
        ref_id uuid NOT NULL,
        dedupe_key text NOT NULL,
        read_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (tenant_id, user_id, dedupe_key)
      )`,
    );
    await ensureTable(
      'notification_preferences',
      `CREATE TABLE IF NOT EXISTS public.notification_preferences (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL,
        type text NOT NULL,
        enabled boolean NOT NULL DEFAULT true,
        UNIQUE (user_id, type)
      )`,
    );
    await ensureTable(
      'permissions',
      `CREATE TABLE IF NOT EXISTS public.permissions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code text NOT NULL UNIQUE,
        name text NOT NULL
      )`,
    );
    await ensureTable(
      'roles',
      `CREATE TABLE IF NOT EXISTS public.roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key text NOT NULL,
        name text NOT NULL
      )`,
    );
    await ensureTable(
      'role_permissions',
      `CREATE TABLE IF NOT EXISTS public.role_permissions (
        role_id uuid NOT NULL,
        permission_id uuid NOT NULL,
        PRIMARY KEY (role_id, permission_id)
      )`,
    );
    await ensureTable(
      'user_roles',
      `CREATE TABLE IF NOT EXISTS public.user_roles (
        user_id uuid NOT NULL,
        role_id uuid NOT NULL,
        PRIMARY KEY (user_id, role_id)
      )`,
    );
    await ensureTable(
      'todo_tasks',
      `CREATE TABLE IF NOT EXISTS public.todo_tasks (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        user_id uuid NOT NULL,
        type text NOT NULL,
        ref_type text NOT NULL,
        ref_id uuid NOT NULL,
        title text NOT NULL,
        source text NOT NULL,
        status text NOT NULL DEFAULT 'open',
        due_hint text,
        done_at timestamptz,
        reassigned_from uuid,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
    );
    await client.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS todo_tasks_open_partial_uniq
         ON public.todo_tasks (tenant_id, type, ref_type, ref_id, user_id)
         WHERE status = 'open'`,
    );
    await ensureTable(
      'app_schema_migrations',
      `CREATE TABLE IF NOT EXISTS public.app_schema_migrations (
        app_key text NOT NULL,
        filename text NOT NULL,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now(),
        deployment_id uuid,
        PRIMARY KEY (app_key, filename)
      )`,
    );

    // RLS demo 表 + 非超级用户角色（仅在具备权限时启用该用例，否则 skip）。
    try {
      await client.query('DROP TABLE IF EXISTS public.sdk_rls_demo');
      await client.query(
        `CREATE TABLE public.sdk_rls_demo (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL,
          name text NOT NULL
        )`,
      );
      await client.query('ALTER TABLE public.sdk_rls_demo ENABLE ROW LEVEL SECURITY');
      await client.query('ALTER TABLE public.sdk_rls_demo FORCE ROW LEVEL SECURITY');
      await client.query(
        `CREATE POLICY sdk_rls_demo_tenant ON public.sdk_rls_demo
           USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
           WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)`,
      );
      await client.query(
        `DO $$ BEGIN
           IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${RLS_ROLE}') THEN
             CREATE ROLE ${RLS_ROLE} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
           END IF;
         END $$`,
      );
      await client.query(`GRANT USAGE ON SCHEMA public TO ${RLS_ROLE}`);
      await client.query(`GRANT SELECT, INSERT ON public.sdk_rls_demo TO ${RLS_ROLE}`);
      rlsReady = true;
    } catch (err) {
      if (process.env.REQUIRE_APP_SDK_TESTS === '1') {
        throw new Error(`[W1-18] 无法准备 RLS demo 角色（REQUIRE_APP_SDK_TESTS=1 不跳过）：${String(err)}`);
      }
      console.log(`[W1-18] 无法准备 RLS demo 角色，跳过 RLS 用例：${String(err)}`);
    }
  }, 30_000);

  afterAll(async () => {
    if (!connected || skipAll) {
      await client?.end().catch(() => undefined);
      return;
    }
    try {
      // audit_events 无 DELETE 策略（不可篡改）；其余清理走系统上下文事务。
      await withSystemSetup(client, async () => {
        for (const tenantId of trackedTenants) {
          await client.query('DELETE FROM public.notifications WHERE tenant_id = $1', [tenantId]);
          await client.query('DELETE FROM public.todo_tasks WHERE tenant_id = $1', [tenantId]);
        }
        for (const appKey of trackedAppKeys) {
          await client.query('DELETE FROM public.app_schema_migrations WHERE app_key = $1', [appKey]);
        }
        for (const schema of trackedSchemas) {
          await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
        }
        for (const roleId of trackedRoles) {
          await client.query('DELETE FROM public.user_roles WHERE role_id = $1', [roleId]);
          await client.query('DELETE FROM public.role_permissions WHERE role_id = $1', [roleId]);
          await client.query('DELETE FROM public.roles WHERE id = $1', [roleId]);
        }
        for (const permissionId of trackedPermissions) {
          await client.query('DELETE FROM public.role_permissions WHERE permission_id = $1', [
            permissionId,
          ]);
          await client.query('DELETE FROM public.permissions WHERE id = $1', [permissionId]);
        }
        for (const userId of trackedUsers) {
          await client.query('DELETE FROM public.users WHERE id = $1', [userId]);
        }
        for (const tenantId of trackedTenants) {
          await client.query('DELETE FROM public.tenants WHERE id = $1', [tenantId]);
        }
      });
      if (rlsReady) {
        await client.query('DROP TABLE IF EXISTS public.sdk_rls_demo');
        await client.query(`DROP OWNED BY ${RLS_ROLE}`).catch(() => undefined);
        await client.query(`DROP ROLE IF EXISTS ${RLS_ROLE}`).catch(() => undefined);
      }
      if (createdTables.has('audit_events')) await client.query('DROP TABLE public.audit_events');
      if (createdTables.has('notifications')) await client.query('DROP TABLE public.notifications');
      if (createdTables.has('notification_preferences'))
        await client.query('DROP TABLE public.notification_preferences');
      if (createdTables.has('todo_tasks')) await client.query('DROP TABLE public.todo_tasks');
      if (createdTables.has('app_schema_migrations'))
        await client.query('DROP TABLE public.app_schema_migrations');
      if (createdTables.has('permissions')) await client.query('DROP TABLE public.permissions');
      if (createdTables.has('roles')) await client.query('DROP TABLE public.roles');
      if (createdTables.has('role_permissions'))
        await client.query('DROP TABLE public.role_permissions');
      if (createdTables.has('user_roles')) await client.query('DROP TABLE public.user_roles');
    } finally {
      await client.end();
    }
  }, 30_000);

  it('healthHandler 返回 { status: "ok" }', () => {
    expect(healthHandler()).toEqual({ status: 'ok' });
  });

  it('withUserContext：事务内设置 tenant/user/permissions（事务本地），不设 is_system，提交后复位', async (ctx) => {
    if (skipAll) return ctx.skip();
    const prisma = makePrisma(client);
    const tenantId = trackTenant(randomUUID());
    const userId = randomUUID();
    const inside = await withUserContext(
      prisma,
      ctxFor(tenantId, { userId, permissions: ['trip.request.create', 'trip.request.approve', 'trip.request.create'] }),
      async (tx) => {
        const rows = await tx.$queryRawUnsafe<
          Array<{ tenant_id: string | null; user_id: string | null; perms: string | null; is_system: string | null }>
        >(
          `SELECT current_setting('app.tenant_id', true) AS tenant_id,
                  current_setting('app.user_id', true) AS user_id,
                  current_setting('app.permissions', true) AS perms,
                  current_setting('app.is_system', true) AS is_system`,
        );
        return rows[0];
      },
    );
    expect(inside.tenant_id).toBe(tenantId);
    expect(inside.user_id).toBe(userId);
    expect(inside.perms).toBe('trip.request.approve,trip.request.create');
    expect(inside.is_system ?? '').toBe('');

    const after = await client.query<{ tenant_id: string | null }>(
      "SELECT current_setting('app.tenant_id', true) AS tenant_id",
    );
    expect(after.rows[0]?.tenant_id ?? '').toBe('');
  });

  it('withUserContext：permissions 空数组 → app.permissions=""；残留 app.is_system 抛错回滚', async (ctx) => {
    if (skipAll) return ctx.skip();
    const prisma = makePrisma(client);
    const tenantId = trackTenant(randomUUID());
    const emptyPerms = await withUserContext(prisma, ctxFor(tenantId, { permissions: [] }), async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ perms: string }>>(
        "SELECT current_setting('app.permissions', true) AS perms",
      );
      return rows[0]?.perms;
    });
    expect(emptyPerms).toBe('');

    await client.query("SELECT set_config('app.is_system', 'true', false)");
    try {
      await expect(
        withUserContext(prisma, ctxFor(tenantId), async () => 'should-not-run'),
      ).rejects.toThrow(/app\.is_system/);
    } finally {
      await client.query('RESET app.is_system');
    }
    // 回滚/复位后可正常开启新事务
    await expect(
      withUserContext(prisma, ctxFor(tenantId), async () => 'ok'),
    ).resolves.toBe('ok');
  });

  it('withSystemContext：设置 is_system=true，tenant 生效，提交后复位', async (ctx) => {
    if (skipAll) return ctx.skip();
    const prisma = makePrisma(client);
    const tenantId = trackTenant(randomUUID());
    const inside = await withSystemContext(prisma, tenantId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{ tenant_id: string | null; user_id: string | null; perms: string | null; is_system: string | null }>
      >(
        `SELECT current_setting('app.tenant_id', true) AS tenant_id,
                current_setting('app.user_id', true) AS user_id,
                current_setting('app.permissions', true) AS perms,
                current_setting('app.is_system', true) AS is_system`,
      );
      return rows[0];
    });
    expect(inside.tenant_id).toBe(tenantId);
    expect(inside.user_id ?? '').toBe('');
    expect(inside.perms ?? '').toBe('');
    expect(inside.is_system).toBe('true');

    const after = await client.query<{ is_system: string | null }>(
      "SELECT current_setting('app.is_system', true) AS is_system",
    );
    expect(after.rows[0]?.is_system ?? '').toBe('');
  });

  it('withUserContext 下 RLS 跨租户查询 0 行、跨租户写入被拒（非超级用户角色）', async (ctx) => {
    if (skipAll) return ctx.skip();
    if (!rlsReady) return ctx.skip();
    const prisma = makePrisma(client);
    const tenantA = trackTenant(randomUUID());
    const tenantB = trackTenant(randomUUID());
    await withTenantSetup(client, tenantA, async () => {
      await client.query('INSERT INTO public.sdk_rls_demo (tenant_id, name) VALUES ($1, $2)', [
        tenantA,
        'a-row',
      ]);
    });
    await withTenantSetup(client, tenantB, async () => {
      await client.query('INSERT INTO public.sdk_rls_demo (tenant_id, name) VALUES ($1, $2)', [
        tenantB,
        'b-row',
      ]);
    });

    const rows = await withUserContext(prisma, ctxFor(tenantA), async (tx) => {
      await tx.$queryRawUnsafe(`SET LOCAL ROLE ${RLS_ROLE}`);
      await tx.$queryRawUnsafe('SET LOCAL row_security = on');
      const result = await tx.$queryRawUnsafe<Array<{ tenant_id: string; name: string }>>(
        'SELECT tenant_id, name FROM public.sdk_rls_demo ORDER BY name',
      );
      return result;
    });
    expect(rows).toEqual([{ tenant_id: tenantA, name: 'a-row' }]);

    await expect(
      withUserContext(prisma, ctxFor(tenantA), async (tx) => {
        await tx.$queryRawUnsafe(`SET LOCAL ROLE ${RLS_ROLE}`);
        await tx.$executeRawUnsafe(
          'INSERT INTO public.sdk_rls_demo (tenant_id, name) VALUES ($1, $2)',
          tenantB,
          'cross-tenant-insert',
        );
      }),
    ).rejects.toThrow(/row-level security/i);

    // SET LOCAL ROLE 随事务结束复位
    const who = await client.query<{ current_user: string }>('SELECT current_user');
    expect(who.rows[0]?.current_user).not.toBe(RLS_ROLE);
  });

  it('auditRecord：同事务写入，tenant 取自 GUC，confirmationId / 非枚举 result 归入 params，回滚无残留', async (ctx) => {
    if (skipAll) return ctx.skip();
    const prisma = makePrisma(client);
    const tenantId = trackTenant(randomUUID());
    const refId = randomUUID();
    const confId = randomUUID();
    const sessionId = randomUUID();
    const testRunId = randomUUID();
    const deploymentId = randomUUID();

    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await auditRecord(tx, {
        eventType: 'action.execute',
        capabilityKey: 'trip.request.approve',
        params: { id: refId, approvalComment: '同意' },
        beforeData: { status: 'PENDING' },
        afterData: { status: 'APPROVED' },
        confirmationId: confId,
        result: { id: refId, status: 'APPROVED' },
        sessionId,
        specVersion: 1,
        planVersion: 2,
        codeVersion: 'v1',
        testRunId,
        deploymentId,
      });
    });

    const { rows } = await withSystemSetup(client, () =>
      client.query<{
        tenant_id: string;
        event_type: string;
        capability_key: string | null;
        session_id: string | null;
        spec_version: number | null;
        plan_version: number | null;
        code_version: string | null;
        test_run_id: string | null;
        deployment_id: string | null;
        result: string | null;
        params: Record<string, unknown>;
        before_data: Record<string, unknown>;
        after_data: Record<string, unknown>;
      }>(
        `SELECT tenant_id, event_type, capability_key, session_id, spec_version, plan_version,
                code_version, test_run_id, deployment_id, result, params, before_data, after_data
           FROM public.audit_events WHERE tenant_id = $1`,
        [tenantId],
      ),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      tenant_id: tenantId,
      event_type: 'action.execute',
      capability_key: 'trip.request.approve',
      session_id: sessionId,
      spec_version: 1,
      plan_version: 2,
      code_version: 'v1',
      test_run_id: testRunId,
      deployment_id: deploymentId,
      result: 'success',
      before_data: { status: 'PENDING' },
      after_data: { status: 'APPROVED' },
    });
    expect(rows[0].params).toMatchObject({
      id: refId,
      approvalComment: '同意',
      confirmationId: confId,
      result: { id: refId, status: 'APPROVED' },
    });

    // failure 枚举直接写 result 列；非法确认单在 params
    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await auditRecord(tx, { eventType: 'action.execute', result: 'failure', params: { x: 1 } });
    });
    const failRows = await withSystemSetup(client, () =>
      client.query<{ result: string | null; params: Record<string, unknown> }>(
        'SELECT result, params FROM public.audit_events WHERE tenant_id = $1 AND result = $2',
        [tenantId, 'failure'],
      ),
    );
    expect(failRows.rows).toHaveLength(1);
    expect(failRows.rows[0].params).toEqual({ x: 1 });

    // 同事务回滚：业务失败后审计无残留
    const rollbackTenant = trackTenant(randomUUID());
    await expect(
      withUserContext(prisma, ctxFor(rollbackTenant), async (tx) => {
        await auditRecord(tx, { eventType: 'action.execute', params: { rollback: true } });
        throw new Error('business-failed');
      }),
    ).rejects.toThrow('business-failed');
    const leftover = await withSystemSetup(client, () =>
      client.query('SELECT 1 FROM public.audit_events WHERE tenant_id = $1', [rollbackTenant]),
    );
    expect(leftover.rows).toHaveLength(0);
  });

  it('notify：按偏好/requiredPermissions 过滤，dedupeKey 幂等，同事务回滚无残留', async (ctx) => {
    if (skipAll) return ctx.skip();
    const prisma = makePrisma(client);
    const tenantId = trackTenant(randomUUID());
    const refId = randomUUID();
    const permCode = `test.notify.${randomUUID()}`;
    const u1 = randomUUID();
    const u2 = randomUUID();
    const u3 = randomUUID();
    const u4 = randomUUID();
    await grantPermission(u1, permCode, tenantId);
    await grantPermission(u2, permCode, tenantId);
    await grantPermission(u4, permCode, tenantId);
    await client.query(
      `INSERT INTO public.notification_preferences (id, user_id, type, enabled)
       VALUES (gen_random_uuid(), $1, 'trip.submitted', false), (gen_random_uuid(), $2, 'trip.submitted', true)`,
      [u2, u4],
    );

    const input = {
      tenantId,
      userIds: [u1, u2, u3, u4],
      type: 'trip.submitted' as const,
      title: '新的出差申请',
      body: '待审批',
      link: '/portal/trip-requests/x',
      refType: 'trip_request',
      refId,
      dedupeKey: `trip.submitted:${refId}`,
      requiredPermissions: [permCode],
    };

    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await notify(tx, input);
      await notify(tx, input); // 同事务幂等重放
    });

    const { rows } = await withSystemSetup(client, () =>
      client.query<{ user_id: string; type: string; link: string | null }>(
        'SELECT user_id, type, link FROM public.notifications WHERE tenant_id = $1 ORDER BY user_id',
        [tenantId],
      ),
    );
    expect(rows.map((r) => r.user_id).sort()).toEqual([u1, u4].sort());
    expect(rows[0].type).toBe('trip.submitted');
    expect(rows[0].link).toBe('/portal/trip-requests/x');

    // 重复 dedupeKey（新事务）仍幂等；无权限要求时偏好过滤仍生效（u2 关闭偏好 → 0 行）
    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await notify(tx, input);
      await notify(tx, { ...input, userIds: [u2], dedupeKey: `${input.dedupeKey}:2`, requiredPermissions: [] });
    });
    const after = await withSystemSetup(client, () =>
      client.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM public.notifications WHERE tenant_id = $1',
        [tenantId],
      ),
    );
    expect(after.rows[0].count).toBe('2');

    // 同事务回滚
    const rollbackTenant = trackTenant(randomUUID());
    await expect(
      withUserContext(prisma, ctxFor(rollbackTenant), async (tx) => {
        await notify(tx, {
          ...input,
          tenantId: rollbackTenant,
          userIds: [u1],
          dedupeKey: 'rollback-dedupe',
          requiredPermissions: [],
        });
        throw new Error('notify-rollback');
      }),
    ).rejects.toThrow('notify-rollback');
    const leftover = await withSystemSetup(client, () =>
      client.query('SELECT 1 FROM public.notifications WHERE tenant_id = $1', [rollbackTenant]),
    );
    expect(leftover.rows).toHaveLength(0);
  });

  it('todoOpen / todoComplete：部分唯一索引至多一条 open、权限过滤、按 type/userIds 完成、同事务回滚', async (ctx) => {
    if (skipAll) return ctx.skip();
    const prisma = makePrisma(client);
    const tenantId = trackTenant(randomUUID());
    const refId = randomUUID();
    const permCode = `test.todo.${randomUUID()}`;
    const u1 = randomUUID();
    const u2 = randomUUID();
    const u3 = randomUUID();
    await grantPermission(u1, permCode, tenantId);
    await grantPermission(u2, permCode, tenantId);

    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await todoOpen(tx, {
        tenantId,
        userId: u1,
        type: 'trip_approval',
        refType: 'trip_request',
        refId,
        title: '审批出差申请',
        source: 'trip',
        dueHint: '24h',
        requiredPermissions: [permCode],
      });
      await todoOpen(tx, {
        tenantId,
        userId: u1,
        type: 'trip_approval',
        refType: 'trip_request',
        refId,
        title: '审批出差申请（重复）',
        source: 'trip',
        requiredPermissions: [permCode],
      });
      // 缺权限 → 静默跳过
      await todoOpen(tx, {
        tenantId,
        userId: u3,
        type: 'trip_approval',
        refType: 'trip_request',
        refId,
        title: '无权用户不建待办',
        source: 'trip',
        requiredPermissions: [permCode],
      });
      await todoOpen(tx, {
        tenantId,
        userId: u2,
        type: 'trip_approval',
        refType: 'trip_request',
        refId,
        title: '审批出差申请 2',
        source: 'trip',
      });
    });

    const openRows = await withSystemSetup(client, () =>
      client.query<{ user_id: string; title: string; status: string }>(
        "SELECT user_id, title, status FROM public.todo_tasks WHERE tenant_id = $1 AND status = 'open' ORDER BY user_id",
        [tenantId],
      ),
    );
    expect(openRows.rows.map((r) => r.user_id).sort()).toEqual([u1, u2].sort());
    expect(openRows.rows.every((r) => r.status === 'open')).toBe(true);

    // 按 userIds 仅完成 u1
    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await todoComplete(tx, {
        refType: 'trip_request',
        refId,
        type: 'trip_approval',
        userIds: [u1],
      });
    });
    const afterOne = await withSystemSetup(client, () =>
      client.query<{ user_id: string; status: string; done_at: Date | null }>(
        'SELECT user_id, status, done_at FROM public.todo_tasks WHERE tenant_id = $1 ORDER BY user_id',
        [tenantId],
      ),
    );
    for (const row of afterOne.rows) {
      if (row.user_id === u1) {
        expect(row.status).toBe('done');
        expect(row.done_at).not.toBeNull();
      } else {
        expect(row.status).toBe('open');
        expect(row.done_at).toBeNull();
      }
    }

    // 无 userIds / 无 type 匹配剩余 open
    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await todoComplete(tx, { refType: 'trip_request', refId });
    });
    const leftovers = await withSystemSetup(client, () =>
      client.query("SELECT 1 FROM public.todo_tasks WHERE tenant_id = $1 AND status = 'open'", [
        tenantId,
      ]),
    );
    expect(leftovers.rows).toHaveLength(0);

    // 完成后可再次打开（部分唯一索引仅约束 open）
    await withUserContext(prisma, ctxFor(tenantId), async (tx) => {
      await todoOpen(tx, {
        tenantId,
        userId: u1,
        type: 'trip_approval',
        refType: 'trip_request',
        refId,
        title: '重新打开',
        source: 'trip',
      });
    });
    const reopened = await withSystemSetup(client, () =>
      client.query<{ status: string; count: string }>(
        "SELECT status, count(*)::text AS count FROM public.todo_tasks WHERE tenant_id = $1 GROUP BY status ORDER BY status",
        [tenantId],
      ),
    );
    // enum 排序（TodoTaskStatus 定义顺序 open → done）
    expect(reopened.rows).toEqual([
      { status: 'open', count: '1' },
      { status: 'done', count: '2' },
    ]);

    // 同事务回滚
    const rollbackTenant = trackTenant(randomUUID());
    await expect(
      withUserContext(prisma, ctxFor(rollbackTenant), async (tx) => {
        await todoOpen(tx, {
          tenantId: rollbackTenant,
          userId: u1,
          type: 'trip_approval',
          refType: 'trip_request',
          refId: randomUUID(),
          title: '回滚待办',
          source: 'trip',
        });
        await todoComplete(tx, { refType: 'trip_request', refId });
        throw new Error('todo-rollback');
      }),
    ).rejects.toThrow('todo-rollback');
    const todoLeftover = await withSystemSetup(client, () =>
      client.query('SELECT 1 FROM public.todo_tasks WHERE tenant_id = $1', [rollbackTenant]),
    );
    expect(todoLeftover.rows).toHaveLength(0);
  });

  it('runMigrations：按序应用 / 幂等重跑 / checksum 不一致中止 / 单文件失败回滚', async (ctx) => {
    if (skipAll) return ctx.skip();
    const root = await mkdtemp(join(tmpdir(), 'app-sdk-mig-'));
    const dir = join(root, 'migrations');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(dir);
    const suffix = randomUUID().slice(0, 8);
    const appKey = `sdk-test-${suffix}`;
    const schema = `app_${appKey.replace(/-/g, '_')}`;
    trackedAppKeys.add(appKey);
    trackedSchemas.add(schema);
    const deploymentId = randomUUID();

    try {
      await client.query(`CREATE SCHEMA ${schema}`);
      const sql1 = `CREATE TABLE items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        name text NOT NULL
      );
      ALTER TABLE items ENABLE ROW LEVEL SECURITY;
      CREATE POLICY items_tenant ON items
        USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
        WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
      `;
      const sql2 = 'ALTER TABLE items ADD COLUMN note text;\n';
      await writeFile(join(dir, '0001_init.sql'), sql1);
      await writeFile(join(dir, '0002_add_note.sql'), sql2);
      await writeFile(join(dir, 'README.md'), 'ignored\n');

      const first = await runMigrations({
        dir,
        migrateDatabaseUrl: TEST_DATABASE_URL!,
        appKey,
        deploymentId,
      });
      expect(first.applied).toEqual(['0001_init.sql', '0002_add_note.sql']);

      const tableCheck = await client.query<{ reg: string | null }>(
        `SELECT to_regclass('${schema}.items')::text AS reg`,
      );
      expect(tableCheck.rows[0]?.reg).toBe(`${schema}.items`);
      const cols = await client.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = 'items' ORDER BY column_name`,
        [schema],
      );
      expect(cols.rows.map((r) => r.column_name)).toEqual(['id', 'name', 'note', 'tenant_id']);

      const migRows = await client.query<{ filename: string; checksum: string }>(
        'SELECT filename, checksum FROM public.app_schema_migrations WHERE app_key = $1 ORDER BY filename',
        [appKey],
      );
      expect(migRows.rows.map((r) => r.filename)).toEqual(['0001_init.sql', '0002_add_note.sql']);
      expect(migRows.rows[0].checksum).toBe(
        createHash('sha256').update(sql1, 'utf8').digest('hex'),
      );

      // 重跑幂等
      const second = await runMigrations({
        dir,
        migrateDatabaseUrl: TEST_DATABASE_URL!,
        appKey,
        deploymentId: randomUUID(),
      });
      expect(second.applied).toEqual([]);

      // checksum 变更 → 失败且不继续执行后续文件
      await writeFile(join(dir, '0001_init.sql'), `${sql1}-- changed\n`);
      await writeFile(join(dir, '0003_late.sql'), 'CREATE TABLE late_table (id uuid PRIMARY KEY);\n');
      const err = await runMigrations({
        dir,
        migrateDatabaseUrl: TEST_DATABASE_URL!,
        appKey,
        deploymentId,
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(MigrationChecksumError);
      expect((err as MigrationChecksumError).code).toBe('checksum_mismatch');
      const late = await client.query<{ reg: string | null }>(
        `SELECT to_regclass('${schema}.late_table')::text AS reg`,
      );
      expect(late.rows[0]?.reg).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }

    // 单文件失败整文件回滚，修复后从失败文件续跑
    const root2 = await mkdtemp(join(tmpdir(), 'app-sdk-mig2-'));
    const dir2 = join(root2, 'migrations');
    const { mkdir: mkdir2 } = await import('node:fs/promises');
    await mkdir2(dir2);
    const appKey2 = `sdk-rb-${randomUUID().slice(0, 8)}`;
    const schema2 = `app_${appKey2.replace(/-/g, '_')}`;
    trackedAppKeys.add(appKey2);
    trackedSchemas.add(schema2);
    try {
      await client.query(`CREATE SCHEMA ${schema2}`);
      await writeFile(join(dir2, '0001_good.sql'), 'CREATE TABLE good_table (id uuid PRIMARY KEY);\n');
      await writeFile(
        join(dir2, '0002_bad.sql'),
        'CREATE TABLE bad_table (id uuid PRIMARY KEY);\nSELECT * FROM does_not_exist;\n',
      );
      await expect(
        runMigrations({
          dir: dir2,
          migrateDatabaseUrl: TEST_DATABASE_URL!,
          appKey: appKey2,
          deploymentId: randomUUID(),
        }),
      ).rejects.toThrow(/does_not_exist/);

      const rec = await client.query<{ filename: string }>(
        'SELECT filename FROM public.app_schema_migrations WHERE app_key = $1 ORDER BY filename',
        [appKey2],
      );
      expect(rec.rows.map((r) => r.filename)).toEqual(['0001_good.sql']);
      const badTable = await client.query<{ reg: string | null }>(
        `SELECT to_regclass('${schema2}.bad_table')::text AS reg`,
      );
      expect(badTable.rows[0]?.reg).toBeNull();

      await writeFile(join(dir2, '0002_bad.sql'), 'CREATE TABLE bad_table (id uuid PRIMARY KEY);\n');
      const resumed = await runMigrations({
        dir: dir2,
        migrateDatabaseUrl: TEST_DATABASE_URL!,
        appKey: appKey2,
        deploymentId: randomUUID(),
      });
      expect(resumed.applied).toEqual(['0002_bad.sql']);
    } finally {
      await rm(root2, { recursive: true, force: true });
    }

    // 非法 appKey / 空目录
    await expect(
      runMigrations({
        dir: join(tmpdir(), 'nonexistent-not-used'),
        migrateDatabaseUrl: TEST_DATABASE_URL!,
        appKey: 'Bad_Key',
      }),
    ).rejects.toThrow(/invalid appKey/);
  });
});
