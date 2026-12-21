import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from 'pg';

const MIGRATION_FILE_RE = /^\d{4}_[a-z0-9_]+\.sql$/;
const APP_KEY_RE = /^[a-z][a-z0-9-]*$/;

/** C4 §1：已应用文件 checksum 不一致 → deploy-runner 映射 migrate_failed / checksum_mismatch。 */
export class MigrationChecksumError extends Error {
  readonly code = 'checksum_mismatch' as const;
  constructor(appKey: string, filename: string) {
    super(`migration checksum mismatch: ${appKey}/${filename}`);
    this.name = 'MigrationChecksumError';
  }
}

export interface RunMigrationsOptions {
  dir: string;
  migrateDatabaseUrl: string;
  appKey: string;
  /** C4 app_schema_migrations.deployment_id（Prisma 为 NOT NULL）；C2 冻结签名未含，W2 deploy-runner 调用时传入。 */
  deploymentId?: string;
}

/**
 * 应用迁移入口（C4 §1）：
 * - 按字典序执行 dir 下 NNNN_*.sql；单文件一个事务；
 * - 事务内 SET LOCAL search_path TO app_<key>, public → 执行 SQL → 写 public.app_schema_migrations(checksum)；
 * - 已应用且 checksum 一致则跳过；不一致抛 MigrationChecksumError（整文件回滚）。
 * 前提：schema app_<key> 与 public.app_schema_migrations 已由 deploy-runner/平台迁移创建。
 */
export async function runMigrations(opts: RunMigrationsOptions): Promise<{ applied: string[] }> {
  if (!APP_KEY_RE.test(opts.appKey)) {
    throw new Error(`invalid appKey: ${opts.appKey}`);
  }
  const schema = `app_${opts.appKey.replace(/-/g, '_')}`;
  const files = (await readdir(opts.dir)).filter((name) => MIGRATION_FILE_RE.test(name)).sort();
  const applied: string[] = [];
  if (files.length === 0) return { applied };

  const client = new Client({ connectionString: opts.migrateDatabaseUrl });
  await client.connect();
  try {
    for (const filename of files) {
      const bytes = await readFile(join(opts.dir, filename));
      const checksum = createHash('sha256').update(bytes).digest('hex');
      await client.query('BEGIN');
      try {
        const existing = await client.query<{ checksum: string }>(
          'SELECT checksum FROM public.app_schema_migrations WHERE app_key = $1 AND filename = $2',
          [opts.appKey, filename],
        );
        if (existing.rows.length > 0) {
          if (existing.rows[0].checksum !== checksum) {
            throw new MigrationChecksumError(opts.appKey, filename);
          }
          await client.query('COMMIT');
          continue;
        }
        // schema 名来自已校验 appKey 的确定性派生；只允许这两个 schema（C4 §0）。
        await client.query(`SET LOCAL search_path TO ${schema}, public`);
        await client.query(bytes.toString('utf8'));
        await client.query(
          `INSERT INTO public.app_schema_migrations (app_key, filename, checksum, deployment_id)
           VALUES ($1, $2, $3, $4::uuid)`,
          [opts.appKey, filename, checksum, opts.deploymentId ?? null],
        );
        await client.query('COMMIT');
        applied.push(filename);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }
  } finally {
    await client.end();
  }
  return { applied };
}

function parseCliArgs(argv: string[]): { dir?: string; appKey?: string; deploymentId?: string } {
  const out: { dir?: string; appKey?: string; deploymentId?: string } = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const [flag, inline] = arg.includes('=') ? arg.split('=', 2) : [arg, undefined];
    const next = (): string | undefined => (inline !== undefined ? inline : argv[++i]);
    if (flag === '--dir') out.dir = next();
    else if (flag === '--app-key' || flag === '--appKey') out.appKey = next();
    else if (flag === '--deployment-id' || flag === '--deploymentId') out.deploymentId = next();
  }
  return out;
}

/** CLI（runtime 镜像 `migrate` 子命令）：migrate --dir <dir> --app-key <key> [--deployment-id <uuid>] */
async function runCli(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
  if (!args.dir || !args.appKey || !url) {
    throw new Error(
      'usage: migrate --dir <migrations-dir> --app-key <key> [--deployment-id <uuid>] ' +
        '(env MIGRATE_DATABASE_URL or DATABASE_URL)',
    );
  }
  const result = await runMigrations({
    dir: args.dir,
    migrateDatabaseUrl: url,
    appKey: args.appKey,
    deploymentId: args.deploymentId,
  });
  console.log(JSON.stringify(result));
}

if (typeof require !== 'undefined' && require.main === module) {
  runCli().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
