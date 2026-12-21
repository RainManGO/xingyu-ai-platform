import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';

/** 请求级用户上下文：对应 C4 §3 的事务本地 GUC。 */
export interface UserContext {
  tenantId: string;
  userId: string;
  permissions: string[];
}

function normalizePermissions(permissions: readonly string[]): string {
  return [...new Set(permissions.filter((p) => p.length > 0))].sort().join(',');
}

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private pool?: Pool;

  private getPool(): Pool {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not configured');
    this.pool ??= new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10) });
    return this.pool;
  }

  private async runTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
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

  /** 业务请求入口：tenant/user/permissions GUC 事务本地设置；禁止 app.is_system 残留。 */
  async withUserContext<T>(ctx: UserContext, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    return this.runTx(async (client) => {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [ctx.tenantId]);
      await client.query("SELECT set_config('app.user_id', $1, true)", [ctx.userId]);
      await client.query("SELECT set_config('app.permissions', $1, true)", [normalizePermissions(ctx.permissions)]);
      const { rows } = await client.query<{ is_system: string | null }>(
        "SELECT current_setting('app.is_system', true) AS is_system",
      );
      const residual = rows[0]?.is_system;
      if (residual !== null && residual !== undefined && residual !== '') {
        throw new Error('app.is_system must not be set inside withUserContext');
      }
      return fn(client);
    });
  }

  /** 仅认证查找 / 内部系统任务使用（C2 §4 withSystemContext）。 */
  async withSystemContext<T>(fn: (client: PoolClient) => Promise<T>, tenantId = ''): Promise<T> {
    return this.runTx(async (client) => {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
      await client.query("SELECT set_config('app.user_id', '', true)");
      await client.query("SELECT set_config('app.permissions', '', true)");
      await client.query("SELECT set_config('app.is_system', 'true', true)");
      return fn(client);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }
}
