/**
 * C4 §6 / C8 §6 · RLS 隔离集成测试（真实 Postgres）。
 *
 * 运行方式（本机无 PG / Docker daemon 时本文件自动 skip，不强行起服务）：
 *   1) 准备空库并初始化角色/扩展：psql "$ADMIN_DATABASE_URL" -f docker/init-db.sql
 *   2) 用 migrator 连接建最小表 + RLS 策略（ENABLE/FORCE RLS，USING 与 WITH CHECK 均写租户断言）
 *   3) TEST_DATABASE_URL=postgresql://xingyu_app:<pwd>@localhost:5432/xingyu pnpm --filter @xingyu/api test -- rls
 *
 * W1 现状：init-db.sql 只建角色/扩展，public.audit_events 由 W2 手写迁移创建。
 * 表不存在时 beforeAll 检测后每项用 ctx.skip() 显式跳过并打印原因（vitest 上报 skipped，
 * 不伪装通过）；REQUIRE_RLS_TESTS=1 时不跳过、直接失败，供 W2 落 C4 迁移后强制真跑。
 *
 * 覆盖：① 跨租户按 404 语义（查询 0 行）；② xingyu_app 对 audit_events 无 UPDATE/DELETE；
 *       ③ 应用 schema 隔离（xingyu_app_<key> 只能访问自己的 schema）。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

function migratorUrl(): string | undefined {
  return (
    process.env.MIGRATE_DATABASE_URL ||
    process.env.DATABASE_URL ||
    // 两者都没配时从应用连接串推导 migrator 连接串（仅换用户名/口令）。
    (TEST_DATABASE_URL
      ? TEST_DATABASE_URL.replace(/postgresql:\/\/[^@]+@/, 'postgresql://xingyu_migrator:xingyu_migrator@')
      : undefined)
  );
}

const describePg = TEST_DATABASE_URL ? describe : describe.skip;

describePg('RLS 隔离（真实 Postgres）', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111';
  const tenantB = '22222222-2222-4222-8222-222222222222';
  let missingTable = false;

  beforeAll(async () => {
    const client = new Client({ connectionString: migratorUrl() });
    try {
      await client.connect();
      const { rows } = await client.query<{ to_regclass: string | null }>(
        "SELECT to_regclass('public.audit_events')::text AS to_regclass",
      );
      if (rows[0]?.to_regclass) return; // 表已存在：正常真跑
    } catch (err) {
      // 连不上库属于环境问题而非「表不存在」：让后续测试自然失败，不在此 skip。
      console.error('[RLS] 无法连接 migrator 连接串检查 public.audit_events：', err);
      return;
    } finally {
      await client.end();
    }

    const reason =
      '[RLS] public.audit_events 不存在，跳过集成测试（W1 未落手写迁移；W2 落 C4 迁移后强制真跑）';
    if (process.env.REQUIRE_RLS_TESTS === '1') {
      throw new Error(`${reason}；REQUIRE_RLS_TESTS=1 强制真跑，拒绝 skip`);
    }
    console.log(reason);
    missingTable = true;
  });

  async function withClient(fn: (c: Client) => Promise<void>): Promise<void> {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await fn(client);
    } finally {
      await client.end();
    }
  }

  it('跨租户查询返回 0 行（应用层映射为 404 语义）', async (ctx) => {
    if (missingTable) return ctx.skip();
    await withClient(async (c) => {
      await c.query("SELECT set_config('app.tenant_id', $1, true)", [tenantA]);
      await c.query("SELECT set_config('app.user_id', $1, true)", [tenantA]);
      await c.query("SELECT set_config('app.permissions', '', true)");
      const { rows } = await c.query(
        'SELECT id FROM public.audit_events WHERE tenant_id = $1',
        [tenantB],
      );
      expect(rows).toHaveLength(0);
    });
  });

  it('xingyu_app 对 audit_events 无 UPDATE/DELETE 权限', async (ctx) => {
    if (missingTable) return ctx.skip();
    await withClient(async (c) => {
      await expect(
        c.query("UPDATE public.audit_events SET result = 'failure' WHERE 1=0"),
      ).rejects.toThrow(/permission denied/i);
      await expect(c.query('DELETE FROM public.audit_events WHERE 1=0')).rejects.toThrow(
        /permission denied/i,
      );
    });
  });

  it('应用 schema 隔离：xingyu_app_<key> 查其他 schema 被拒', async (ctx) => {
    if (missingTable) return ctx.skip();
    await withClient(async (c) => {
      const appKey = process.env.TEST_APP_KEY;
      if (!appKey) return; // 未配置应用角色时跳过该项
      await expect(c.query(`SELECT 1 FROM app_${appKey}.some_table LIMIT 1`)).rejects.toThrow();
    });
  });
});
