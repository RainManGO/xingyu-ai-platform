import type { PrismaClient, Tx, UserContext } from './types';

function normalizePermissions(permissions: readonly string[]): string {
  return [...new Set(permissions.filter((p) => p.length > 0))].sort().join(',');
}

async function setGuc(tx: Tx, key: string, value: string): Promise<void> {
  // 始终事务本地（is_local = true），事务结束自动复位，不残留 session 值。
  await tx.$queryRawUnsafe('SELECT set_config($1, $2, true)', key, value);
}

/** withUserContext 的事务上下文 GUC 设置（C4 §3）。 */
async function setUserGucs(tx: Tx, ctx: UserContext): Promise<void> {
  await setGuc(tx, 'app.tenant_id', ctx.tenantId);
  await setGuc(tx, 'app.user_id', ctx.userId);
  await setGuc(tx, 'app.permissions', normalizePermissions(ctx.permissions));
}

/**
 * 业务请求入口：事务内设置 tenant/user/permissions GUC（事务本地），再执行 fn。
 * 业务事务恒不设 app.is_system；若发现残留（session 级泄漏）抛错并回滚。
 */
export async function withUserContext<T>(
  prisma: PrismaClient,
  ctx: UserContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await setUserGucs(tx, ctx);
    const rows = await tx.$queryRawUnsafe<Array<{ is_system: string | null }>>(
      "SELECT current_setting('app.is_system', true) AS is_system",
    );
    const residual = rows[0]?.is_system;
    if (residual !== null && residual !== undefined && residual !== '') {
      throw new Error('app.is_system must not be set inside withUserContext');
    }
    return fn(tx);
  });
}

/**
 * @internal 仅测试 / 内部 job 入口使用（ESLint 规则禁止业务 handler 调用）。
 * 系统上下文没有用户：app.user_id / app.permissions 置空串，app.is_system='true'。
 */
export async function withSystemContext<T>(
  prisma: PrismaClient,
  tenantId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await setGuc(tx, 'app.tenant_id', tenantId);
    await setGuc(tx, 'app.user_id', '');
    await setGuc(tx, 'app.permissions', '');
    await setGuc(tx, 'app.is_system', 'true');
    return fn(tx);
  });
}
