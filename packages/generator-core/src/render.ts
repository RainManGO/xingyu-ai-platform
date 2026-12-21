import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { computeTemplateVersion, TEMPLATE_VERSION_RE } from './hash';
import type { CapabilityManifest, ModuleSpec } from './schema';
import type { ArtifactFile } from './artifact-validator';

export interface RenderOptions {
  spec: ModuleSpec;
  /** 模板目录（通常是 templates/app-base）。 */
  templateDir: string;
  /** 默认从 templateDir/../.. 的 templates/app-base + packages/app-sdk 计算。 */
  templateVersion?: string;
  appVersion?: string;
}

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git']);

async function walkFiles(dir: string, rel = ''): Promise<string[]> {
  const out: string[] = [];
  const entries = await readdir(join(dir, rel), { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.name === '.DS_Store') continue;
    const next = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await walkFiles(dir, next)));
    else if (entry.isFile()) out.push(next);
  }
  return out.sort();
}

function renderPlaceholders(
  content: string,
  vars: Record<string, string>,
  sourcePath: string,
): string {
  let out = content;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{{${key}}}`, value);
  }
  const unresolved = out.match(/\{\{[A-Z0-9_]+\}\}/);
  if (unresolved) {
    throw new Error(`unresolved template placeholder ${unresolved[0]} in ${sourcePath}`);
  }
  return out;
}

export function defaultTemplateVersion(templateDir: string): string {
  const root = resolve(templateDir, '../..');
  if (!existsSync(join(root, 'packages', 'app-sdk', 'package.json'))) {
    throw new Error('无法定位 packages/app-sdk 计算 templateVersion，请显式传入 templateVersion');
  }
  const rel = relative(root, resolve(templateDir)).split(sep).join('/');
  const result = computeTemplateVersion(root, { templateDir: rel, sdkDir: 'packages/app-sdk' });
  if (!TEMPLATE_VERSION_RE.test(result.templateVersion)) {
    throw new Error(`invalid computed templateVersion: ${result.templateVersion}`);
  }
  return result.templateVersion;
}

export function buildCapabilityManifest(spec: ModuleSpec): CapabilityManifest {
  const appKey = spec.module.appKey;
  const pagesByCap = new Map<string, { key: string; title: string }>();
  for (const page of spec.pages) {
    if (!pagesByCap.has(page.capabilityKey)) {
      pagesByCap.set(page.capabilityKey, { key: page.key, title: page.title });
    }
  }
  const capabilities = spec.capabilities.map((cap) => {
    const page = pagesByCap.get(cap.key);
    const name = (page?.title ?? cap.key).slice(0, 60);
    const description = `${name}（${cap.type === 'page' ? '页面' : '工具'}）`.slice(0, 200);
    const binding =
      cap.type === 'page'
        ? { route: `/app/${appKey}/${page?.key ?? cap.key}` }
        : { toolPath: `/app/${appKey}/internal/tools/${cap.key}` };
    return {
      key: cap.key,
      type: cap.type,
      name,
      description,
      examples: [name.slice(0, 100)],
      aliases: [] as string[],
      permissionCode: cap.permissionCode,
      inputSchema: cap.type === 'tool' ? ({ type: 'object', properties: {} } as Record<string, unknown>) : {},
      outputSchema: {} as Record<string, unknown>,
      binding,
    };
  });
  return { schemaVersion: 1, capabilities };
}

/**
 * 确定性渲染：模板文件（占位符替换）+ 由 ModuleSpec 渲染的 xingyu.app.json / capability-manifest.json /
 * migrations/*.sql。不调用 LLM，输出按 path 排序。
 */
export async function renderApp(options: RenderOptions): Promise<ArtifactFile[]> {
  const { spec, templateDir } = options;
  const templateVersion = options.templateVersion ?? defaultTemplateVersion(templateDir);
  if (!TEMPLATE_VERSION_RE.test(templateVersion)) {
    throw new Error(`invalid templateVersion: ${templateVersion}`);
  }
  const appVersion = options.appVersion ?? '1.0.0';
  const appKey = spec.module.appKey;
  const appRole = `xingyu_app_${appKey.replace(/-/g, '_')}`;
  const vars: Record<string, string> = {
    APP_KEY: appKey,
    APP_NAME: spec.module.name,
    APP_ROLE: appRole,
    TEMPLATE_VERSION: templateVersion,
  };

  const templateFiles = await walkFiles(templateDir);
  const out: ArtifactFile[] = [];
  const migrations: string[] = [];

  // migrations/*.sql.tpl → migrations/*.sql
  for (const rel of templateFiles) {
    if (!rel.startsWith('migrations/') || !rel.endsWith('.sql.tpl')) continue;
    const raw = await readFile(join(templateDir, rel), 'utf8');
    const target = rel.replace(/\.tpl$/, '');
    out.push({ path: target, content: renderPlaceholders(raw, vars, rel) });
    migrations.push(target);
  }
  migrations.sort();

  for (const rel of templateFiles) {
    if (rel.endsWith('.tpl') || rel === '.gitkeep' || rel.endsWith('/.gitkeep')) continue;
    const raw = await readFile(join(templateDir, rel), 'utf8');
    let rendered = renderPlaceholders(raw, vars, rel);
    if (rel === 'package.json') {
      const pkg = JSON.parse(rendered) as Record<string, unknown>;
      pkg.name = appKey;
      rendered = `${JSON.stringify(pkg, null, 2)}\n`;
    }
    out.push({ path: posix.normalize(rel), content: rendered });
  }

  // xingyu.app.json
  const manifestRaw = await readFile(join(templateDir, 'xingyu.app.json.tpl'), 'utf8');
  const manifestObj = JSON.parse(renderPlaceholders(manifestRaw, vars, 'xingyu.app.json.tpl')) as Record<
    string,
    unknown
  >;
  const permissions = [...new Set(spec.permissions.map((p) => p.code))];
  manifestObj.key = appKey;
  manifestObj.name = spec.module.name;
  manifestObj.version = appVersion;
  manifestObj.templateVersion = templateVersion;
  manifestObj.migrations = migrations;
  manifestObj.permissions = permissions;
  out.push({ path: 'xingyu.app.json', content: `${JSON.stringify(manifestObj, null, 2)}\n` });

  // capability-manifest.json
  const capabilityManifest = buildCapabilityManifest(spec);
  out.push({
    path: 'capability-manifest.json',
    content: `${JSON.stringify(capabilityManifest, null, 2)}\n`,
  });

  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
