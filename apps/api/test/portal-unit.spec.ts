import { afterEach, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { canonicalJson, paramsHash, sha256Hex } from '../src/common/canonical-json';
import {
  extractParamsFromUtterance,
  missingRequiredParams,
  normalizeUtterance,
  parseTransitions,
  pickTransition,
  toCapabilityRecord,
  validateParamsAgainstSchema,
} from '../src/capability/capability';
import {
  CLOSE_SCORE_DELTA,
  LEXICAL_HIGH_CONFIDENCE,
  decideDegradedLexical,
  decideFromLlm,
  type ScoredCandidate,
} from '../src/portal/decision';
import {
  ActionToolError,
  HttpActionToolExecutor,
  buildInternalToolHeaders,
  deriveAppSecret,
  executeRequestHash,
  mapInternalToolError,
  parseIdempotencyKey,
} from '../src/portal/actions.service';
import { redactValue, scrubLogText } from '../src/admin/redact';
import { RATE_LIMIT_WINDOW_MS, SlidingWindowRateLimiter, rateLimitFromEnv } from '../src/portal/rate-limit';

function capRow(key: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${Math.abs([...key].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)).toString().padStart(12, '0').slice(0, 12)}`,
    key,
    type: 'tool',
    status: 'published',
    application_id: null,
    source: 'seed',
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    spec: { key, type: 'tool', name: key, permissionCode: `perm.${key}`, inputSchema: {} },
    code_version_id: null,
    app_status: null,
    search_text: key,
    ...overrides,
  };
}

function candidate(key: string, similarity: number): ScoredCandidate {
  return { capability: toCapabilityRecord(capRow(key)), similarity };
}

describe('canonicalJson / paramsHash', () => {
  it('递归排序键、去 undefined、数组保序', () => {
    expect(canonicalJson({ b: 1, a: { d: true, c: [3, undefined, 2] }, z: undefined })).toBe(
      '{"a":{"c":[3,null,2],"d":true},"b":1}',
    );
    expect(canonicalJson({ x: 1, y: undefined })).toBe(canonicalJson({ x: 1 }));
    expect(canonicalJson({ date: new Date('2026-12-21T00:00:00.000Z') })).toBe('{"date":"2026-12-21T00:00:00.000Z"}');
  });

  it('paramsHash 为 sha256_hex(canonicalJson)，与键顺序无关', () => {
    const h1 = paramsHash({ id: 'a', remark: '中文' });
    const h2 = paramsHash({ remark: '中文', id: 'a' });
    expect(h1).toBe(h2);
    expect(h1).toBe(sha256Hex('{"id":"a","remark":"中文"}'));
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });

  it('拒绝非有限数', () => {
    expect(() => canonicalJson({ n: Number.NaN })).toThrow();
    expect(() => canonicalJson({ n: Infinity })).toThrow();
  });
});

describe('utterance 规范化与参数抽取/校验', () => {
  it('NFKC/小写/去标点符号/压缩空白/trim', () => {
    expect(normalizeUtterance('  ＡＢＣ， 通过出差申请！ ')).toBe('abc 通过出差申请');
    expect(normalizeUtterance('Hello,   World!')).toBe('hello world');
  });

  it('从话语中抽取 id UUID，并按 schema 校验/缺参', () => {
    const schema = {
      type: 'object',
      properties: { id: { type: 'string', format: 'uuid' }, approvalComment: { type: 'string', maxLength: 500 } },
      required: ['id', 'approvalComment'],
    };
    const id = '11111111-1111-4111-8111-111111111111';
    const params = extractParamsFromUtterance(schema, `驳回出差申请 ${id}`);
    expect(params).toEqual({ id });
    expect(missingRequiredParams(schema, params, ['approvalComment'])).toEqual([]);
    expect(validateParamsAgainstSchema(schema, params, { skipRequired: ['approvalComment'] })).toEqual([]);
    const errors = validateParamsAgainstSchema(schema, params);
    expect(errors).toEqual([expect.objectContaining({ field: 'approvalComment', code: 'required' })]);
    expect(validateParamsAgainstSchema(schema, { id: 'bad', approvalComment: 1 })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'id', code: 'format' }),
        expect.objectContaining({ field: 'approvalComment', code: 'invalid_type' }),
      ]),
    );
  });
});

describe('门户五态确定性决策', () => {
  it('无候选 → fallback', () => {
    expect(decideDegradedLexical([])).toEqual({ kind: 'fallback', confidence: 0 });
  });

  it('高相似度 top1 → choose；近似分差 → clarify top3', () => {
    const high = decideDegradedLexical([candidate('trip.request.approve', 0.8), candidate('trip.request.reject', 0.2)]);
    expect(high).toMatchObject({ kind: 'choose', candidate: { capability: { key: 'trip.request.approve' } } });

    const close = decideDegradedLexical([
      candidate('trip.request.approve', 0.8),
      candidate('trip.request.reject', 0.8 - CLOSE_SCORE_DELTA / 2),
    ]);
    expect(close.kind).toBe('clarify');
    if (close.kind === 'clarify') expect(close.candidates.length).toBeGreaterThanOrEqual(2);

    const below = decideDegradedLexical([candidate('trip.request.approve', LEXICAL_HIGH_CONFIDENCE - 0.01)]);
    expect(below.kind).toBe('fallback');
  });

  it('LLM 决策：none → fallback；capability 合法 → choose；低置信多候选 → clarify；非法 key 抛错', () => {
    const cands = [candidate('trip.request.approve', 0.9), candidate('trip.request.reject', 0.6)];
    const allowed = (k: string) => cands.some((c) => c.capability.key === k);
    expect(decideFromLlm(cands, { decision: 'none', confidence: 0.9 }, allowed).kind).toBe('fallback');
    expect(
      decideFromLlm(cands, { decision: 'capability', capabilityKey: 'trip.request.approve', confidence: 0.9 }, allowed),
    ).toMatchObject({ kind: 'choose', candidate: { capability: { key: 'trip.request.approve' } } });
    expect(
      decideFromLlm(cands, { decision: 'capability', capabilityKey: 'trip.request.approve', confidence: 0.4 }, allowed)
        .kind,
    ).toBe('clarify');
    expect(
      decideFromLlm(cands, { decision: 'clarify', confidence: 0.5, missingParams: ['id'] }, allowed),
    ).toMatchObject({ kind: 'clarify', missingParams: ['id'] });
    expect(() =>
      decideFromLlm(cands, { decision: 'capability', capabilityKey: 'evil.key', confidence: 1 }, allowed),
    ).toThrow();
  });
});

describe('R-7 转移/commentField 与 prepare/execute 契约', () => {
  it('parseTransitions/pickTransition 优先 action+permission，其次 action，再次唯一 permission', () => {
    const transitions = parseTransitions({
      transitions: [
        { action: 'approve', permission: 'trip.request.approve', commentField: 'approvalComment', commentRequired: false },
        { action: 'reject', permission: 'trip.request.reject', commentField: 'approvalComment', commentRequired: true },
      ],
    });
    const cap = (key: string, permissionCode: string) =>
      toCapabilityRecord(
        capRow(key, {
          spec: { key, type: 'tool', name: key, permissionCode, inputSchema: {} },
        }),
      );
    expect(pickTransition(transitions, cap('trip.request.reject', 'trip.request.reject'))).toMatchObject({
      commentField: 'approvalComment',
      commentRequired: true,
    });
    expect(pickTransition(transitions, cap('trip.request.approve', 'trip.request.approve'))).toMatchObject({
      commentRequired: false,
    });
    expect(pickTransition(transitions, cap('trip.request.unknown', 'trip.request.unknown'))).toBeUndefined();
  });

  it('Idempotency-Key 必填且 1–128 [A-Za-z0-9_.:-]', () => {
    expect(parseIdempotencyKey('abc-123_x.y:z')).toBe('abc-123_x.y:z');
    expect(() => parseIdempotencyKey(undefined)).toThrow(/入参校验失败/);
    expect(() => parseIdempotencyKey('')).toThrow();
    expect(() => parseIdempotencyKey('bad key')).toThrow();
    expect(() => parseIdempotencyKey('a'.repeat(129))).toThrow();
  });

  it('request_hash 包含 method/path/canonical body（comment 不同则 hash 不同）', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const h1 = executeRequestHash({ confirmationId: id });
    const h2 = executeRequestHash({ comment: 'x', confirmationId: id });
    expect(h1).not.toBe(h2);
    expect(executeRequestHash({ confirmationId: id, comment: '同意' })).toBe(
      sha256Hex(`POST\n/api/v1/portal/actions/execute\n{\"comment\":\"同意\",\"confirmationId\":\"${id}\"}`),
    );
  });
});

describe('门户滑动窗口限流', () => {
  it('rateLimitFromEnv：读取正整数，空/非法/<=0 回退默认值', () => {
    expect(rateLimitFromEnv('PORTAL_RATE_LIMIT_PER_MIN', 20, {})).toBe(20);
    expect(rateLimitFromEnv('PORTAL_RATE_LIMIT_PER_MIN', 20, { PORTAL_RATE_LIMIT_PER_MIN: '' })).toBe(20);
    expect(rateLimitFromEnv('PORTAL_RATE_LIMIT_PER_MIN', 20, { PORTAL_RATE_LIMIT_PER_MIN: '7' })).toBe(7);
    expect(rateLimitFromEnv('PORTAL_RATE_LIMIT_PER_MIN', 20, { PORTAL_RATE_LIMIT_PER_MIN: '0' })).toBe(20);
    expect(rateLimitFromEnv('PORTAL_RATE_LIMIT_PER_MIN', 20, { PORTAL_RATE_LIMIT_PER_MIN: '-3' })).toBe(20);
    expect(rateLimitFromEnv('PORTAL_RATE_LIMIT_PER_MIN', 20, { PORTAL_RATE_LIMIT_PER_MIN: 'abc' })).toBe(20);
  });

  it('每 key 独立滑窗：第 limit+1 次拒绝，旧请求滑出窗口后恢复', () => {
    let now = 1_000;
    const limiter = new SlidingWindowRateLimiter(() => 2, RATE_LIMIT_WINDOW_MS, () => now);
    expect(limiter.allow('t:u1')).toBe(true);
    now += 1_000;
    expect(limiter.allow('t:u1')).toBe(true);
    expect(limiter.allow('t:u1')).toBe(false);
    expect(limiter.allow('t:u2')).toBe(true);

    now += 59_001; // t=61001：1000 滑出，2000 仍在窗口内
    expect(limiter.allow('t:u1')).toBe(true);
    expect(limiter.allow('t:u1')).toBe(false);
    now += RATE_LIMIT_WINDOW_MS;
    expect(limiter.allow('t:u1')).toBe(true);
  });
});

describe('C2 内部 tool 签名与错误映射', () => {
  it('deriveAppSecret 为 HMAC_SHA256(master, xingyu-gateway-v1:appKey) hex；签名 key 为 appSecret ASCII', () => {
    const appSecret = deriveAppSecret('master', 'trip-request');
    expect(appSecret).toBe(createHmac('sha256', 'master').update('xingyu-gateway-v1:trip-request').digest('hex'));
    const signed = buildInternalToolHeaders({
      masterSecret: 'master',
      appKey: 'trip-request',
      timestamp: '1000',
      requestId: 'req-1',
      userId: 'u1',
      tenantId: 't1',
      roles: ['z', 'a', 'a'],
      permissions: ['trip.request.approve', 'trip.request.create', 'trip.request.approve'],
      confirmationId: 'c1',
    });
    expect(signed.canonical).toBe('trip-request\n1000\nreq-1\nu1\nt1\ntrip.request.approve,trip.request.create');
    expect(signed.signature).toBe(
      createHmac('sha256', Buffer.from(appSecret, 'ascii')).update(signed.canonical).digest('hex'),
    );
    expect(signed.headers).toMatchObject({
      'X-Xingyu-Tenant-Id': 't1',
      'X-Xingyu-User-Id': 'u1',
      'X-Xingyu-Permissions': 'trip.request.approve,trip.request.create',
      'X-Xingyu-Roles': 'a,z',
      'X-Xingyu-Request-Id': 'req-1',
      'X-Xingyu-Timestamp': '1000',
      'X-Xingyu-Confirmation-Id': 'c1',
      'X-Xingyu-Signature': signed.signature,
    });
  });

  it('错误映射：业务码按 C7 映射，未知/网络 → app_unavailable', () => {
    expect(mapInternalToolError('bad_request', '参数不对')).toMatchObject({ code: 'validation_failed', detail: '参数不对' });
    expect(mapInternalToolError('forbidden', '无权限')).toMatchObject({ code: 'forbidden' });
    expect(mapInternalToolError('not_found')).toMatchObject({ code: 'not_found' });
    expect(mapInternalToolError('conflict')).toMatchObject({ code: 'conflict' });
    expect(mapInternalToolError('weird')).toMatchObject({ code: 'app_unavailable' });
  });

  describe('HttpActionToolExecutor（注入 fetch，不真实联网）', () => {
    const prevSecret = process.env.GATEWAY_MASTER_SECRET;
    afterEach(() => {
      if (prevSecret === undefined) delete process.env.GATEWAY_MASTER_SECRET;
      else process.env.GATEWAY_MASTER_SECRET = prevSecret;
    });
    const baseReq = {
      target: { url: 'http://app:3000/app/trip/internal/tools/trip.request.approve', appKey: 'trip', deploymentId: 'd1' },
      capabilityKey: 'trip.request.approve',
      capabilityName: '通过出差申请',
      permissionCode: 'trip.request.approve',
      tenantId: 't1',
      userId: 'u1',
      roles: ['approver'],
      permissions: ['trip.request.approve'],
      sessionId: 's1',
      confirmationId: 'c1',
      requestId: 'r1',
      params: { id: '11111111-1111-4111-8111-111111111111', approvalComment: '同意' },
    };

    it('发送 {params, confirmationId} 与 C2 头；成功返回 result', async () => {
      process.env.GATEWAY_MASTER_SECRET = 'master';
      const calls: Array<{ url: string; init: RequestInit }> = [];
      const fakeFetch = (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ ok: true, result: { id: 'x' } }), { status: 200 });
      }) as unknown as typeof fetch;
      const exec = new HttpActionToolExecutor(fakeFetch, 1000);
      const res = await exec.execute(baseReq);
      expect(res).toMatchObject({ ok: true, result: { id: 'x' } });
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe(baseReq.target.url);
      expect(JSON.parse(String(calls[0].init.body))).toEqual({ params: baseReq.params, confirmationId: 'c1' });
      expect(calls[0].init.headers).toMatchObject({
        'X-Xingyu-Confirmation-Id': 'c1',
        'X-Xingyu-User-Id': 'u1',
        'X-Xingyu-Tenant-Id': 't1',
      });
      expect((calls[0].init as RequestInit & { retry?: unknown }).retry).toBeUndefined();
    });

    it('业务 4xx 可读中文映射；5xx/网络/超时 → app_unavailable', async () => {
      process.env.GATEWAY_MASTER_SECRET = 'master';
      const biz = new HttpActionToolExecutor(
        (async () => new Response(JSON.stringify({ ok: false, code: 'bad_request', message: '申请已审批' }), { status: 400 })) as unknown as typeof fetch,
        1000,
      );
      await expect(biz.execute(baseReq)).rejects.toMatchObject({ code: 'validation_failed', detail: '申请已审批' });

      const server = new HttpActionToolExecutor(
        (async () => new Response('boom', { status: 500 })) as unknown as typeof fetch,
        1000,
      );
      await expect(server.execute(baseReq)).rejects.toMatchObject({ code: 'app_unavailable' });

      const network = new HttpActionToolExecutor(
        (async () => {
          throw new TypeError('fetch failed');
        }) as unknown as typeof fetch,
        1000,
      );
      await expect(network.execute(baseReq)).rejects.toMatchObject({ code: 'app_unavailable' });

      const timeout = new HttpActionToolExecutor(
        ((_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
          })) as unknown as typeof fetch,
        10,
      );
      const err = await timeout.execute(baseReq).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ActionToolError);
      expect(err).toMatchObject({ code: 'app_unavailable' });
    });
  });
});

describe('审计/日志脱敏', () => {
  it('redactValue 递归遮蔽敏感键与文本连接串/Bearer/密钥', () => {
    const out = redactValue({
      password_hash: 'hash',
      nested: { db_password: 'pw', token: 't', keep: 'ok' },
      note: 'postgresql://u:pw@db:5432/x Bearer abc.def GATEWAY_MASTER_SECRET=shh',
      arr: [{ apiKey: 'k' }],
    }) as Record<string, unknown>;
    expect(out.password_hash).toBe('[REDACTED]');
    expect(out.nested).toEqual({ db_password: '[REDACTED]', token: '[REDACTED]', keep: 'ok' });
    expect(out.note).not.toContain('pw@');
    expect(out.note).not.toContain('abc.def');
    expect(out.note).not.toContain('shh');
    expect(out.arr).toEqual([{ apiKey: '[REDACTED]' }]);
  });

  it('scrubLogText 替换 db_password 字面量与连接串口令', () => {
    const text = 'connect postgresql://u:secret123@db:5432/app pw=abc SuperSecret123 end';
    const out = scrubLogText(text, 'SuperSecret123');
    expect(out).not.toContain('SuperSecret123');
    expect(out).not.toContain('secret123');
    expect(out).toContain('[REDACTED]');
  });
});
