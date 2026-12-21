import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { TEMPLATE_VERSION_RE, computeTemplateVersion } from './template-version.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('C3 §4.2 / C5 固定 fixture → 0.1.0+sha256.a4d54d27d0f1', () => {
  const root = mkdtempSync(join(tmpdir(), 'xingyu-tv-'));
  try {
    mkdirSync(join(root, 'packages/app-sdk/src'), { recursive: true });
    mkdirSync(join(root, 'templates/app-base'), { recursive: true });
    writeFileSync(join(root, 'packages/app-sdk/src/index.ts'), 'export {};\n');
    // C3 §4.2 固定 fixture：文件内容原样（package.json 不含 version），semver 单独给定 0.1.0。
    writeFileSync(join(root, 'templates/app-base/package.json'), '{"name":"app-base"}\n');
    const result = computeTemplateVersion(root, { semver: '0.1.0' });
    assert.equal(result.templateVersion, '0.1.0+sha256.a4d54d27d0f1');
    assert.match(result.templateVersion, TEMPLATE_VERSION_RE);
    assert.deepEqual(result.files, ['packages/app-sdk/src/index.ts', 'templates/app-base/package.json']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('仓库实际 templateVersion 符合格式，且排除 node_modules/dist', () => {
  const root = mkdtempSync(join(tmpdir(), 'xingyu-tv-'));
  try {
    mkdirSync(join(root, 'templates/app-base/node_modules/x'), { recursive: true });
    mkdirSync(join(root, 'templates/app-base/dist'), { recursive: true });
    mkdirSync(join(root, 'packages/app-sdk/src'), { recursive: true });
    writeFileSync(join(root, 'templates/app-base/package.json'), '{"name":"app-base","version":"1.2.3"}\n');
    writeFileSync(join(root, 'templates/app-base/node_modules/x/index.js'), 'ignored');
    writeFileSync(join(root, 'templates/app-base/dist/out.js'), 'ignored');
    writeFileSync(join(root, 'packages/app-sdk/src/index.ts'), 'export {};\n');
    const result = computeTemplateVersion(root);
    assert.match(result.templateVersion, TEMPLATE_VERSION_RE);
    assert.equal(result.semver, '1.2.3');
    assert.equal(result.files.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  assert.match(computeTemplateVersion(REPO_ROOT).templateVersion, TEMPLATE_VERSION_RE);
});
