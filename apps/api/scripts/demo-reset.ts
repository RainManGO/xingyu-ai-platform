/**
 * W1-22 `demo:reset` 骨架（docs/demo-data.md §4）：
 * 前置防误删 → 清空平台表（按依赖顺序，仅清存在的表）→ 重建种子。
 * 不打印口令；应用 schema（app_trip_request）由后续应用迁移任务管理，此处不动。
 */
import { createSeedPool, seedDatabase, type SeedEnv, type SeedSummary } from '../prisma/seed';
import type { Pool } from 'pg';

/** 与 C8 平台表对齐的清空顺序（外键依赖在前）。 */
export const RESET_TABLES: readonly string[] = [
  'model_configs',
  'action_confirmations',
  'audit_events',
  'notifications',
  'notification_preferences',
  'todo_tasks',
  'idempotency_keys',
  'file_objects',
  'app_deployments',
  'applications',
  'app_schema_migrations',
  'capability_aliases',
  'capability_versions',
  'capabilities',
  'dev_confirmations',
  'test_reports',
  'test_runs',
  'code_reviews',
  'code_version_files',
  'code_versions',
  'design_plans',
  'module_specs',
  'dev_messages',
  'dev_sessions',
  'user_roles',
  'role_permissions',
  'roles',
  'permissions',
  'users',
  'departments',
  'tenants',
];

export function isResetAllowed(env: SeedEnv = process.env): { allowed: boolean; reason?: string } {
  if (env.DEMO_SEED === 'false') {
    return { allowed: false, reason: 'DEMO_SEED=false：已禁用演示种子，拒绝重置' };
  }
  if (env.NODE_ENV === 'production' && env.DEMO_SEED !== 'true') {
    return { allowed: false, reason: 'NODE_ENV=production 且未显式设置 DEMO_SEED=true：拒绝重置演示数据' };
  }
  return { allowed: true };
}

export interface ResetSummary {
  ok: true;
  clearedTables: string[];
  seed: SeedSummary;
}

export async function resetDemoData(pool: Pool, env: SeedEnv = process.env): Promise<ResetSummary> {
  const guard = isResetAllowed(env);
  if (!guard.allowed) throw new Error(guard.reason);

  const client = await pool.connect();
  let clearedTables: string[] = [];
  try {
    const { rows } = await client.query<{ name: string }>(
      `SELECT t AS name FROM unnest($1::text[]) AS t WHERE to_regclass('public.' || quote_ident(t)) IS NOT NULL`,
      [RESET_TABLES],
    );
    const existing = new Set(rows.map((r) => r.name));
    clearedTables = RESET_TABLES.filter((t) => existing.has(t));
    if (clearedTables.length > 0) {
      const identifiers = clearedTables.map((t) => `"${t}"`).join(', ');
      await client.query('BEGIN');
      await client.query(`TRUNCATE TABLE ${identifiers} RESTART IDENTITY CASCADE`);
      await client.query('COMMIT');
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  const seed = await seedDatabase(pool, env);
  return { ok: true, clearedTables, seed };
}

async function main(): Promise<void> {
  const guard = isResetAllowed();
  if (!guard.allowed) {
    console.error(`[demo:reset] refused: ${guard.reason}`);
    process.exit(1);
  }
  const pool = createSeedPool();
  try {
    const summary = await resetDemoData(pool);
    console.log(JSON.stringify(summary));
  } finally {
    await pool.end();
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  void main().catch((err) => {
    console.error('[demo:reset] failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
