#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ArtifactValidationError, validateArtifact } from './artifact-validator';
import { renderApp } from './render';
import { ModuleSpecValidationError, validateModuleSpec } from './validate-spec';

interface CliArgs {
  spec?: string;
  out?: string;
  template?: string;
  templateVersion?: string;
  appVersion?: string;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const flag = eq >= 0 ? arg.slice(0, eq) : arg;
    const inline = eq >= 0 ? arg.slice(eq + 1) : undefined;
    const next = (): string | undefined => (inline !== undefined ? inline : argv[++i]);
    if (flag === '--spec') args.spec = next();
    else if (flag === '--out') args.out = next();
    else if (flag === '--template') args.template = next();
    else if (flag === '--template-version' || flag === '--templateVersion') args.templateVersion = next();
    else if (flag === '--app-version' || flag === '--appVersion') args.appVersion = next();
  }
  return args;
}

function defaultTemplateDir(): string {
  const fromCwd = resolve(process.cwd(), 'templates/app-base');
  if (existsSync(join(fromCwd, 'xingyu.app.json.tpl'))) return fromCwd;
  const fromPkg = resolve(__dirname, '../../../templates/app-base');
  if (existsSync(join(fromPkg, 'xingyu.app.json.tpl'))) return fromPkg;
  return fromCwd;
}

/** CLI 主逻辑；返回退出码（0 成功，1 失败）。 */
export async function runCli(argv: string[]): Promise<number> {
  const args = parseCliArgs(argv);
  if (!args.spec || !args.out) {
    console.error('usage: xingyu-gen --spec <module-spec.json> --out <dir> [--template <templates/app-base>] [--template-version <v>] [--app-version <semver>]');
    return 1;
  }
  const specPath = resolve(args.spec);
  const outDir = resolve(args.out);
  const templateDir = args.template ? resolve(args.template) : defaultTemplateDir();
  try {
    if (resolve(outDir) === resolve(templateDir)) {
      throw new Error('输出目录不能等于模板目录');
    }
    const rawSpec = JSON.parse(await readFile(specPath, 'utf8')) as unknown;
    const spec = validateModuleSpec(rawSpec);
    const templatePkg = JSON.parse(await readFile(join(templateDir, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const files = await renderApp({
      spec,
      templateDir,
      templateVersion: args.templateVersion,
      appVersion: args.appVersion,
    });
    const allowedDependencies: Record<string, string> = {
      ...(templatePkg.dependencies ?? {}),
      ...(templatePkg.devDependencies ?? {}),
      '@xingyu/app-sdk': '0.1.0',
    };
    const manifestFile = files.find((f) => f.path === 'xingyu.app.json');
    const renderedManifest = manifestFile
      ? (JSON.parse(String(manifestFile.content)) as { templateVersion: string })
      : undefined;
    const result = validateArtifact(files, {
      spec,
      templateVersion: renderedManifest?.templateVersion,
      allowedDependencies,
      allowedScripts: templatePkg.scripts ?? {},
    });
    if (!result.ok) {
      return reportError('artifact_out_of_scope', result.issues);
    }
    for (const file of files) {
      const target = join(outDir, ...file.path.split('/'));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.content);
    }
    console.log(
      JSON.stringify({
        ok: true,
        appKey: spec.module.appKey,
        templateVersion: renderedManifest?.templateVersion,
        files: files.length,
        out: outDir,
      }),
    );
    return 0;
  } catch (err) {
    if (err instanceof ModuleSpecValidationError) {
      return reportError(err.code, err.issues);
    }
    if (err instanceof ArtifactValidationError) {
      return reportError(err.code, err.issues);
    }
    return reportError('generation_failed', [{ message: err instanceof Error ? err.message : String(err) }]);
  }
}

function reportError(code: string, issues: unknown[]): number {
  console.error(JSON.stringify({ ok: false, code, issues }));
  return 1;
}

if (require.main === module) {
  void runCli(process.argv.slice(2)).then((code) => process.exit(code));
}
