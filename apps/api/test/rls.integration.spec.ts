/**
 * C4 §6 / C8 §6 · W2 平台迁移 + RLS 隔离集成测试（真实 Postgres，禁止 skip 冒充通过）。
 *
 * 前置（CI 步骤 / 本机）：
 *   1) psql "$ADMIN_DATABASE_URL" -f docker/init-db.sql
 *   2) DATABASE_URL=<migrator> pnpm --filter @xingyu/api exec prisma migrate deploy --schema prisma/schema.prisma
 *   3) psql "$ADMIN_DATABASE_URL" -f apps/api/test/fixtures/q14-app-fixture.sql
 *   4) REQUIRE_RLS_TESTS=1 TEST_DATABASE_URL=<xingyu_app> MIGRATE_DATABASE_URL=<xingyu_migrator> \
 *      TEST_APP_KEY=trip-request TEST_APP_DATABASE_URL=<xingyu_app_trip_request> \
 *      pnpm --filter @xingyu/api test -- rls.integration
 *
 * REQUIRE_RLS_TESTS=1 时任何前提缺失直接失败（不 skip）。
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { startPgBoss } from '../src/queue/boss';

const REQUIRE = process.env.REQUIRE_RLS_TESTS === '1';
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const TEST_APP_DATABASE_URL = process.env.TEST_APP_DATABASE_URL;
const TEST_APP_KEY = process.env.TEST_APP_KEY;

if (REQUIRE && !TEST_DATABASE_URL) {
  throw new Error('REQUIRE_RLS_TESTS=1 但未设置 TEST_DATABASE_URL');
}

function migratorUrl(): string | undefined {
  return (
    process.env.MIGRATE_DATABASE_URL ||
    process.env.DATABASE_URL ||
    (TEST_DATABASE_URL
      ? TEST_DATABASE_URL.replace(/postgresql:\/\/[^@]+@/, 'postgresql://xingyu_migrator:xingyu_migrator@')
      : undefined)
  );
}

const describePg = TEST_DATABASE_URL ? describe : describe.skip;

/** audit_events 无 DELETE 策略（FORCE RLS）：有 admin 超级用户连接时用它清理，否则 migrator 删除 0 行。 */
async function cleanupAuditEvents(migrator: string): Promise<void> {
  await withClient(process.env.ADMIN_DATABASE_URL || migrator, async (c) => {
    await c.query('DELETE FROM public.audit_events WHERE event_type LIKE $1', ['rls.test.%']);
  });
}

const PLATFORM_TABLES = [
  'users', 'departments', 'permissions', 'roles', 'role_permissions', 'user_roles',
  'capabilities', 'capability_versions', 'capability_aliases', 'action_confirmations',
  'audit_events', 'dev_sessions', 'dev_messages', 'module_specs', 'design_plans',
  'code_versions', 'code_version_files', 'code_reviews', 'test_runs', 'test_reports',
  'dev_confirmations', 'applications', 'app_deployments', 'app_schema_migrations',
  'notifications', 'notification_preferences', 'todo_tasks', 'file_objects', 'idempotency_keys',
] as const;

const TENANT_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const TENANT_B = 'bbbbbbbb-2222-4222-8222-222222222222';
const USER_A = 'aaaaaaaa-1111-4111-8111-1111111111a1';
const USER_B = 'bbbbbbbb-2222-4222-8222-2222222222b1';
const DEPT_A = 'aaaaaaaa-1111-4111-8111-1111111111d1';
const DEPT_B = 'bbbbbbbb-2222-4222-8222-2222222222d2';
const PERM_CODE = 'rls.test.approve';
const ROLE_KEY_A = 'rls_test_role_a';

async function withClient(url: string, fn: (c: Client) => Promise<void>): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await fn(client);
  } finally {
    await client.end();
  }
}

async function asTenant(
  client: Client,
  ctx: { tenant: string; user?: string; permissions?: string; system?: boolean },
  fn: () => Promise<void>,
): Promise<void> {
  await client.query('BEGIN');
  try {
    if (ctx.system) {
      await client.query("SELECT set_config('app.is_system', 'true', true)");
    } else {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [ctx.tenant]);
      await client.query("SELECT set_config('app.user_id', $1, true)", [ctx.user ?? '']);
      await client.query("SELECT set_config('app.permissions', $1, true)", [ctx.permissions ?? '']);
    }
    await fn();
  } finally {
    await client.query('ROLLBACK');
  }
}

describePg('W2 平台迁移 + RLS 隔离（真实 Postgres）', () => {
  const migrator = migratorUrl();
  const apiRoot = resolve(__dirname, '..');

  beforeAll(async () => {
    if (!migrator) throw new Error('missing migrator connection URL');
    // 迁移已由 CI/本机执行；此处再确认到 head 且幂等（可重复执行）。
    const prismaBin = resolve(apiRoot, 'node_modules/.bin/prisma');
    for (let i = 0; i < 2; i += 1) {
      execFileSync(prismaBin, ['migrate', 'deploy', '--schema', 'prisma/schema.prisma'], {
        cwd: apiRoot,
        env: { ...process.env, DATABASE_URL: migrator },
        stdio: 'pipe',
      });
    }
    // 清理历史残留（若有），保证可重复运行；并建立测试租户
    await withClient(migrator, async (c) => {
      await c.query(
        `INSERT INTO public.tenants (id, name, updated_at) VALUES ($1, 'RLS 租户A', now()), ($2, 'RLS 租户B', now())
         ON CONFLICT (id) DO NOTHING`,
        [TENANT_A, TENANT_B],
      );
      await c.query("SELECT set_config('app.is_system', 'true', false)");
      await c.query('DELETE FROM public.user_roles WHERE user_id IN ($1, $2)', [USER_A, USER_B]);
      await c.query('DELETE FROM public.users WHERE id IN ($1, $2)', [USER_A, USER_B]);
      await c.query('DELETE FROM public.departments WHERE id IN ($1, $2)', [DEPT_A, DEPT_B]);
      await c.query('DELETE FROM public.role_permissions WHERE role_id IN (SELECT id FROM public.roles WHERE key = $1)', [ROLE_KEY_A]);
      await c.query('DELETE FROM public.roles WHERE key = $1 AND tenant_id = $2', [ROLE_KEY_A, TENANT_A]);
      await c.query('DELETE FROM public.permissions WHERE code = $1', [PERM_CODE]);
      await c.query('DELETE FROM public.code_reviews WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.code_versions WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.dev_sessions WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.app_deployments WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.applications WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.todo_tasks WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query(
        `INSERT INTO public.departments (id, tenant_id, name, updated_at)
         VALUES ($1, $2, 'RLS 部门A', now()), ($3, $4, 'RLS 部门B', now())
         ON CONFLICT (id) DO NOTHING`,
        [DEPT_A, TENANT_A, DEPT_B, TENANT_B],
      );
      await c.query(
        `INSERT INTO public.users (id, tenant_id, email, display_name, department_id, status, updated_at)
         VALUES ($1, $2, 'rls-a@example.test', 'RLS 用户A', $3, 'active', now()),
                ($4, $5, 'rls-b@example.test', 'RLS 用户B', $6, 'active', now())
         ON CONFLICT (id) DO NOTHING`,
        [USER_A, TENANT_A, DEPT_A, USER_B, TENANT_B, DEPT_B],
      );
      await c.query("SELECT set_config('app.is_system', '', false)");
    });
    await cleanupAuditEvents(migrator);
  }, 60_000);

  afterAll(async () => {
    if (!migrator) return;
    await withClient(migrator, async (c) => {
      await c.query("SELECT set_config('app.is_system', 'true', false)");
      await c.query('DELETE FROM public.user_roles WHERE user_id IN ($1, $2)', [USER_A, USER_B]);
      await c.query('DELETE FROM public.users WHERE id IN ($1, $2)', [USER_A, USER_B]);
      await c.query('DELETE FROM public.departments WHERE id IN ($1, $2)', [DEPT_A, DEPT_B]);
      await c.query('DELETE FROM public.role_permissions WHERE role_id IN (SELECT id FROM public.roles WHERE key = $1)', [ROLE_KEY_A]);
      await c.query('DELETE FROM public.roles WHERE key = $1 AND tenant_id = $2', [ROLE_KEY_A, TENANT_A]);
      await c.query('DELETE FROM public.permissions WHERE code = $1', [PERM_CODE]);
      await c.query('DELETE FROM public.code_reviews WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.code_versions WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.dev_sessions WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.app_deployments WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.applications WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query('DELETE FROM public.todo_tasks WHERE tenant_id IN ($1, $2)', [TENANT_A, TENANT_B]);
      await c.query("SELECT set_config('app.is_system', '', false)");
      await c.query('DELETE FROM public.tenants WHERE id IN ($1, $2)', [TENANT_A, TENANT_B]);
      // 清掉可能插入的 app 测试行（表存在时）
      await c.query("DELETE FROM app_trip_request.trip_requests WHERE title LIKE 'rls-test%'").catch(() => undefined);
    });
    await cleanupAuditEvents(migrator);
  }, 30_000);

  it('① 迁移到 head 且幂等；29 张平台表 + sessions + user_directory 视图存在', async () => {
    await withClient(migrator!, async (c) => {
      const { rows: tables } = await c.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
      );
      const names = new Set(tables.map((r) => r.table_name));
      for (const t of PLATFORM_TABLES) expect(names.has(t), `missing table ${t}`).toBe(true);
      expect(names.has('sessions')).toBe(true);
      expect(names.has('tenants')).toBe(true);
      const { rows: views } = await c.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.views WHERE table_schema = 'public'`,
      );
      expect(views.map((v) => v.table_name)).toContain('user_directory');
      const { rows: idx } = await c.query<{ indexname: string; indexdef: string }>(
        `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname IN
          ('code_reviews_one_effective_approved', 'app_deployments_one_active', 'todo_tasks_one_open')`,
      );
      expect(idx).toHaveLength(3);
      for (const row of idx) expect(row.indexdef).toMatch(/WHERE/i);
    });
  });

  it('② 所有含 tenant_id 的平台表 ENABLE + FORCE RLS', async () => {
    await withClient(migrator!, async (c) => {
      const { rows } = await c.query<{ table_name: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
        `SELECT c.relname AS table_name, c.relrowsecurity, c.relforcerowsecurity
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r'
           AND EXISTS (SELECT 1 FROM information_schema.columns col
                       WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'tenant_id')
         ORDER BY c.relname`,
      );
      expect(rows.length).toBeGreaterThanOrEqual(24);
      for (const row of rows) {
        expect(row.relrowsecurity, `${row.table_name} relrowsecurity`).toBe(true);
        expect(row.relforcerowsecurity, `${row.table_name} relforcerowsecurity`).toBe(true);
      }
      expect(rows.map((r) => r.table_name)).toContain('audit_events');
    });
  });

  it('③ xingyu_app 无 BYPASSRLS/非 superuser；表与视图 owner 均为 xingyu_migrator', async () => {
    await withClient(migrator!, async (c) => {
      const { rows: role } = await c.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
        "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'xingyu_app'",
      );
      expect(role[0]).toEqual({ rolsuper: false, rolbypassrls: false });
      const { rows: owned } = await c.query<{ tablename: string; tableowner: string }>(
        `SELECT tablename, tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1::text[])`,
        [[...PLATFORM_TABLES, 'sessions']],
      );
      expect(owned).toHaveLength(PLATFORM_TABLES.length + 1);
      for (const t of owned) expect(t.tableowner, t.tablename).toBe('xingyu_migrator');
      const { rows: viewInfo } = await c.query<{ viewowner: string; reloptions: string[] | null }>(
        `SELECT pg_get_userbyid(c.relowner) AS viewowner, c.reloptions
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'v' AND c.relname = 'user_directory'`,
      );
      expect(viewInfo[0].viewowner).toBe('xingyu_migrator');
      expect((viewInfo[0].reloptions ?? []).join(',')).toContain('security_barrier');
      const { rows: def } = await c.query<{ def: string }>(
        "SELECT pg_get_viewdef('public.user_directory'::regclass, true) AS def",
      );
      expect(def[0].def).toMatch(/app\.tenant_id/);
    });
  });

  it('④ 租户 A 查询租户 B 数据 = 0 行；⑤ 跨租户 INSERT 被 WITH CHECK 拒绝', async () => {
    await withClient(TEST_DATABASE_URL!, async (c) => {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.tenant_id', $1, true)", [TENANT_A]);
      await c.query("SELECT set_config('app.user_id', $1, true)", [USER_A]);
      await c.query("SELECT set_config('app.permissions', '', true)");
      await c.query(
        `INSERT INTO public.audit_events (id, tenant_id, event_type, result)
         VALUES ($1, $2, 'rls.test.a', 'success')`,
        [randomUUID(), TENANT_A],
      );
      await c.query('COMMIT');

      await c.query('BEGIN');
      await c.query("SELECT set_config('app.tenant_id', $1, true)", [TENANT_B]);
      await c.query("SELECT set_config('app.user_id', $1, true)", [USER_B]);
      await c.query("SELECT set_config('app.permissions', '', true)");
      await c.query(
        `INSERT INTO public.audit_events (id, tenant_id, event_type, result)
         VALUES ($1, $2, 'rls.test.b', 'success')`,
        [randomUUID(), TENANT_B],
      );
      await c.query('COMMIT');

      await asTenant(c, { tenant: TENANT_A, user: USER_A }, async () => {
        const { rows } = await c.query('SELECT event_type FROM public.audit_events WHERE tenant_id = $1', [TENANT_B]);
        expect(rows).toHaveLength(0);
        const { rows: all } = await c.query('SELECT DISTINCT tenant_id FROM public.audit_events');
        expect(all.map((r) => r.tenant_id)).toEqual([TENANT_A]);
        await expect(
          c.query(
            `INSERT INTO public.audit_events (id, tenant_id, event_type, result)
             VALUES ($1, $2, 'rls.test.cross', 'success')`,
            [randomUUID(), TENANT_B],
          ),
        ).rejects.toThrow(/row-level security policy/i);
      });
    });
  });

  it('⑥ 无 app.tenant_id 查询 = 0 行；无上下文 INSERT 被拒', async () => {
    await withClient(TEST_DATABASE_URL!, async (c) => {
      const { rows } = await c.query("SELECT 1 FROM public.audit_events WHERE event_type LIKE 'rls.test.%'");
      expect(rows).toHaveLength(0);
      await expect(
        c.query(
          `INSERT INTO public.audit_events (id, tenant_id, event_type, result)
           VALUES ($1, $2, 'rls.test.noguc', 'success')`,
          [randomUUID(), TENANT_A],
        ),
      ).rejects.toThrow(/row-level security policy/i);
    });
  });

  it('⑦ user_directory 只返回本租户（视图 + 租户过滤 + security_barrier）', async () => {
    await withClient(TEST_DATABASE_URL!, async (c) => {
      await asTenant(c, { tenant: TENANT_A, user: USER_A }, async () => {
        const { rows } = await c.query<{ id: string; tenant_id: string; department_name: string }>(
          'SELECT id, tenant_id, department_name FROM public.user_directory',
        );
        expect(rows.map((r) => r.id)).toEqual([USER_A]);
        expect(rows[0].department_name).toBe('RLS 部门A');
        const { rows: cross } = await c.query('SELECT id FROM public.user_directory WHERE tenant_id = $1', [TENANT_B]);
        expect(cross).toHaveLength(0);
      });
      await asTenant(c, { tenant: TENANT_B, user: USER_B }, async () => {
        const { rows } = await c.query<{ id: string }>('SELECT id FROM public.user_directory');
        expect(rows.map((r) => r.id)).toEqual([USER_B]);
      });
      const { rows: noCtx } = await c.query('SELECT id FROM public.user_directory');
      expect(noCtx).toHaveLength(0);
    });
  });

  it('⑧ xingyu_app 对 audit_events 无 UPDATE/DELETE 权限', async () => {
    await withClient(TEST_DATABASE_URL!, async (c) => {
      await expect(
        c.query("UPDATE public.audit_events SET result = 'failure' WHERE event_type LIKE 'rls.test.%'"),
      ).rejects.toThrow(/permission denied/i);
      await expect(c.query("DELETE FROM public.audit_events WHERE event_type LIKE 'rls.test.%'")).rejects.toThrow(
        /permission denied/i,
      );
    });
  });

  it('⑨ 权限撤销立即生效（按请求查 DB）；Q14 跨应用 schema 默认拒绝', async (ctx) => {
    const appKey = TEST_APP_KEY;
    if (!appKey || !TEST_APP_DATABASE_URL) {
      if (REQUIRE) throw new Error('REQUIRE_RLS_TESTS=1 需注入 TEST_APP_KEY 与 TEST_APP_DATABASE_URL');
      return ctx.skip();
    }
    const schema = `app_${appKey.replace(/-/g, '_')}`;

    // 权限撤销：同一查询在 DELETE role_permissions 前后结果变化（权限即查即用，不缓存）
    await withClient(TEST_DATABASE_URL!, async (c) => {
      await asTenant(c, { tenant: TENANT_A, user: USER_A, permissions: '' }, async () => {
        await c.query(
          `INSERT INTO public.permissions (id, code, name) VALUES ($1, $2, 'RLS 测试权限')
           ON CONFLICT (code) DO NOTHING`,
          [randomUUID(), PERM_CODE],
        );
        const roleId = randomUUID();
        await c.query(
          `INSERT INTO public.roles (id, key, name, tenant_id, updated_at) VALUES ($1, $2, 'RLS 测试角色', $3, now())
           ON CONFLICT (tenant_id, key) DO NOTHING`,
          [roleId, ROLE_KEY_A, TENANT_A],
        );
        const { rows: roleRows } = await c.query<{ id: string }>(
          'SELECT id FROM public.roles WHERE tenant_id = $1 AND key = $2',
          [TENANT_A, ROLE_KEY_A],
        );
        const { rows: permRows } = await c.query<{ id: string }>(
          'SELECT id FROM public.permissions WHERE code = $1',
          [PERM_CODE],
        );
        await c.query(
          `INSERT INTO public.role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [roleRows[0].id, permRows[0].id],
        );
        await c.query(
          `INSERT INTO public.user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [USER_A, roleRows[0].id],
        );

        const queryPerms = async (): Promise<string[]> => {
          const { rows } = await c.query<{ code: string }>(
            `SELECT DISTINCT p.code FROM public.user_roles ur
             JOIN public.role_permissions rp ON rp.role_id = ur.role_id
             JOIN public.permissions p ON p.id = rp.permission_id
             WHERE ur.user_id = $1 ORDER BY p.code`,
            [USER_A],
          );
          return rows.map((r) => r.code);
        };
        expect(await queryPerms()).toContain(PERM_CODE);
        await c.query('DELETE FROM public.role_permissions WHERE role_id = $1 AND permission_id = $2', [
          roleRows[0].id,
          permRows[0].id,
        ]);
        expect(await queryPerms()).not.toContain(PERM_CODE);
      });
    });

    // Q14：xingyu_app_<key> 仅能访问本应用 schema；跨应用 schema / 平台表默认拒绝
    await withClient(TEST_APP_DATABASE_URL, async (c) => {
      await asTenant(c, { tenant: TENANT_A, user: USER_A, permissions: 'rls.test.approve' }, async () => {
        await c.query(
          `INSERT INTO ${schema}.trip_requests
             (tenant_id, title, applicant_user_id, approver_user_id, department_id, created_by)
           VALUES ($1, 'rls-test-own', $2, $2, $3, $2)`,
          [TENANT_A, USER_A, DEPT_A],
        );
        const { rows } = await c.query(`SELECT title FROM ${schema}.trip_requests WHERE title = 'rls-test-own'`);
        expect(rows).toHaveLength(1);
        const { rows: dir } = await c.query('SELECT id FROM public.user_directory');
        expect(dir.map((r) => r.id)).toEqual([USER_A]);
      });
      // 每个被拒查询独立执行（避免事务进入 aborted 状态影响后续断言）
      await expect(c.query('SELECT * FROM app_other.secrets LIMIT 1')).rejects.toThrow(/permission denied/i);
      await expect(c.query('SELECT * FROM public.users LIMIT 1')).rejects.toThrow(/permission denied/i);
      await expect(c.query("UPDATE public.audit_events SET result = 'failure' WHERE 1=0")).rejects.toThrow(
        /permission denied/i,
      );
    });

    // 平台角色 xingyu_app 访问应用 schema 同样被拒（默认拒绝）
    await withClient(TEST_DATABASE_URL!, async (c) => {
      await expect(c.query(`SELECT * FROM ${schema}.trip_requests LIMIT 1`)).rejects.toThrow(/permission denied/i);
    });
  });

  it('⑩ 部分唯一索引：有效 approved review / 在途部署 / open 待办互斥', async () => {
    await withClient(TEST_DATABASE_URL!, async (c) => {
      const beginTenant = async (): Promise<void> => {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.tenant_id', $1, true)", [TENANT_A]);
        await c.query("SELECT set_config('app.user_id', $1, true)", [USER_A]);
        await c.query("SELECT set_config('app.permissions', '', true)");
      };
      const run = async (fn: () => Promise<unknown>): Promise<void> => {
        await beginTenant();
        try {
          await fn();
          await c.query('COMMIT');
        } catch (err) {
          await c.query('ROLLBACK');
          throw err;
        }
      };
      const expectReject = async (pattern: RegExp, fn: () => Promise<unknown>): Promise<void> => {
        await beginTenant();
        try {
          await expect(fn()).rejects.toThrow(pattern);
        } finally {
          await c.query('ROLLBACK').catch(() => undefined);
        }
      };

      const appId = randomUUID();
      await run(async () => {
        await c.query(
          `INSERT INTO public.applications (id, tenant_id, key, name, status, manifest, updated_at)
           VALUES ($1, $2, 'rls-app', 'RLS App', 'active', '{}', now())`,
          [appId, TENANT_A],
        );
      });
      const insertDeployment = (id: string, tag: string) =>
        c.query(
          `INSERT INTO public.app_deployments
             (id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, created_by)
           VALUES ($1, $2, $3, $4, 'deploy', 'pending', '0.1.0', $5, $6)`,
          [id, TENANT_A, appId, randomUUID(), tag, USER_A],
        );
      const d1 = randomUUID();
      await run(() => insertDeployment(d1, 'img:1'));
      await expectReject(/app_deployments_one_active|duplicate key/i, () => insertDeployment(randomUUID(), 'img:2'));
      await run(async () => {
        await c.query("UPDATE public.app_deployments SET status = 'healthy' WHERE id = $1", [d1]);
      });
      await run(() => insertDeployment(randomUUID(), 'img:2'));

      const todoRef = randomUUID();
      const t1 = randomUUID();
      const insertTodo = (id: string) =>
        c.query(
          `INSERT INTO public.todo_tasks (id, tenant_id, user_id, type, ref_type, ref_id, title, source, status)
           VALUES ($1, $2, $3, 'trip_approval', 'trip_request', $4, '待审批', 'seed', 'open')`,
          [id, TENANT_A, USER_A, todoRef],
        );
      await run(() => insertTodo(t1));
      await expectReject(/todo_tasks_one_open|duplicate key/i, () => insertTodo(randomUUID()));
      await run(async () => {
        await c.query("UPDATE public.todo_tasks SET status = 'done', done_at = now() WHERE id = $1", [t1]);
      });
      await run(() => insertTodo(randomUUID()));

      const sessionId = randomUUID();
      const versionId = randomUUID();
      await run(async () => {
        await c.query(
          `INSERT INTO public.dev_sessions (id, tenant_id, title, state, created_by, updated_at)
           VALUES ($1, $2, 'RLS 会话', 'DRAFT', $3, now())`,
          [sessionId, TENANT_A, USER_A],
        );
        await c.query(
          `INSERT INTO public.code_versions
             (id, tenant_id, session_id, plan_id, plan_version, version, template_version, source,
              content_hash, artifacts, status, created_by)
           VALUES ($1, $2, $3, $4, 1, 1, '0.1.0', 'generated', 'hash', '{}', 'generated', $5)`,
          [versionId, TENANT_A, sessionId, randomUUID(), USER_A],
        );
      });
      const insertReview = (decision: 'approved' | 'rejected') =>
        c.query(
          `INSERT INTO public.code_reviews
             (id, tenant_id, code_version_id, plan_version, reviewer_id, decision, comments, diff_hash)
           VALUES ($1, $2, $3, 1, $4, $5, '[]', 'diff-hash')`,
          [randomUUID(), TENANT_A, versionId, USER_A, decision],
        );
      await run(() => insertReview('rejected'));
      const approved1 = randomUUID();
      await run(async () => {
        await c.query(
          `INSERT INTO public.code_reviews
             (id, tenant_id, code_version_id, plan_version, reviewer_id, decision, comments, diff_hash)
           VALUES ($1, $2, $3, 1, $4, 'approved', '[]', 'diff-hash')`,
          [approved1, TENANT_A, versionId, USER_A],
        );
      });
      await expectReject(/code_reviews_one_effective_approved|duplicate key/i, () => insertReview('approved'));
      await run(async () => {
        await c.query('UPDATE public.code_reviews SET superseded_at = now() WHERE id = $1', [approved1]);
      });
      await run(() => insertReview('approved'));
      await beginTenant();
      const { rows } = await c.query<{ count: string }>(
        `SELECT count(*) FROM public.code_reviews WHERE code_version_id = $1 AND decision = 'approved' AND superseded_at IS NULL`,
        [versionId],
      );
      await c.query('COMMIT');
      expect(Number(rows[0].count)).toBe(1);
    });
  });

  it('⑪ pgboss schema 存在且 xingyu_app 具备 USAGE/CREATE；运行期可启动 pg-boss', async () => {
    await withClient(migrator!, async (c) => {
      const { rows } = await c.query<{ usage: boolean; create: boolean; owner: string }>(
        `SELECT has_schema_privilege('xingyu_app', 'pgboss', 'USAGE') AS usage,
                has_schema_privilege('xingyu_app', 'pgboss', 'CREATE') AS create,
                pg_get_userbyid(nspowner) AS owner
           FROM pg_namespace WHERE nspname = 'pgboss'`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ usage: true, create: true, owner: 'xingyu_migrator' });
    });
    const boss = await startPgBoss(TEST_DATABASE_URL!, { schema: 'pgboss', queues: [] });
    await boss.stop();
  }, 30_000);
});
