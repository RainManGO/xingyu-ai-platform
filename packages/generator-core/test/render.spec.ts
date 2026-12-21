import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { validateArtifact, type ArtifactFile } from '../src/artifact-validator';
import { computeTemplateVersion, TEMPLATE_VERSION_RE } from '../src/hash';
import { defaultTemplateVersion, renderApp } from '../src/render';
import { parseCliArgs, runCli } from '../src/cli';
import { validateModuleSpec } from '../src/validate-spec';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const TEMPLATE_DIR = join(REPO_ROOT, 'templates/app-base');
const SPEC_PATH = join(REPO_ROOT, 'docs/architecture/contracts/examples/module-spec-trip.json');

const spec = validateModuleSpec(JSON.parse(readFileSync(SPEC_PATH, 'utf8')));
const templatePkg = JSON.parse(readFileSync(join(TEMPLATE_DIR, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const allowedDependencies = {
  ...templatePkg.dependencies,
  ...templatePkg.devDependencies,
  '@xingyu/app-sdk': '0.1.0',
};

function fileMap(files: ArtifactFile[]): Map<string, string> {
  return new Map(files.map((f) => [f.path, String(f.content)]));
}

describe('generator-core render（出差 spec → 目录骨架）', () => {
  it('生成骨架文件、占位符全部替换、确定性排序', async () => {
    const files = await renderApp({ spec, templateDir: TEMPLATE_DIR });
    const paths = files.map((f) => f.path);
    expect(paths).toEqual([...paths].sort());
    const expected = [
      'package.json',
      'pnpm-lock.yaml',
      'tsconfig.json',
      'vite.config.ts',
      'src/server.ts',
      'src/app.module.ts',
      'src/health.controller.ts',
      'src/gateway.guard.ts',
      'src/api.controller.ts',
      'src/web.controller.ts',
      'web/index.html',
      'web/src/main.tsx',
      'web/src/App.tsx',
      'prisma/schema.prisma',
      'migrations/0001_init.sql',
      'tests/critical/api-guard.test.ts',
      'tests/business/health.test.ts',
      'xingyu.app.json',
      'capability-manifest.json',
    ];
    for (const p of expected) expect(paths, `missing ${p}`).toContain(p);
    expect(paths.some((p) => p.endsWith('.tpl'))).toBe(false);

    const map = fileMap(files);
    for (const [p, content] of map) {
      expect(content, `unresolved placeholder in ${p}`).not.toMatch(/\{\{[A-Z0-9_]+\}\}/);
    }
    expect(JSON.parse(map.get('package.json')!).name).toBe('trip-request');
    expect(map.get('web/index.html')).toContain('出差申请');
    expect(map.get('migrations/0001_init.sql')).toContain('TO xingyu_app_trip_request');

    const again = await renderApp({ spec, templateDir: TEMPLATE_DIR });
    expect(again).toEqual(files);
  });

  it('xingyu.app.json / capability-manifest.json 内容对齐 C1 与 spec', async () => {
    const files = await renderApp({ spec, templateDir: TEMPLATE_DIR });
    const map = fileMap(files);
    const manifest = JSON.parse(map.get('xingyu.app.json')!);
    const tv = defaultTemplateVersion(TEMPLATE_DIR);
    expect(tv).toBe(computeTemplateVersion(REPO_ROOT).templateVersion);
    expect(tv).toMatch(TEMPLATE_VERSION_RE);
    expect(manifest).toMatchObject({
      schemaVersion: 1,
      key: 'trip-request',
      name: '出差申请',
      version: '1.0.0',
      templateVersion: tv,
      entry: { api: 'dist/server.js', web: 'dist/web/index.html', port: 3000 },
      migrations: ['migrations/0001_init.sql'],
      healthcheck: { path: '/healthz' },
      capabilities: 'capability-manifest.json',
    });
    expect(manifest.permissions).toEqual([
      'trip.request.create',
      'trip.request.cancel',
      'trip.request.approve',
      'trip.request.reject',
      'trip.request.read_all',
    ]);

    const capManifest = JSON.parse(map.get('capability-manifest.json')!);
    expect(capManifest.schemaVersion).toBe(1);
    expect(capManifest.capabilities).toHaveLength(7);
    const approve = capManifest.capabilities.find((c: any) => c.key === 'trip.request.approve');
    expect(approve.type).toBe('tool');
    expect(approve.binding.toolPath).toBe('/app/trip-request/internal/tools/trip.request.approve');
    expect(approve.permissionCode).toBe('trip.request.approve');
    const pages = capManifest.capabilities.filter((c: any) => c.type === 'page');
    expect(pages).toHaveLength(4);
    for (const page of pages) expect(page.binding.route.startsWith('/app/trip-request/')).toBe(true);
  });

  it('渲染产物通过 artifact-validator', async () => {
    const files = await renderApp({ spec, templateDir: TEMPLATE_DIR });
    const manifest = JSON.parse(fileMap(files).get('xingyu.app.json')!);
    const result = validateArtifact(files, {
      spec,
      templateVersion: manifest.templateVersion,
      allowedDependencies,
      allowedScripts: templatePkg.scripts,
    });
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('CLI：xingyu-gen --spec <trip> --out <dir> 生成目录骨架；缺参数返回 1', async () => {
    const out = await mkdtemp(join(tmpdir(), 'xingyu-gen-out-'));
    try {
      const code = await runCli([
        '--spec',
        SPEC_PATH,
        '--out',
        out,
        '--template',
        TEMPLATE_DIR,
      ]);
      expect(code).toBe(0);
      const manifest = JSON.parse(await readFile(join(out, 'xingyu.app.json'), 'utf8'));
      expect(manifest.key).toBe('trip-request');
      expect(manifest.templateVersion).toMatch(TEMPLATE_VERSION_RE);
      const server = await readFile(join(out, 'src/server.ts'), 'utf8');
      expect(server).toContain('NestFactory.create');
      const cap = JSON.parse(await readFile(join(out, 'capability-manifest.json'), 'utf8'));
      expect(cap.capabilities.length).toBeGreaterThan(0);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
    expect(await runCli([])).toBe(1);
  });

  it('parseCliArgs 支持 --flag value 与 --flag=value', () => {
    expect(parseCliArgs(['--spec=a.json', '--out', 'dist', '--template-version', '0.1.0+sha256.aaaaaaaaaaaa'])).toEqual({
      spec: 'a.json',
      out: 'dist',
      templateVersion: '0.1.0+sha256.aaaaaaaaaaaa',
    });
  });
});
