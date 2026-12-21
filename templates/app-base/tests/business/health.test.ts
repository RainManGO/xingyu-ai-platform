import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { healthHandler } from '@xingyu/app-sdk';

// 业务用例基线：健康探活（不验签）与应用清单对齐；生成器扩展按规约追加业务用例。
describe('business: healthz baseline', () => {
  it('business:healthz 返回 status=ok 且清单声明 /healthz', () => {
    expect(healthHandler()).toEqual({ status: 'ok' });
    const manifest = JSON.parse(
      readFileSync(fileURLToPath(new URL('../../xingyu.app.json', import.meta.url)), 'utf8'),
    ) as { healthcheck?: { path?: string } };
    expect(manifest.healthcheck?.path).toBe('/healthz');
  });
});
