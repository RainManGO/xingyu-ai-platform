import { TextDecoder } from 'node:util';
import { z } from 'zod';
import { normalizeAlias } from './alias';
import {
  MIGRATION_PATH_RE,
  capabilityManifestSchema,
  xingyuAppManifestSchema,
  type ModuleSpec,
} from './schema';

export interface ArtifactFile {
  path: string;
  content: string | Uint8Array;
}

export interface ArtifactIssue {
  code: 'artifact_out_of_scope';
  path?: string;
  message: string;
}

export class ArtifactValidationError extends Error {
  readonly code = 'artifact_out_of_scope' as const;
  readonly status = 422 as const;
  readonly issues: ArtifactIssue[];
  constructor(issues: ArtifactIssue[]) {
    super(`artifact_out_of_scope: ${issues.map((i) => `${i.path ? `${i.path}: ` : ''}${i.message}`).join('; ')}`);
    this.name = 'ArtifactValidationError';
    this.issues = issues;
  }
}

export const MAX_FILES = 200;
export const MAX_FILE_BYTES = 512 * 1024;
export const MAX_TOTAL_BYTES = 5 * 1024 * 1024;

/** 与 templates/app-base/package.json 锁定集合保持同步；CLI 会以模板 package.json 覆盖。 */
export const DEFAULT_ALLOWED_DEPENDENCIES: Record<string, string> = {
  '@nestjs/common': '^10.4.15',
  '@nestjs/core': '^10.4.15',
  '@nestjs/platform-fastify': '^10.4.15',
  '@prisma/client': '^6.2.1',
  fastify: '^4.29.1',
  'reflect-metadata': '^0.2.2',
  rxjs: '^7.8.1',
  '@xingyu/app-sdk': '0.1.0',
  '@types/node': '^22.10.2',
  '@types/react': '^18.3.12',
  '@types/react-dom': '^18.3.1',
  prisma: '^6.2.1',
  react: '^18.3.1',
  'react-dom': '^18.3.1',
  typescript: '^5.7.2',
  vite: '^5.4.11',
};

export const DEFAULT_ALLOWED_SCRIPTS: Record<string, string> = {
  build: 'tsc -p tsconfig.json && vite build',
  start: 'node dist/server.js',
  typecheck: 'tsc -p tsconfig.json --noEmit',
};

const ALLOWED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.css',
  '.html',
  '.json',
  '.prisma',
  '.sql',
  '.md',
  '.yaml',
  '.yml',
]);

const ALLOWED_ROOT_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'tsconfig.json',
  'vite.config.ts',
  'xingyu.app.json',
  'capability-manifest.json',
  'README.md',
]);

const ALLOWED_TOP_DIRS = new Set(['src', 'web', 'prisma', 'migrations', 'tests']);

const CODE_SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.html']);

const LIFECYCLE_SCRIPTS = new Set([
  'preinstall',
  'install',
  'postinstall',
  'prepare',
  'prepack',
  'postpack',
  'prepublish',
  'prepublishOnly',
  'preversion',
  'version',
  'postversion',
  'prebuild',
  'postbuild',
  'prestart',
  'poststart',
  'pretest',
  'posttest',
]);

const FORBIDDEN_CODE_PATTERNS: Array<[RegExp, string]> = [
  [/\bchild_process\b/, '禁止使用 child_process'],
  [/\beval\s*\(/, '禁止使用 eval'],
  [/\b(?:new\s+)?Function\s*\(/, '禁止使用 Function 构造器'],
];

const DECODER = new TextDecoder('utf-8', { fatal: true });

export interface ValidateArtifactOptions {
  spec?: ModuleSpec;
  /** 允许的依赖集合（name→精确 specifier）或仅名称集合。 */
  allowedDependencies?: Record<string, string> | Iterable<string>;
  allowedScripts?: Record<string, string>;
  /** 若给出，xingyu.app.json.templateVersion 必须等于该值。 */
  templateVersion?: string;
  /**
   * 平台已注册权限码集合（C1 R-01：manifest.permissions ⊆ 已注册集合）。
   * 传入时逐码校验；空数组 fail closed（任何 manifest 权限码都判 artifact_out_of_scope）。
   */
  allowedPermissions?: readonly string[];
}

export interface ArtifactValidationResult {
  ok: boolean;
  issues: ArtifactIssue[];
}

function extOf(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '' : base.slice(dot).toLowerCase();
}

function validatePath(path: string, issues: ArtifactIssue[]): boolean {
  const before = issues.length;
  if (!path || path.startsWith('/') || path.includes('\\') || path.includes('\0')) {
    issues.push({ code: 'artifact_out_of_scope', path, message: '非法路径（绝对路径/反斜杠/NUL）' });
    return false;
  }
  if (path.length > 200) issues.push({ code: 'artifact_out_of_scope', path, message: '路径过长' });
  const segments = path.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    issues.push({ code: 'artifact_out_of_scope', path, message: '路径不得包含 . / .. / 空段' });
  }
  const ext = extOf(path);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    issues.push({ code: 'artifact_out_of_scope', path, message: `扩展名不在白名单: ${ext || '(none)'}` });
  }
  if (segments.length === 1) {
    if (!ALLOWED_ROOT_FILES.has(path)) {
      issues.push({ code: 'artifact_out_of_scope', path, message: '根文件不在白名单' });
    }
  } else if (!ALLOWED_TOP_DIRS.has(segments[0])) {
    issues.push({ code: 'artifact_out_of_scope', path, message: `顶层目录不在白名单: ${segments[0]}` });
  }
  if (ext === '.sql' && !MIGRATION_PATH_RE.test(path)) {
    issues.push({ code: 'artifact_out_of_scope', path, message: 'SQL 仅允许 migrations/NNNN_slug.sql' });
  }
  return issues.length === before;
}

function decodeUtf8(content: string | Uint8Array): string | null {
  if (typeof content === 'string') return content;
  try {
    return DECODER.decode(content);
  } catch {
    return null;
  }
}

function validatePackageJson(
  text: string,
  path: string,
  options: ValidateArtifactOptions,
  issues: ArtifactIssue[],
): void {
  let pkg: unknown;
  try {
    pkg = JSON.parse(text);
  } catch (err) {
    issues.push({ code: 'artifact_out_of_scope', path, message: `package.json 解析失败: ${String(err)}` });
    return;
  }
  if (typeof pkg !== 'object' || pkg === null || Array.isArray(pkg)) {
    issues.push({ code: 'artifact_out_of_scope', path, message: 'package.json 必须是对象' });
    return;
  }
  const record = pkg as Record<string, unknown>;
  const allowedScripts = options.allowedScripts ?? DEFAULT_ALLOWED_SCRIPTS;
  if (record.scripts !== undefined) {
    if (typeof record.scripts !== 'object' || record.scripts === null || Array.isArray(record.scripts)) {
      issues.push({ code: 'artifact_out_of_scope', path, message: 'scripts 必须是对象' });
    } else {
      for (const [name, value] of Object.entries(record.scripts as Record<string, unknown>)) {
        if (LIFECYCLE_SCRIPTS.has(name)) {
          issues.push({ code: 'artifact_out_of_scope', path, message: `禁止 npm 生命周期脚本: ${name}` });
        } else if (!(name in allowedScripts)) {
          issues.push({ code: 'artifact_out_of_scope', path, message: `scripts 键不在白名单: ${name}` });
        } else if (value !== allowedScripts[name]) {
          issues.push({ code: 'artifact_out_of_scope', path, message: `scripts.${name} 值必须与模板锁定值一致` });
        }
      }
    }
  }
  for (const forbiddenKey of ['overrides', 'resolutions', 'bundleDependencies', 'bundledDependencies']) {
    if (record[forbiddenKey] !== undefined) {
      issues.push({ code: 'artifact_out_of_scope', path, message: `禁止字段: ${forbiddenKey}` });
    }
  }
  const allowedDeps = options.allowedDependencies ?? DEFAULT_ALLOWED_DEPENDENCIES;
  const isRecordAllowed =
    allowedDeps !== null && typeof allowedDeps === 'object' && !(Symbol.iterator in allowedDeps);
  const allowedRecord = isRecordAllowed ? (allowedDeps as Record<string, string>) : null;
  const allowedNames = new Set(
    allowedRecord ? Object.keys(allowedRecord) : Array.from(allowedDeps as Iterable<string>),
  );
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    const deps = record[section];
    if (deps === undefined) continue;
    if (typeof deps !== 'object' || deps === null || Array.isArray(deps)) {
      issues.push({ code: 'artifact_out_of_scope', path, message: `${section} 必须是对象` });
      continue;
    }
    for (const [name, spec] of Object.entries(deps as Record<string, unknown>)) {
      if (!allowedNames.has(name)) {
        issues.push({ code: 'artifact_out_of_scope', path, message: `依赖不在模板锁定集: ${name}` });
        continue;
      }
      if (allowedRecord && allowedRecord[name] !== undefined && spec !== allowedRecord[name]) {
        issues.push({
          code: 'artifact_out_of_scope',
          path,
          message: `依赖 ${name} 版本必须为 ${allowedRecord[name]}，实际 ${String(spec)}`,
        });
      }
      if (typeof spec === 'string' && /^(file:|link:|git\+|https?:)/.test(spec)) {
        issues.push({ code: 'artifact_out_of_scope', path, message: `依赖来源不允许: ${name}=${spec}` });
      }
    }
  }
}

function validateManifests(
  filesByPath: Map<string, string>,
  options: ValidateArtifactOptions,
  issues: ArtifactIssue[],
): void {
  const spec = options.spec;
  const manifestText = filesByPath.get('xingyu.app.json');
  let manifest: z.infer<typeof xingyuAppManifestSchema> | undefined;
  if (manifestText === undefined) {
    issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json', message: '缺少 xingyu.app.json' });
  } else {
    let raw: unknown;
    try {
      raw = JSON.parse(manifestText);
    } catch (err) {
      issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json', message: `JSON 解析失败: ${String(err)}` });
    }
    if (raw !== undefined) {
      const parsed = xingyuAppManifestSchema.safeParse(raw);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({
            code: 'artifact_out_of_scope',
            path: `xingyu.app.json${issue.path.length ? `.${issue.path.join('.')}` : ''}`,
            message: issue.message,
          });
        }
      } else {
        manifest = parsed.data;
      }
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const forbidden of [
        'scripts',
        'startCommand',
        'postDeploy',
        'preDeploy',
        'installCommand',
        'entryOverride',
      ]) {
        if (forbidden in (raw as Record<string, unknown>)) {
          issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json', message: `禁止字段: ${forbidden}` });
        }
      }
    }
  }

  const specPerms = spec ? new Set(spec.permissions.map((p) => p.code)) : undefined;
  const registeredPerms = options.allowedPermissions ? new Set(options.allowedPermissions) : undefined;
  if (manifest) {
    if (spec && manifest.key !== spec.module.appKey) {
      issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json.key', message: 'key 必须等于 spec.module.appKey' });
    }
    if (options.templateVersion && manifest.templateVersion !== options.templateVersion) {
      issues.push({
        code: 'artifact_out_of_scope',
        path: 'xingyu.app.json.templateVersion',
        message: `templateVersion 必须为 ${options.templateVersion}`,
      });
    }
    const seenPerms = new Set<string>();
    for (const perm of manifest.permissions) {
      if (seenPerms.has(perm)) {
        issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json.permissions', message: `权限码重复: ${perm}` });
      }
      seenPerms.add(perm);
      if (specPerms && !specPerms.has(perm)) {
        issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json.permissions', message: `权限码不在规约中: ${perm}` });
      }
      // R-01：manifest.permissions ⊆ 平台已注册权限码（空注册表 fail closed）。
      if (registeredPerms && !registeredPerms.has(perm)) {
        issues.push({
          code: 'artifact_out_of_scope',
          path: 'xingyu.app.json.permissions',
          message: `权限码未在平台注册表: ${perm}`,
        });
      }
    }
    const seenMigrations = new Set<string>();
    for (const migration of manifest.migrations) {
      if (seenMigrations.has(migration)) {
        issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json.migrations', message: `迁移重复: ${migration}` });
      }
      seenMigrations.add(migration);
      if (!filesByPath.has(migration)) {
        issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json.migrations', message: `迁移文件不存在: ${migration}` });
      }
    }
    if (!filesByPath.has(manifest.capabilities)) {
      issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json.capabilities', message: '能力清单文件不存在' });
    }
    for (const entryPath of [manifest.entry.api, manifest.entry.web]) {
      if (entryPath.startsWith('/') || entryPath.includes('\\') || entryPath.split('/').includes('..')) {
        issues.push({ code: 'artifact_out_of_scope', path: 'xingyu.app.json.entry', message: `非法入口路径: ${entryPath}` });
      }
    }
  }

  const capText = filesByPath.get('capability-manifest.json');
  if (capText === undefined) {
    issues.push({ code: 'artifact_out_of_scope', path: 'capability-manifest.json', message: '缺少 capability-manifest.json' });
    return;
  }
  let capRaw: unknown;
  try {
    capRaw = JSON.parse(capText);
  } catch (err) {
    issues.push({ code: 'artifact_out_of_scope', path: 'capability-manifest.json', message: `JSON 解析失败: ${String(err)}` });
    return;
  }
  const capParsed = capabilityManifestSchema.safeParse(capRaw);
  if (!capParsed.success) {
    for (const issue of capParsed.error.issues) {
      issues.push({
        code: 'artifact_out_of_scope',
        path: `capability-manifest.json${issue.path.length ? `.${issue.path.join('.')}` : ''}`,
        message: issue.message,
      });
    }
    return;
  }
  const capManifest = capParsed.data;
  const appKey = manifest?.key ?? spec?.module.appKey;
  const manifestPerms = manifest ? new Set(manifest.permissions) : undefined;
  const keys = new Set<string>();
  const aliases = new Set<string>();
  for (const cap of capManifest.capabilities) {
    if (keys.has(cap.key)) {
      issues.push({ code: 'artifact_out_of_scope', path: `capability-manifest.json.${cap.key}`, message: '能力 key 重复' });
    }
    keys.add(cap.key);
    if (manifestPerms && !manifestPerms.has(cap.permissionCode)) {
      issues.push({
        code: 'artifact_out_of_scope',
        path: `capability-manifest.json.${cap.key}.permissionCode`,
        message: 'permissionCode 不在 manifest permissions 中',
      });
    }
    if (spec && specPerms && !specPerms.has(cap.permissionCode)) {
      issues.push({
        code: 'artifact_out_of_scope',
        path: `capability-manifest.json.${cap.key}.permissionCode`,
        message: 'permissionCode 不在规约 permissions 中',
      });
    }
    if (appKey) {
      if ('route' in cap.binding) {
        if (!cap.binding.route.startsWith(`/app/${appKey}/`)) {
          issues.push({
            code: 'artifact_out_of_scope',
            path: `capability-manifest.json.${cap.key}.binding.route`,
            message: `route 必须以 /app/${appKey}/ 开头`,
          });
        }
      } else if (cap.binding.toolPath !== `/app/${appKey}/internal/tools/${cap.key}`) {
        issues.push({
          code: 'artifact_out_of_scope',
          path: `capability-manifest.json.${cap.key}.binding.toolPath`,
          message: 'toolPath 必须与 /app/<key>/internal/tools/<capabilityKey> 一致',
        });
      }
    }
    for (const alias of cap.aliases) {
      const norm = normalizeAlias(alias);
      if (aliases.has(norm)) {
        issues.push({ code: 'artifact_out_of_scope', path: `capability-manifest.json.${cap.key}.aliases`, message: `别名重复: ${alias}` });
      }
      aliases.add(norm);
    }
  }
}

function validateMigrationSql(sql: string, appKey: string | undefined): string[] {
  const problems: string[] = [];
  const cleaned = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
  const statements = cleaned.split(';').map((s) => s.trim()).filter((s) => s.length > 0);
  if (statements.length === 0) return ['迁移文件为空'];
  const role = appKey ? `xingyu_app_${appKey.replace(/-/g, '_')}` : null;

  for (const stmt of statements) {
    const upper = stmt.replace(/\s+/g, ' ').toUpperCase();
    const reject = (msg: string): void => {
      if (!problems.includes(msg)) problems.push(msg);
    };
    if (/\bREFERENCES\b|\bFOREIGN\s+KEY\b/.test(upper)) reject('禁止外键约束');
    if (/\bCONCURRENTLY\b/.test(upper)) reject('禁止 CONCURRENTLY');
    if (/\bDROP\b/.test(upper)) reject('禁止 DROP');
    if (/\bSET\s+NOT\s+NULL\b/.test(upper)) reject('禁止 SET NOT NULL');
    if (/\bALTER\s+COLUMN\b/.test(upper) && /\bTYPE\b/.test(upper)) reject('禁止 ALTER COLUMN TYPE');
    if (/\bRENAME\b/.test(upper)) reject('禁止 RENAME');
    if (/\b(CREATE|ALTER|DROP)\s+(OR\s+REPLACE\s+)?(FUNCTION|TRIGGER|EXTENSION|VIEW|MATERIALIZED\s+VIEW|SEQUENCE)\b/.test(upper)) {
      reject('禁止的对象类型（FUNCTION/TRIGGER/EXTENSION/VIEW/SEQUENCE）');
    }
    if (/\bDO\s+\$/.test(upper)) reject('禁止 DO 动态 SQL');
    if (/\bSET\s+(ROLE|SESSION\s+AUTHORIZATION|SEARCH_PATH)\b/.test(upper)) reject('禁止 SET ROLE / search_path');
    if (/\bVACUUM\b/.test(upper)) reject('禁止 VACUUM');
    if (/\bCREATE\s+DATABASE\b/.test(upper)) reject('禁止 CREATE DATABASE');
    if (/\b(ALTER|CREATE|DROP)\s+ROLE\b/.test(upper)) reject('禁止角色管理');
    if (/\bTRUNCATE\b|\bMERGE\b/.test(upper)) reject('禁止 DML/TRUNCATE');
    if (/\bTO\s+PUBLIC\b/.test(upper)) reject('禁止 GRANT TO PUBLIC');
    if (/\bWITH\s+GRANT\s+OPTION\b/.test(upper)) reject('禁止 WITH GRANT OPTION');
    if (/\b(BEGIN|COMMIT|ROLLBACK)\b/.test(upper)) reject('禁止事务控制语句（由 runner 包裹）');

    const publicRefs = [...stmt.matchAll(/\bPUBLIC\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)/gi)].map((m) =>
      m[1].toLowerCase(),
    );
    if (publicRefs.some((t) => t !== 'user_directory')) reject('禁止操作 public schema 对象');

    if (/^(INSERT|UPDATE|DELETE)\b/.test(upper)) {
      reject('禁止 DML');
    } else if (/^CREATE\s+(UNIQUE\s+)?INDEX\b/.test(upper)) {
      if (!/\bON\b/.test(upper)) reject('CREATE INDEX 缺少 ON');
    } else if (/^CREATE\s+TABLE\b/.test(upper)) {
      // 建表允许 DEFAULT now()/gen_random_uuid()；函数默认值禁令仅针对 ALTER TABLE ADD COLUMN（C4 §2）
    } else if (/^CREATE\s+POLICY\b/.test(upper)) {
      if (!/\bUSING\b/.test(upper) || !/\bWITH\s+CHECK\b/.test(upper)) {
        reject('策略必须同时写 USING 与 WITH CHECK');
      }
    } else if (/^ALTER\s+TABLE\b/.test(upper)) {
      const allowed = /^ALTER\s+TABLE\s+\S+\s+(ADD\s+COLUMN\b|ENABLE\s+ROW\s+LEVEL\s+SECURITY\b|FORCE\s+ROW\s+LEVEL\s+SECURITY\b)/.test(upper);
      if (!allowed) reject('ALTER TABLE 仅允许 ADD COLUMN / ENABLE|FORCE ROW LEVEL SECURITY');
      if (/^ALTER\s+TABLE\s+\S+\s+ADD\s+COLUMN\b/.test(upper)) {
        if (/\bNOT\s+NULL\b/.test(upper) && !/\bDEFAULT\b/.test(upper)) reject('ADD COLUMN 禁止无默认值的 NOT NULL');
        if (/\bDEFAULT\b[^,]*\(/.test(upper)) reject('ADD COLUMN 禁止函数表达式默认值');
      }
    } else if (/^GRANT\b/.test(upper)) {
      const match = stmt.match(/\bTO\s+"?([A-Za-z0-9_]+)"?/i);
      const target = match?.[1];
      if (!role || target !== role) reject('GRANT 仅允许授予本应用角色');
      if (!/^GRANT\s+(SELECT|INSERT|UPDATE|DELETE|USAGE)(\s*,\s*(SELECT|INSERT|UPDATE|DELETE|USAGE))*\s+ON\b/.test(upper)) {
        reject('GRANT 仅允许本 schema 对象 DML/USAGE');
      }
    } else if (/^COMMENT\s+ON\b/.test(upper)) {
      // allowed
    } else {
      reject(`语句不在 DDL 白名单: ${upper.split(' ').slice(0, 3).join(' ')}`);
    }
  }
  return problems;
}

export function validateArtifact(
  files: ArtifactFile[],
  options: ValidateArtifactOptions = {},
): ArtifactValidationResult {
  const issues: ArtifactIssue[] = [];
  if (files.length > MAX_FILES) {
    issues.push({ code: 'artifact_out_of_scope', message: `文件数 ${files.length} 超过上限 ${MAX_FILES}` });
  }
  const seenPaths = new Set<string>();
  const filesByPath = new Map<string, string>();
  let totalBytes = 0;
  let appKey = options.spec?.module.appKey;

  for (const file of files) {
    const { path } = file;
    if (seenPaths.has(path)) {
      issues.push({ code: 'artifact_out_of_scope', path, message: '路径重复' });
      continue;
    }
    seenPaths.add(path);
    const pathOk = validatePath(path, issues);
    const bytes = typeof file.content === 'string' ? Buffer.byteLength(file.content, 'utf8') : file.content.byteLength;
    totalBytes += bytes;
    if (bytes > MAX_FILE_BYTES) {
      issues.push({ code: 'artifact_out_of_scope', path, message: `单文件超过 ${MAX_FILE_BYTES} 字节` });
    }
    if (bytes === 0) {
      issues.push({ code: 'artifact_out_of_scope', path, message: '空文件不允许' });
      continue;
    }
    if (bytes > 0 && typeof file.content !== 'string' && file.content.includes(0)) {
      issues.push({ code: 'artifact_out_of_scope', path, message: '禁止二进制文件（含 NUL 字节）' });
      continue;
    }
    const text = decodeUtf8(file.content);
    if (text === null) {
      issues.push({ code: 'artifact_out_of_scope', path, message: '文件不是合法 UTF-8' });
      continue;
    }
    if (text.includes('\0')) {
      issues.push({ code: 'artifact_out_of_scope', path, message: '禁止二进制文件（含 NUL 字节）' });
      continue;
    }
    if (!pathOk) continue;
    filesByPath.set(path, text);
  }

  if (totalBytes > MAX_TOTAL_BYTES) {
    issues.push({ code: 'artifact_out_of_scope', message: `总大小 ${totalBytes} 超过上限 ${MAX_TOTAL_BYTES}` });
  }

  if (filesByPath.get('package.json') !== undefined) {
    validatePackageJson(filesByPath.get('package.json')!, 'package.json', options, issues);
  } else {
    issues.push({ code: 'artifact_out_of_scope', path: 'package.json', message: '缺少 package.json' });
  }

  validateManifests(filesByPath, options, issues);

  // 从 manifest 再推导 appKey（未传 spec 时用于 GRANT 目标）
  const manifestText = filesByPath.get('xingyu.app.json');
  if (!appKey && manifestText) {
    try {
      const parsed = JSON.parse(manifestText) as { key?: unknown };
      if (typeof parsed.key === 'string') appKey = parsed.key;
    } catch {
      // manifest 解析错误已记录
    }
  }

  for (const [path, text] of filesByPath) {
    const ext = extOf(path);
    if (ext === '.sql') {
      for (const problem of validateMigrationSql(text, appKey)) {
        issues.push({ code: 'artifact_out_of_scope', path, message: problem });
      }
    }
    if (CODE_SCAN_EXTENSIONS.has(ext)) {
      for (const [pattern, message] of FORBIDDEN_CODE_PATTERNS) {
        if (pattern.test(text)) {
          issues.push({ code: 'artifact_out_of_scope', path, message });
        }
      }
    }
  }

  return { ok: issues.length === 0, issues };
}

export function assertArtifactValid(
  files: ArtifactFile[],
  options: ValidateArtifactOptions = {},
): void {
  const result = validateArtifact(files, options);
  if (!result.ok) throw new ArtifactValidationError(result.issues);
}
