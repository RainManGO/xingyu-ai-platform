import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

export const TEMPLATE_VERSION_RE = /^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$/;
const EXCLUDED_SEGMENTS = new Set(['node_modules', 'dist', '.git']);

/** C3 §4.1：递归按键名 UTF-8 字典序排序，无多余空白，数组保序。 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function contentHash(value: unknown): string {
  return sha256Hex(Buffer.from(canonicalJson(value), 'utf8'));
}

export interface HashFile {
  path: string;
  content: string | Uint8Array;
}

/** C3 §4.2：file_hash=sha256(bytes)；按 path 字典序拼 "<path>\0<file_hash>" 再 sha256。 */
export function codeHash(entries: HashFile[]): string {
  const lines = entries
    .map(({ path, content }) => `${path}\0${sha256Hex(typeof content === 'string' ? Buffer.from(content, 'utf8') : content)}`)
    .sort();
  return sha256Hex(Buffer.from(lines.join('\n'), 'utf8'));
}

function collectFiles(root: string, relDir: string, skipDsStore: boolean): HashFile[] {
  const absDir = join(root, relDir);
  if (!existsSync(absDir) || !statSync(absDir).isDirectory()) return [];
  const out: HashFile[] = [];
  const walk = (rel: string): void => {
    const dir = join(root, rel);
    for (const name of readdirSync(dir)) {
      if (EXCLUDED_SEGMENTS.has(name)) continue;
      if (skipDsStore && name === '.DS_Store') continue;
      const childRel = `${rel}/${name}`;
      const full = join(root, childRel);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        walk(childRel);
      } else if (stat.isFile()) {
        out.push({ path: childRel, content: readFileSync(full) });
      }
    }
  };
  if (relDir) walk(posix.normalize(relDir.replaceAll(sep, '/')));
  return out;
}

export interface TemplateVersionResult {
  templateVersion: string;
  semver: string;
  codeHash: string;
  files: string[];
}

/**
 * C5 / C3 §4.2：对 templates/app-base/** + packages/app-sdk/** 计算 templateVersion。
 * 路径相对 root，排序/拼接规则与 scripts/template-version.mjs 一致。
 */
export function computeTemplateVersion(
  root: string,
  options: { semver?: string; templateDir?: string; sdkDir?: string } = {},
): TemplateVersionResult {
  const templateDir = options.templateDir ?? 'templates/app-base';
  const sdkDir = options.sdkDir ?? 'packages/app-sdk';
  let semver = options.semver;
  if (!semver) {
    const pkgPath = join(root, templateDir, 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
    if (!pkg.version || !/^\d+\.\d+\.\d+$/.test(pkg.version)) {
      throw new Error(`invalid semver in ${pkgPath}: ${String(pkg.version)}`);
    }
    semver = pkg.version;
  }
  const entries = [
    ...collectFiles(root, templateDir, true),
    ...collectFiles(root, sdkDir, true),
  ].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const relativeFiles = entries.map((entry) => ({
    path: relative(root, join(root, entry.path)).split(sep).join('/'),
    content: entry.content,
  }));
  const hash = codeHash(relativeFiles);
  return {
    templateVersion: `${semver}+sha256.${hash.slice(0, 12)}`,
    semver,
    codeHash: hash,
    files: entries.map((entry) => entry.path),
  };
}
