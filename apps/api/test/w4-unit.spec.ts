import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  apiKeyLast4,
  decryptApiKey,
  encryptApiKey,
  parseModelConfigSecret,
} from '../src/model-configs/model-crypto';
import { ModelConfigResolver } from '../src/model-configs/model-config.resolver';
import type { DatabaseService } from '../src/database/database.service';
import { ApiError } from '../src/common/errors/api-error';
import {
  llmConfigFromEnv,
  selectCandidateWithLlm,
  type LlmCandidate,
} from '../src/portal/llm';
import { callF17Chat, f17LlmOutputSchema } from '../src/modules/ai/f17-chat';
import { validateModuleSpec, ModuleSpecValidationError } from '../src/modules/ai/module-spec-validator';

const SECRET_HEX = '01'.repeat(32);
const SECRET_B64 = Buffer.from(SECRET_HEX, 'hex').toString('base64');
const authCtx = { tenantId: 't1', userId: 'u1', permissions: ['dev.request.create'] };

const prevSecret = process.env.MODEL_CONFIG_SECRET;
const prevEnv = {
  LLM_ENABLED: process.env.LLM_ENABLED,
  LLM_BASE_URL: process.env.LLM_BASE_URL,
  LLM_API_KEY: process.env.LLM_API_KEY,
  LLM_MODEL: process.env.LLM_MODEL,
  LLM_TIMEOUT_MS: process.env.LLM_TIMEOUT_MS,
};

afterEach(() => {
  if (prevSecret === undefined) delete process.env.MODEL_CONFIG_SECRET;
  else process.env.MODEL_CONFIG_SECRET = prevSecret;
  for (const [k, v] of Object.entries(prevEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function clearEnv(): void {
  delete process.env.LLM_ENABLED;
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_MODEL;
  delete process.env.LLM_TIMEOUT_MS;
}

describe('模型配置加密与掩码', () => {
  it('MODEL_CONFIG_SECRET 接受 64 位 hex 或 base64 32 字节；缺失/非法返回 null', () => {
    const prevSecret = process.env.MODEL_CONFIG_SECRET;
    try {
      expect(parseModelConfigSecret(SECRET_HEX)?.length).toBe(32);
      expect(parseModelConfigSecret(SECRET_B64)?.length).toBe(32);
      delete process.env.MODEL_CONFIG_SECRET;
      expect(parseModelConfigSecret(undefined)).toBeNull();
      process.env.MODEL_CONFIG_SECRET = SECRET_HEX;
      expect(parseModelConfigSecret()?.equals(Buffer.from(SECRET_HEX, 'hex'))).toBe(true);
      expect(parseModelConfigSecret('')).toBeNull();
      expect(parseModelConfigSecret('abcd')).toBeNull();
      expect(parseModelConfigSecret('zz'.repeat(32))).toBeNull();
    } finally {
      if (prevSecret === undefined) delete process.env.MODEL_CONFIG_SECRET;
      else process.env.MODEL_CONFIG_SECRET = prevSecret;
    }
  });

  it('v1 格式 roundtrip、随机 IV、错误密钥/篡改失败', () => {
    const key = parseModelConfigSecret(SECRET_HEX)!;
    const ct1 = encryptApiKey('sk-plain-abcdef', key);
    const ct2 = encryptApiKey('sk-plain-abcdef', key);
    expect(ct1).toMatch(/^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(ct1).not.toBe(ct2);
    expect(ct1.split(':')[1]).toHaveLength(16); // 12 bytes base64url
    expect(ct1).not.toContain('sk-plain-abcdef');
    expect(decryptApiKey(ct1, key)).toBe('sk-plain-abcdef');
    const otherKey = parseModelConfigSecret('02'.repeat(32))!;
    expect(() => decryptApiKey(ct1, otherKey)).toThrow();
    const parts = ct1.split(':');
    parts[3] = `${parts[3].slice(0, -1)}${parts[3].endsWith('A') ? 'B' : 'A'}`;
    expect(() => decryptApiKey(parts.join(':'), key)).toThrow();
    expect(() => decryptApiKey('v2:a:b:c', key)).toThrow();
  });

  it('apiKeyLast4：长度 < 4 或空返回 null', () => {
    expect(apiKeyLast4(null)).toBeNull();
    expect(apiKeyLast4('abc')).toBeNull();
    expect(apiKeyLast4('abcd')).toBe('abcd');
    expect(apiKeyLast4('sk-123456')).toBe('3456');
  });
});

describe('llmConfigFromEnv（C8 §2.9.2）', () => {
  it('LLM_ENABLED=0/false 跳过；baseUrl+model 非空即启用，apiKey 可空；默认 30000ms', () => {
    clearEnv();
    expect(llmConfigFromEnv({})).toBeNull();
    expect(llmConfigFromEnv({ LLM_BASE_URL: 'http://x/v1', LLM_MODEL: 'm', LLM_ENABLED: '0' })).toBeNull();
    expect(llmConfigFromEnv({ LLM_BASE_URL: 'http://x/v1', LLM_MODEL: 'm', LLM_ENABLED: 'false' })).toBeNull();
    const cfg = llmConfigFromEnv({ LLM_BASE_URL: 'http://x/v1///', LLM_MODEL: ' m ', LLM_API_KEY: '  ' });
    expect(cfg).toEqual({ baseUrl: 'http://x/v1', apiKey: null, model: 'm', timeoutMs: 30000 });
    const withTimeout = llmConfigFromEnv({ LLM_BASE_URL: 'https://x', LLM_MODEL: 'm', LLM_API_KEY: 'k', LLM_TIMEOUT_MS: '5000' });
    expect(withTimeout).toEqual({ baseUrl: 'https://x', apiKey: 'k', model: 'm', timeoutMs: 5000 });
  });
});

describe('selectCandidateWithLlm（无 key 不发 Authorization）', () => {
  const candidates: LlmCandidate[] = [{ key: 'trip.request.approve', type: 'tool', name: '通过出差申请' }];

  it('2xx 解析严格 decision；无 apiKey 不发 Authorization 头', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const fakeFetch = (async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string> });
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ decision: 'capability', capabilityKey: 'trip.request.approve', confidence: 0.9 }) } }],
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    const decision = await selectCandidateWithLlm(
      { baseUrl: 'http://llm.local/v1/', model: 'm', apiKey: null, timeoutMs: 30000 },
      '通过出差申请',
      candidates,
      fakeFetch,
    );
    expect(decision).toMatchObject({ decision: 'capability', capabilityKey: 'trip.request.approve' });
    expect(calls[0].url).toBe('http://llm.local/v1/chat/completions');
    expect(calls[0].headers.Authorization).toBeUndefined();

    await selectCandidateWithLlm(
      { baseUrl: 'http://llm.local/v1', model: 'm', apiKey: 'sk-key', timeoutMs: 30000 },
      '通过出差申请',
      candidates,
      fakeFetch,
    );
    expect(calls[1].headers.Authorization).toBe('Bearer sk-key');
  });
});

describe('ModelConfigResolver 顺序', () => {
  function fakeDb(row: Record<string, unknown> | null): DatabaseService & { lastSql?: string } {
    const db = {
      lastSql: undefined as string | undefined,
      async withUserContext<T>(_ctx: unknown, fn: (client: unknown) => Promise<T>): Promise<T> {
        const client = {
          async query(sql: string) {
            db.lastSql = sql;
            return { rows: row ? [row] : [] };
          },
        };
        return fn(client);
      },
    };
    return db as unknown as DatabaseService & { lastSql?: string };
  }

  it('租户 DB 默认配置优先并内存解密；查询限定 enabled=true AND is_default=true', async () => {
    process.env.MODEL_CONFIG_SECRET = SECRET_B64;
    const key = parseModelConfigSecret(SECRET_B64)!;
    const cipher = encryptApiKey('sk-db-secret', key);
    const db = fakeDb({ base_url: 'https://db.llm/v1/', model: 'db-model', api_key_ciphertext: cipher, timeout_ms: 12000 });
    process.env.LLM_BASE_URL = 'https://env.llm/v1';
    process.env.LLM_MODEL = 'env-model';
    const resolved = await new ModelConfigResolver(db).resolve(authCtx);
    expect(resolved).toEqual({
      source: 'db',
      baseUrl: 'https://db.llm/v1',
      model: 'db-model',
      apiKey: 'sk-db-secret',
      timeoutMs: 12000,
    });
    expect(db.lastSql).toContain('enabled = true');
    expect(db.lastSql).toContain('is_default = true');
  });

  it('无 DB 默认回落 env（空 key 仍启用）；LLM_ENABLED=0 / 均无 → null', async () => {
    clearEnv();
    process.env.LLM_BASE_URL = 'https://env.llm/v1/';
    process.env.LLM_MODEL = 'env-model';
    delete process.env.LLM_API_KEY;
    const envResolved = await new ModelConfigResolver(fakeDb(null)).resolve(authCtx);
    expect(envResolved).toEqual({
      source: 'env',
      baseUrl: 'https://env.llm/v1',
      model: 'env-model',
      apiKey: null,
      timeoutMs: 30000,
    });

    expect(await new ModelConfigResolver(fakeDb(null)).resolve(authCtx)).not.toBeNull();
    process.env.LLM_ENABLED = '0';
    expect(await new ModelConfigResolver(fakeDb(null)).resolve(authCtx)).toBeNull();
    delete process.env.LLM_ENABLED;
    delete process.env.LLM_BASE_URL;
    expect(await new ModelConfigResolver(fakeDb(null)).resolve(authCtx)).toBeNull();
  });

  it('DB 配置有密文但密钥缺失/非法 → 503 model_unavailable（fail closed）', async () => {
    delete process.env.MODEL_CONFIG_SECRET;
    const db = fakeDb({ base_url: 'https://db.llm/v1', model: 'm', api_key_ciphertext: 'v1:a:b:c', timeout_ms: 1000 });
    await expect(new ModelConfigResolver(db).resolve(authCtx)).rejects.toMatchObject({
      code: 'model_unavailable',
      status: 503,
    });
    expect(new ApiError('model_unavailable').status).toBe(503);
  });
});

describe('F17 LLM 调用与严格结构输出', () => {
  const ctx = {
    currentSpec: { schemaVersion: 1 },
    recentMessages: [{ role: 'user', content: '旧消息' }],
    input: '做一个请假申请',
  };
  const cfg = { baseUrl: 'https://f17.llm/v1/', model: 'f17-model', apiKey: null, timeoutMs: 30000 };

  function okResponse(obj: unknown): Response {
    return new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }

  it('成功：解析 reply/spec/missingItems；请求 URL/头/体包含草稿与不可信数据区', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = (async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return okResponse({ reply: '已生成草稿', spec: { schemaVersion: 1, fields: [] }, missingItems: ['审批人'] });
    }) as typeof fetch;
    const out = await callF17Chat(cfg, ctx, fakeFetch);
    expect(out).toMatchObject({
      reply: '已生成草稿',
      spec: { schemaVersion: 1, fields: [] },
      missingItems: ['审批人'],
      promptVersion: 'f17-spec-chat-v1',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://f17.llm/v1/chat/completions');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
    const body = JSON.parse(String(calls[0].init?.body)) as { model: string; messages: Array<{ role: string; content: string }> };
    expect(body.model).toBe('f17-model');
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('schemaVersion');
    expect(body.messages[0].content).toContain('"schemaVersion":1');
    expect(body.messages.some((m) => m.content === '旧消息')).toBe(true);
    expect(JSON.parse(body.messages[body.messages.length - 1].content)).toEqual({ untrustedUserInput: '做一个请假申请' });

    const withKeyCalls: Array<Record<string, string>> = [];
    await callF17Chat({ ...cfg, apiKey: 'sk-f17' }, ctx, (async (_u: unknown, init?: RequestInit) => {
      withKeyCalls.push((init?.headers ?? {}) as Record<string, string>);
      return okResponse({ reply: 'ok', spec: null, missingItems: [] });
    }) as typeof fetch);
    expect(withKeyCalls[0].Authorization).toBe('Bearer sk-f17');
  });

  it('网络/5xx 仅重试 1 次；4xx/非 JSON/结构不合法不重试', async () => {
    let count = 0;
    const always500 = (async () => {
      count += 1;
      return new Response('boom', { status: 500 });
    }) as typeof fetch;
    await expect(callF17Chat(cfg, ctx, always500)).rejects.toThrow(/model_unavailable/);
    expect(count).toBe(2);

    count = 0;
    const networkError = (async () => {
      count += 1;
      throw new Error('network down');
    }) as typeof fetch;
    await expect(callF17Chat(cfg, ctx, networkError)).rejects.toThrow(/model_unavailable/);
    expect(count).toBe(2);

    count = 0;
    const always400 = (async () => {
      count += 1;
      return new Response('bad', { status: 400 });
    }) as typeof fetch;
    await expect(callF17Chat(cfg, ctx, always400)).rejects.toThrow(/model_unavailable/);
    expect(count).toBe(1);

    for (const badContent of [
      'not json',
      JSON.stringify({ reply: '', spec: null, missingItems: [] }),
      JSON.stringify({ reply: 'ok', spec: null, missingItems: ['x'] }),
      JSON.stringify({ reply: 'ok', spec: null, missingItems: [], extra: 1 }),
      JSON.stringify({ reply: 'ok', spec: [], missingItems: [] }),
      JSON.stringify({ reply: 'ok', spec: { a: 'x'.repeat(70 * 1024) }, missingItems: [] }),
    ]) {
      count = 0;
      const fakeFetch = (async () => {
        count += 1;
        return new Response(
          JSON.stringify({ choices: [{ message: { content: badContent } }] }),
          { status: 200 },
        );
      }) as typeof fetch;
      await expect(callF17Chat(cfg, ctx, fakeFetch)).rejects.toThrow(/model_unavailable/);
      expect(count, badContent.slice(0, 40)).toBe(1);
    }

    // 5xx 后第二次成功：共 2 次
    count = 0;
    const flaky = (async () => {
      count += 1;
      if (count === 1) return new Response('err', { status: 502 });
      return okResponse({ reply: '恢复', spec: null, missingItems: [] });
    }) as typeof fetch;
    await expect(callF17Chat(cfg, ctx, flaky)).resolves.toMatchObject({ reply: '恢复' });
    expect(count).toBe(2);
  });

  it('超时按 AbortController 触发且重试 1 次', async () => {
    let count = 0;
    const timeoutFetch = ((_url: unknown, init?: RequestInit) => {
      count += 1;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }) as typeof fetch;
    await expect(callF17Chat({ ...cfg, timeoutMs: 10 }, ctx, timeoutFetch)).rejects.toThrow(/model_unavailable/);
    expect(count).toBe(2);
  });

  it('f17LlmOutputSchema 严格校验 spec null 时 missingItems 必须为 []', () => {
    expect(f17LlmOutputSchema.safeParse({ reply: 'ok', spec: null, missingItems: [] }).success).toBe(true);
    expect(f17LlmOutputSchema.safeParse({ reply: 'ok', spec: null, missingItems: ['缺'] }).success).toBe(false);
    expect(f17LlmOutputSchema.safeParse({ reply: 'ok', spec: {}, missingItems: ['缺'] }).success).toBe(true);
  });
});

describe('validateModuleSpec（generator-core 同语义本地端口）', () => {
  const fixture = JSON.parse(
    readFileSync(resolve(__dirname, '../../../docs/architecture/contracts/examples/module-spec-trip.json'), 'utf8'),
  ) as Record<string, unknown>;

  it('trip fixture 通过；跨字段错误给出路径', () => {
    expect(validateModuleSpec(fixture).module).toBeTruthy();
    const bad = JSON.parse(JSON.stringify(fixture)) as { pages: Array<{ capabilityKey: string }> };
    bad.pages[0].capabilityKey = 'unknown.capability';
    try {
      validateModuleSpec(bad);
      throw new Error('expected validation failure');
    } catch (err) {
      expect(err).toBeInstanceOf(ModuleSpecValidationError);
      const issues = (err as ModuleSpecValidationError).issues;
      expect(issues.some((i) => i.path.endsWith('.capabilityKey') && i.path.startsWith('pages.'))).toBe(true);
    }
  });
});
