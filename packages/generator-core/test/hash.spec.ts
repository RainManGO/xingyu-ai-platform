import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canonicalJson, codeHash, computeTemplateVersion, contentHash, sha256Hex } from '../src/hash';

describe('C3 §4 content_hash 规则与测试向量', () => {
  it('向量 1：canonicalJson 排序/无空白 + sha256', () => {
    const input = { b: [true, null, 'x'], a: 1, c: { z: '你好', k: 2 } };
    const canonical = canonicalJson(input);
    expect(canonical).toBe('{"a":1,"b":[true,null,"x"],"c":{"k":2,"z":"你好"}}');
    expect(sha256Hex(Buffer.from(canonical, 'utf8'))).toBe(
      '0a7fad003d82f413bb7cbf9d1ef7b0f6479f4725084a2700dcab826f47afe9db',
    );
    expect(contentHash(input)).toBe('0a7fad003d82f413bb7cbf9d1ef7b0f6479f4725084a2700dcab826f47afe9db');
  });

  it('数组保持原序、字符串按 JSON 转义、undefined 属性忽略', () => {
    expect(canonicalJson({ b: [2, 1], a: undefined, s: 'a"b\n' })).toBe('{"b":[2,1],"s":"a\\"b\\n"}');
  });

  it('向量 2：codeHash = sha256(join("\\n", sorted("<path>\\0<file_hash>")))', () => {
    const files = [
      { path: 'src/index.ts', content: 'export const x = 1;\n' },
      { path: 'README.md', content: 'hello\n' },
    ];
    expect(sha256Hex(Buffer.from('hello\n', 'utf8'))).toBe(
      '5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03',
    );
    expect(sha256Hex(Buffer.from('export const x = 1;\n', 'utf8'))).toBe(
      'b40dedde60828bf61d1fadbfc3bb7ea2e0421e9511d22f1b5fb44ae5ba07dbb3',
    );
    expect(codeHash(files)).toBe('6ec052704b3ac850d50a9f4b32b989e3da9e189363880fe008dd4fd9ee2a756d');
  });

  it('templateVersion 固定 fixture：0.1.0+sha256.a4d54d27d0f1（忽略 node_modules/dist）', () => {
    const root = mkdtempSync(join(tmpdir(), 'gencore-tv-'));
    try {
      mkdirSync(join(root, 'packages/app-sdk/src'), { recursive: true });
      mkdirSync(join(root, 'templates/app-base'), { recursive: true });
      mkdirSync(join(root, 'templates/app-base/node_modules'), { recursive: true });
      mkdirSync(join(root, 'packages/app-sdk/dist'), { recursive: true });
      writeFileSync(join(root, 'packages/app-sdk/src/index.ts'), 'export {};\n');
      writeFileSync(join(root, 'templates/app-base/package.json'), '{"name":"app-base"}\n');
      writeFileSync(join(root, 'templates/app-base/node_modules/ignored.js'), 'ignored\n');
      writeFileSync(join(root, 'packages/app-sdk/dist/ignored.js'), 'ignored\n');
      const result = computeTemplateVersion(root, { semver: '0.1.0' });
      expect(result.templateVersion).toBe('0.1.0+sha256.a4d54d27d0f1');
      expect(result.files).toEqual(['packages/app-sdk/src/index.ts', 'templates/app-base/package.json']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
