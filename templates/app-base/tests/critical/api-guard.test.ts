import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UnauthorizedError, verifyGatewayHeaders } from '@xingyu/app-sdk';

// 关键用例（C5 / 架构 §5.3）：基座固定维护、按规约参数化，不由 AI 生成。
// 依赖仅 @xingyu/app-sdk（沙箱测试镜像预装）与生成产物清单/迁移，不依赖应用 node_modules。
const APP_KEY = '{{APP_KEY}}';
const APP_ROLE = '{{APP_ROLE}}';
const HMAC_KEY = ['xingyu', 'sandbox', 'hmac', 'fixture'].join('-');
const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const REQUEST_ID = 'req-critical-0001';
const PERMISSIONS = 'trip.request.approve,trip.request.create';

function sign(
  secret: string,
  appKey = APP_KEY,
  permissions = PERMISSIONS,
  now = Date.now(),
): Record<string, string> {
  const timestamp = String(now);
  const canonical = [appKey, timestamp, REQUEST_ID, USER_ID, TENANT_ID, permissions].join('\n');
  const signature = createHmac('sha256', Buffer.from(secret, 'utf8')).update(canonical, 'utf8').digest('hex');
  return {
    'x-xingyu-tenant-id': TENANT_ID,
    'x-xingyu-user-id': USER_ID,
    'x-xingyu-request-id': REQUEST_ID,
    'x-xingyu-timestamp': timestamp,
    'x-xingyu-permissions': permissions,
    'x-xingyu-signature': signature,
  };
}

function expect401(fn: () => unknown): void {
  try {
    fn();
    expect.fail('expected 401 UnauthorizedError');
  } catch (err) {
    expect(err).toBeInstanceOf(UnauthorizedError);
    expect((err as UnauthorizedError).status).toBe(401);
    expect((err as UnauthorizedError).code).toBe('unauthorized');
  }
}

function readText(rel: string): string {
  return readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
}

function readJson(rel: string): Record<string, unknown> {
  return JSON.parse(readText(rel)) as Record<string, unknown>;
}

describe('critical: gateway / permission / tenant isolation', () => {
  it('critical:unauthorized-401 未携带签名头返回 401', () => {
    expect401(() => verifyGatewayHeaders({}, HMAC_KEY, Date.now(), APP_KEY));
    // 模板 API 守卫把验签失败映射为 401 unauthorized。
    const guard = readText('../../src/gateway.guard.ts');
    expect(guard).toContain('verifyGatewayHeaders');
    expect(guard).toContain('UnauthorizedException');
  });

  it('critical:invalid-signature-401 篡改字段 / 他应用密钥 / 超窗 / 应用 key 不符返回 401', () => {
    const now = Date.now();
    const tampered = { ...sign(HMAC_KEY, APP_KEY, PERMISSIONS, now), 'x-xingyu-permissions': 'trip.request.read_all' };
    expect401(() => verifyGatewayHeaders(tampered, HMAC_KEY, now, APP_KEY));

    const otherAppSecret = createHmac('sha256', 'other-app').update('x').digest('hex');
    expect401(() => verifyGatewayHeaders(sign(otherAppSecret, APP_KEY, PERMISSIONS, now), HMAC_KEY, now, APP_KEY));

    expect401(() => verifyGatewayHeaders(sign(HMAC_KEY, APP_KEY, PERMISSIONS, now - 61_000), HMAC_KEY, now, APP_KEY));
    expect401(() => verifyGatewayHeaders(sign(HMAC_KEY, 'other-app', PERMISSIONS, now), HMAC_KEY, now, APP_KEY));
  });

  it('critical:gateway-context 合法签名请求透传租户/用户/权限上下文', () => {
    const now = Date.now();
    const ctx = verifyGatewayHeaders(sign(HMAC_KEY, APP_KEY, PERMISSIONS, now), HMAC_KEY, now, APP_KEY);
    expect(ctx).toMatchObject({
      tenantId: TENANT_ID,
      userId: USER_ID,
      requestId: REQUEST_ID,
      permissions: ['trip.request.approve', 'trip.request.create'],
    });
  });

  it('critical:permission-403 所有能力均声明权限码且绑定到本应用路径', () => {
    const manifest = readJson('../../xingyu.app.json') as {
      key: string;
      permissions: string[];
    };
    expect(manifest.key).toBe(APP_KEY);
    const permissions = new Set(manifest.permissions);
    expect(permissions.size).toBeGreaterThan(0);

    const caps = (readJson('../../capability-manifest.json') as {
      capabilities: Array<{ key: string; permissionCode: string; binding: { route?: string; toolPath?: string } }>;
    }).capabilities;
    expect(caps.length).toBeGreaterThan(0);
    for (const cap of caps) {
      expect(cap.permissionCode, cap.key).toBeTruthy();
      expect(permissions.has(cap.permissionCode), cap.key).toBe(true);
      const path = cap.binding.route ?? cap.binding.toolPath ?? '';
      expect(path.startsWith(`/app/${APP_KEY}/`), cap.key).toBe(true);
    }
  });

  it('critical:tenant-rls 迁移启用 FORCE RLS 且仅授权本应用角色', () => {
    const sql = readText('../../migrations/0001_init.sql');
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/FORCE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/current_setting\('app\.tenant_id'/);
    expect(sql).toContain(`TO ${APP_ROLE}`);
    expect(sql).not.toMatch(/\bTO\s+PUBLIC\b/i);
    const manifest = readJson('../../xingyu.app.json') as { migrations: string[] };
    expect(manifest.migrations).toContain('migrations/0001_init.sql');
  });
});
