import { describe, expect, it } from 'vitest';
import { normalizeAlias } from '../src/alias';
import { validateArtifact, type ArtifactFile } from '../src/artifact-validator';
import { normalizeAlias as seedNormalizeAlias } from '../../../apps/api/prisma/seed';
import { renderApp } from '../src/render';
import { validateModuleSpec } from '../src/validate-spec';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VECTORS = [
  '  待我审批 ',
  'ABC  def',
  '  ＡＢＣ　　Def  ',
  'Hello\t\n World',
  '  Mixed   CASE   Words  ',
];

describe('normalizeAlias parity（C1 §2：trim + NFKC + lower + 单空格）', () => {
  it('generator-core 与 seed 两处语义一致（多空格 / 全角 / 大小写混排）', () => {
    for (const input of VECTORS) {
      expect(normalizeAlias(input)).toBe(seedNormalizeAlias(input));
    }
    expect(normalizeAlias('ABC  def')).toBe('abc def');
    expect(normalizeAlias('  ＡＢＣ　　Def  ')).toBe('abc def');
    expect(normalizeAlias('  待我审批 ')).toBe('待我审批');
    expect(normalizeAlias('Hello\t\n World')).toBe('hello world');
  });

  it('artifact-validator 别名冲突检测使用同一归一化语义', async () => {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    const templateDir = join(repoRoot, 'templates/app-base');
    const spec = validateModuleSpec(
      JSON.parse(readFileSync(join(repoRoot, 'docs/architecture/contracts/examples/module-spec-trip.json'), 'utf8')),
    );
    const files = await renderApp({ spec, templateDir });
    const capPath = files.find((f) => f.path === 'capability-manifest.json')!;
    const cap = JSON.parse(String(capPath.content)) as { capabilities: Array<{ aliases: string[] }> };
    cap.capabilities[0].aliases.push('  ＭＹ　 ＡＬＩＡＳ ', 'my alias');
    const mutated: ArtifactFile[] = [
      ...files.filter((f) => f.path !== 'capability-manifest.json'),
      { path: 'capability-manifest.json', content: `${JSON.stringify(cap, null, 2)}\n` },
    ];
    const result = validateArtifact(mutated, { spec });
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.path?.startsWith('capability-manifest.json.') && i.message.includes('别名重复'))).toBe(true);
  });
});
