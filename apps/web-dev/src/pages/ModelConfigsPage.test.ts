import { describe, expect, it } from 'vitest';
import type { ModelConfig } from '@xingyu/api-types';
import { displayKey, formErrorOf, normalizeBaseUrl, validateInput } from './ModelConfigsPage';
import { ApiError } from '../api/client';

const valid = { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4' };

const base: ModelConfig = {
  id: '1', name: 'x', baseUrl: 'https://x', model: 'm',
  hasApiKey: false, apiKeyLast4: null, timeoutMs: 30000,
  isDefault: false, enabled: true, createdBy: 'u', updatedBy: 'u',
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};

describe('模型配置 API Key 掩码（不展示明文）', () => {
  it('hasApiKey + apiKeyLast4 → 圆点掩码，无 key → 未设置', () => {
    expect(displayKey({ ...base, hasApiKey: true, apiKeyLast4: 'abcd' })).toBe('••••••••abcd');
    expect(displayKey({ ...base, hasApiKey: true, apiKeyLast4: null })).toBe('••••••••');
    expect(displayKey(base)).toBe('未设置');
  });

  it('展示不含任何明文 key 字段', () => {
    expect(JSON.stringify(displayKey({ ...base, hasApiKey: true, apiKeyLast4: 'wxyz' }))).not.toContain('secret');
  });
});

describe('模型配置表单校验（与服务端 strict 边界一致）', () => {
  it('name 1–100、model 1–200、baseUrl http(s) ≤500', () => {
    expect(validateInput({ ...valid, name: '' }, false)).toContain('名称');
    expect(validateInput({ ...valid, name: 'x'.repeat(101) }, false)).toContain('名称');
    expect(validateInput({ ...valid, model: '' }, false)).toContain('模型标识');
    expect(validateInput({ ...valid, model: 'x'.repeat(201) }, false)).toContain('模型标识');
    expect(validateInput({ ...valid, baseUrl: 'ftp://x' }, false)).toContain('Base URL');
    expect(validateInput({ ...valid, baseUrl: 'https://x' + 'a'.repeat(500) }, false)).toContain('Base URL');
    expect(validateInput(valid, false)).toBeNull();
  });

  it('apiKey 可省略；出现则 trim 后 1–500，空串由前端省略不发送', () => {
    expect(validateInput({ ...valid, apiKey: '' }, false)).toBeNull(); // 省略 = 无鉴权
    expect(validateInput({ ...valid, apiKey: 'x'.repeat(501) }, false)).toContain('API Key');
    expect(validateInput({ ...valid, apiKey: '   ' }, false)).toContain('API Key'); // 出现但 trim 后为空 → 前端拦
  });

  it('timeoutMs 1000–60000，默认 30000', () => {
    expect(validateInput({ ...valid, timeoutMs: 999 }, false)).toContain('超时');
    expect(validateInput({ ...valid, timeoutMs: 60001 }, false)).toContain('超时');
    expect(validateInput({ ...valid, timeoutMs: 1000 }, false)).toBeNull();
    expect(validateInput({ ...valid, timeoutMs: 60000 }, false)).toBeNull();
    expect(validateInput({ ...valid, timeoutMs: 30000 }, false)).toBeNull();
  });

  it('编辑时 apiKey 留空 = 不修改，放行', () => {
    expect(validateInput({ ...valid, apiKey: '' }, true)).toBeNull();
  });

  it('baseUrl 去尾部斜杠', () => {
    expect(normalizeBaseUrl('https://x/v1/')).toBe('https://x/v1');
    expect(normalizeBaseUrl('https://x/v1///')).toBe('https://x/v1');
    expect(normalizeBaseUrl(' https://x/v1 ')).toBe('https://x/v1');
  });
});

describe('写请求错误映射', () => {
  it('422 errors[] 逐字段展示', () => {
    const err = new ApiError('validation_failed', 'raw', undefined, [
      { field: 'baseUrl', code: 'format', message: '格式错误' },
      { field: 'timeoutMs', code: 'range', message: '超出范围' },
    ], 422);
    expect(formErrorOf(err)).toContain('baseUrl: 格式错误');
    expect(formErrorOf(err)).toContain('timeoutMs: 超出范围');
  });

  it('409 名称冲突 / 404 / 503 保留中文 detail', () => {
    expect(formErrorOf(new ApiError('conflict', 'raw', undefined, undefined, 409))).toContain('名称已存在');
    expect(formErrorOf(new ApiError('not_found', 'raw', undefined, undefined, 404))).toContain('不存在');
    const e503 = new ApiError('model_unavailable', '缺少 MODEL_CONFIG_SECRET', undefined, undefined, 503);
    expect(formErrorOf(e503)).toContain('MODEL_CONFIG_SECRET');
  });
});
