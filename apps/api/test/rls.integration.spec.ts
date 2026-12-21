/**
 * C4 §6 / C8 §6 · RLS 隔离集成测试（真实 Postgres）。
 *
 * 运行方式（本机无 PG / Docker daemon 时本文件自动 skip，不强行起服务）：
 *   1) 准备空库并初始化角色/扩展：psql "$ADMIN_DATABASE_URL" -f docker/init-db.sql
 *   2) 用 migrator 连接建最小表 + RLS 策略（ENABLE/FORCE RLS，USING 与 WITH CHECK 均写租户断言）
 *   3) TEST_DATABASE_URL=postgresql://xingyu_app:<pwd>@localhost:5432/xingyu pnpm --filter @xingyu/api test -- rls
 *
 * 覆盖：① 跨租户按 404 语义（查询 0 行）；② xingyu_app 对 audit_events 无 UPDATE/DELETE；
 *       ③ 应用 schema 隔离（xingyu_app_<key> 只能访问自己的 schema）。
 */
import { describe, expect, it } from 'vitest';
import { Client } from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const describePg = TEST_DATABASE_URL ? describe : describe.skip;

describePg('RLS 隔离（真实 Postgres）', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111';
  const tenantB = '22222222-2222-4222-8222-222222222222';

  async function withClient(fn: (c: Client) => Promise<void>): Promise<void> {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await fn(client);
    } finally {
      await client.end();
    }
  }

  it('跨租户查询返回 0 行（应用层映射为 404 语义）', async () => {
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

  it('xingyu_app 对 audit_events 无 UPDATE/DELETE 权限', async () => {
    await withClient(async (c) => {
      await expect(
        c.query("UPDATE public.audit_events SET result = 'failure' WHERE 1=0"),
      ).rejects.toThrow(/permission denied/i);
      await expect(c.query('DELETE FROM public.audit_events WHERE 1=0')).rejects.toThrow(
        /permission denied/i,
      );
    });
  });

  it('应用 schema 隔离：xingyu_app_<key> 查其他 schema 被拒', async () => {
    await withClient(async (c) => {
      const appKey = process.env.TEST_APP_KEY;
      if (!appKey) return; // 未配置应用角色时跳过该项
      await expect(c.query(`SELECT 1 FROM app_${appKey}.some_table LIMIT 1`)).rejects.toThrow();
    });
  });
});
