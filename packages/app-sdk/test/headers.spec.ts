import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UnauthorizedError, verifyGatewayHeaders } from '../src/index';
import type { IncomingHttpHeaders } from '../src/index';

// C2 §1 测试向量从契约文档读取（不在源码里重复明文 fixture）。
const DOC_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../docs/architecture/contracts/gateway-app-sdk.md',
);
const DOC = readFileSync(DOC_PATH, 'utf8');

function fixtureRow(labelPrefix: string): string {
  for (const line of DOC.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 2) continue;
    const label = cells[0].replace(/\*/g, '').trim();
    if (!label.startsWith(labelPrefix)) continue;
    const match = cells[1].match(/`([^`]+)`/);
    if (match) return match[1];
  }
  throw new Error(`C2 fixture row not found: ${labelPrefix}`);
}

const FIXTURE = {
  master: fixtureRow('master'),
  appKey: fixtureRow('appKey'),
  appSecret: fixtureRow('派生 appSecret'),
  timestamp: fixtureRow('timestamp'),
  requestId: fixtureRow('requestId'),
  userId: fixtureRow('userId'),
  tenantId: fixtureRow('tenantId'),
  permissions: fixtureRow('permissions'),
  canonical: fixtureRow('canonical').replace(/\\n/g, '\n'),
  signature: fixtureRow('signature'),
};

function hmacHex(key: string, msg: string): string {
  return createHmac('sha256', Buffer.from(key, 'utf8')).update(msg, 'utf8').digest('hex');
}

function deriveAppSecret(master: string, appKey: string): string {
  return hmacHex(master, `xingyu-gateway-v1:${appKey}`);
}

function buildCanonical(p: {
  appKey: string;
  timestamp: string;
  requestId: string;
  userId: string;
  tenantId: string;
  permissions: string;
}): string {
  return [p.appKey, p.timestamp, p.requestId, p.userId, p.tenantId, p.permissions].join('\n');
}

type Fields = {
  appKey?: string;
  timestamp?: string;
  requestId?: string;
  userId?: string;
  tenantId?: string;
  permissions?: string;
  roles?: string;
  confirmationId?: string;
  secret?: string;
  signature?: string;
};

function makeHeaders(f: Fields = {}): IncomingHttpHeaders {
  const timestamp = f.timestamp ?? FIXTURE.timestamp;
  const requestId = f.requestId ?? FIXTURE.requestId;
  const userId = f.userId ?? FIXTURE.userId;
  const tenantId = f.tenantId ?? FIXTURE.tenantId;
  const permissions = f.permissions ?? FIXTURE.permissions;
  const appKey = f.appKey ?? FIXTURE.appKey;
  const secret = f.secret ?? FIXTURE.appSecret;
  const canonical = buildCanonical({ appKey, timestamp, requestId, userId, tenantId, permissions });
  const signature = f.signature ?? hmacHex(secret, canonical);
  const headers: IncomingHttpHeaders = {
    'x-xingyu-tenant-id': tenantId,
    'x-xingyu-user-id': userId,
    'x-xingyu-permissions': permissions,
    'x-xingyu-roles': f.roles ?? '',
    'x-xingyu-request-id': requestId,
    'x-xingyu-timestamp': timestamp,
    'x-xingyu-signature': signature,
  };
  if (f.confirmationId !== undefined) {
    headers['x-xingyu-confirmation-id'] = f.confirmationId;
  }
  return headers;
}

const NOW = Number(FIXTURE.timestamp);
let savedBasePath: string | undefined;
let savedAppKeyEnv: string | undefined;

beforeEach(() => {
  savedBasePath = process.env.APP_BASE_PATH;
  savedAppKeyEnv = process.env.XINGYU_APP_KEY;
  process.env.APP_BASE_PATH = `/app/${FIXTURE.appKey}`;
  delete process.env.XINGYU_APP_KEY;
});

afterEach(() => {
  if (savedBasePath === undefined) delete process.env.APP_BASE_PATH;
  else process.env.APP_BASE_PATH = savedBasePath;
  if (savedAppKeyEnv === undefined) delete process.env.XINGYU_APP_KEY;
  else process.env.XINGYU_APP_KEY = savedAppKeyEnv;
});

function expectUnauthorized(
  headers: IncomingHttpHeaders,
  secret = FIXTURE.appSecret,
  nowMs = NOW,
): void {
  try {
    verifyGatewayHeaders(headers, secret, nowMs);
    throw new Error('expected UnauthorizedError');
  } catch (err) {
    expect(err).toBeInstanceOf(UnauthorizedError);
    expect((err as UnauthorizedError).status).toBe(401);
    expect((err as UnauthorizedError).code).toBe('unauthorized');
  }
}

describe('C2 §1 测试向量', () => {
  it('派生 appSecret 与签名与契约向量一致（key 用 64 字符 ASCII 字节）', () => {
    expect(FIXTURE.appSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(deriveAppSecret(FIXTURE.master, FIXTURE.appKey)).toBe(FIXTURE.appSecret);
    expect(
      buildCanonical({
        appKey: FIXTURE.appKey,
        timestamp: FIXTURE.timestamp,
        requestId: FIXTURE.requestId,
        userId: FIXTURE.userId,
        tenantId: FIXTURE.tenantId,
        permissions: FIXTURE.permissions,
      }),
    ).toBe(FIXTURE.canonical);
    expect(hmacHex(FIXTURE.appSecret, FIXTURE.canonical)).toBe(FIXTURE.signature);
  });

  it('正例：fixture 头验签通过并还原 UserContext', () => {
    const headers = makeHeaders({ signature: FIXTURE.signature });
    const ctx = verifyGatewayHeaders(headers, FIXTURE.appSecret, NOW);
    expect(ctx).toEqual({
      tenantId: FIXTURE.tenantId,
      userId: FIXTURE.userId,
      permissions: FIXTURE.permissions.split(','),
      roles: [],
      requestId: FIXTURE.requestId,
    });
  });

  it('时间窗 ±60s 边界：恰好 60s 通过，超过 1ms 401（前后双向）', () => {
    const headers = makeHeaders({ signature: FIXTURE.signature });
    expect(verifyGatewayHeaders(headers, FIXTURE.appSecret, NOW + 60_000).requestId).toBe(
      FIXTURE.requestId,
    );
    expect(verifyGatewayHeaders(headers, FIXTURE.appSecret, NOW - 60_000).requestId).toBe(
      FIXTURE.requestId,
    );
    expectUnauthorized(headers, FIXTURE.appSecret, NOW + 60_001);
    expectUnauthorized(headers, FIXTURE.appSecret, NOW - 60_001);
  });

  it('permissions 空串 → []；roles / confirmationId 原样解析；头名大小写不敏感', () => {
    const headers = makeHeaders({ permissions: '', roles: 'approver,employee' });
    headers['X-Xingyu-Confirmation-Id'] = '33333333-3333-4333-8333-333333333333';
    const titleCase: IncomingHttpHeaders = {
      'X-Xingyu-Tenant-Id': headers['x-xingyu-tenant-id'],
      'X-Xingyu-User-Id': headers['x-xingyu-user-id'],
      'X-Xingyu-Permissions': headers['x-xingyu-permissions'],
      'X-Xingyu-Roles': headers['x-xingyu-roles'],
      'X-Xingyu-Request-Id': headers['x-xingyu-request-id'],
      'X-Xingyu-Timestamp': headers['x-xingyu-timestamp'],
      'X-Xingyu-Signature': headers['x-xingyu-signature'],
      'X-Xingyu-Confirmation-Id': headers['X-Xingyu-Confirmation-Id'],
    };
    const ctx = verifyGatewayHeaders(titleCase, FIXTURE.appSecret, NOW);
    expect(ctx.permissions).toEqual([]);
    expect(ctx.roles).toEqual(['approver', 'employee']);
    expect(ctx.confirmationId).toBe('33333333-3333-4333-8333-333333333333');
  });

  it('显式 appKey 参数可覆盖环境变量', () => {
    process.env.APP_BASE_PATH = '/app/some-other-app';
    const headers = makeHeaders();
    expect(verifyGatewayHeaders(headers, FIXTURE.appSecret, NOW, FIXTURE.appKey).requestId).toBe(
      FIXTURE.requestId,
    );
    expectUnauthorized(headers, FIXTURE.appSecret, NOW);
  });
});

describe('C2 §1 反例：全部 401', () => {
  it('篡改签名参与任一字段（userId / tenantId / permissions / requestId / timestamp）', () => {
    expectUnauthorized(
      makeHeaders({ userId: '44444444-4444-4444-8444-444444444444', signature: FIXTURE.signature }),
    );
    expectUnauthorized(
      makeHeaders({ tenantId: '55555555-5555-4555-8555-555555555555', signature: FIXTURE.signature }),
    );
    expectUnauthorized(makeHeaders({ permissions: 'trip.request.create', signature: FIXTURE.signature }));
    expectUnauthorized(makeHeaders({ requestId: 'req-0002', signature: FIXTURE.signature }));
    // timestamp 改成窗口内但仍与签名不一致
    expectUnauthorized(
      makeHeaders({ timestamp: String(NOW + 1), signature: FIXTURE.signature }),
    );
  });

  it('超窗 / 非法 timestamp', () => {
    expectUnauthorized(makeHeaders(), FIXTURE.appSecret, NOW + 61_000);
    expectUnauthorized(makeHeaders(), FIXTURE.appSecret, NOW - 61_000);
    expectUnauthorized(makeHeaders({ timestamp: 'not-a-number' }));
    expectUnauthorized(makeHeaders({ timestamp: `${NOW}.0` }));
  });

  it('缺头：signature / timestamp / tenant / user / request-id / permissions', () => {
    for (const name of [
      'x-xingyu-signature',
      'x-xingyu-timestamp',
      'x-xingyu-tenant-id',
      'x-xingyu-user-id',
      'x-xingyu-request-id',
      'x-xingyu-permissions',
    ]) {
      const headers = makeHeaders();
      delete headers[name];
      expectUnauthorized(headers);
    }
  });

  it('大小写 hex 混用 / 非法签名格式', () => {
    const signature = hmacHex(FIXTURE.appSecret, buildCanonical({
      appKey: FIXTURE.appKey,
      timestamp: FIXTURE.timestamp,
      requestId: FIXTURE.requestId,
      userId: FIXTURE.userId,
      tenantId: FIXTURE.tenantId,
      permissions: FIXTURE.permissions,
    }));
    const upper = signature.replace(/[a-f]/, (c) => c.toUpperCase());
    expect(upper).not.toBe(signature);
    expectUnauthorized(makeHeaders({ signature: upper }));
    expectUnauthorized(makeHeaders({ signature: signature.slice(0, 63) }));
    expectUnauthorized(makeHeaders({ signature: `${signature.slice(0, 63)}g` }));
  });

  it('他应用派生密钥签的头 / canonical 首行不是自身 appKey', () => {
    const otherSecret = deriveAppSecret(FIXTURE.master, 'other-app');
    // 用他应用密钥签（canonical 仍是 trip-request）→ 401
    expectUnauthorized(makeHeaders({ secret: otherSecret }));
    // canonical 首行是 other-app，但用自身 appSecret 签 → 401（跨应用重放）
    expectUnauthorized(makeHeaders({ appKey: 'other-app' }));
  });

  it('把 appSecret 按 hex 解码当 HMAC key → 401', () => {
    const canonical = buildCanonical({
      appKey: FIXTURE.appKey,
      timestamp: FIXTURE.timestamp,
      requestId: FIXTURE.requestId,
      userId: FIXTURE.userId,
      tenantId: FIXTURE.tenantId,
      permissions: FIXTURE.permissions,
    });
    const hexDecodedKeySig = createHmac('sha256', Buffer.from(FIXTURE.appSecret, 'hex'))
      .update(canonical, 'utf8')
      .digest('hex');
    expect(hexDecodedKeySig).not.toBe(FIXTURE.signature);
    expectUnauthorized(makeHeaders({ signature: hexDecodedKeySig }));
  });

  it('自身 appKey 未配置 / 非法 tenant、user id → 401（fail-closed）', () => {
    delete process.env.APP_BASE_PATH;
    delete process.env.XINGYU_APP_KEY;
    const savedAppKey2 = process.env.APP_KEY;
    delete process.env.APP_KEY;
    try {
      expectUnauthorized(makeHeaders());
    } finally {
      if (savedAppKey2 !== undefined) process.env.APP_KEY = savedAppKey2;
    }
    expectUnauthorized(makeHeaders({ tenantId: 'not-a-uuid' }));
    expectUnauthorized(makeHeaders({ userId: '' }));
    expectUnauthorized(makeHeaders({ requestId: '' }));
  });
});
