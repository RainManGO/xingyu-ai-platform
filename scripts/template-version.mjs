#!/usr/bin/env node
// C3 §4.2 / C5 §4: templateVersion = <templates/app-base semver>+sha256.<code_hash[0..12]>
// code_hash = sha256(join("\n", sorted "<path>\0<file_hash>")) over templates/app-base/** + packages/app-sdk/**
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEMPLATE_DIRS = ['templates/app-base', 'packages/app-sdk'];
export const TEMPLATE_VERSION_RE = /^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$/;
export const SEMVER_RE = /^\d+\.\d+\.\d+$/;
// 只排除构建产物与操作系统噪音；其余（含 .gitkeep）都算源码输入，保证哈希可复现。
const EXCLUDED_SEGMENTS = new Set(['node_modules', 'dist', '.git']);
const EXCLUDED_FILES = new Set(['.DS_Store']);

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function walk(root, dir) {
  const files = [];
  let entries;
  try {
    entries = readdirSync(join(root, dir), { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED_SEGMENTS.has(entry.name)) continue;
      files.push(...walk(root, `${dir}/${entry.name}`));
    } else if (entry.isFile()) {
      if (EXCLUDED_FILES.has(entry.name)) continue;
      files.push(`${dir}/${entry.name}`);
    }
  }
  return files;
}

/** 计算 code_hash（C3 §4.2）。entries: [{ path, content: Buffer | string }]，path 用 "/" 分隔。 */
export function codeHash(entries) {
  const lines = entries
    .map(({ path, content }) => `${path}\0${sha256(content)}`)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return sha256(lines.join('\n'));
}

export function computeTemplateVersion(root, { semver: semverOverride } = {}) {
  const files = TEMPLATE_DIRS.flatMap((dir) => walk(root, dir)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const manifestPath = join(root, 'templates/app-base/package.json');
  let semver = semverOverride;
  if (semver === undefined) {
    try {
      semver = JSON.parse(readFileSync(manifestPath, 'utf8')).version;
    } catch (err) {
      throw new Error(`无法读取 ${manifestPath} 的 version: ${err.message}`);
    }
  }
  if (typeof semver !== 'string' || !SEMVER_RE.test(semver)) {
    throw new Error(`templates/app-base/package.json version 必须是 x.y.z semver，实际: ${JSON.stringify(semver)}`);
  }
  const hash = codeHash(files.map((path) => ({ path, content: readFileSync(join(root, path)) })));
  return {
    templateVersion: `${semver}+sha256.${hash.slice(0, 12)}`,
    semver,
    codeHash: hash,
    files,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  let root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  let json = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--root') root = resolve(args[++i] ?? '.');
    else if (args[i] === '--json') json = true;
    else {
      console.error('用法: template-version.mjs [--root <dir>] [--json]');
      process.exit(2);
    }
  }
  const result = computeTemplateVersion(root);
  console.log(json ? JSON.stringify(result, null, 2) : result.templateVersion);
}
