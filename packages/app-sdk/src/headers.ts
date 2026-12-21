import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders, UserContext } from './types';

/** 验签失败（应用网关层映射为 401 { ok:false, code:"unauthorized" }）。 */
export class UnauthorizedError extends Error {
  readonly status = 401 as const;
  readonly code = 'unauthorized' as const;
  constructor(message = 'unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIG_RE = /^[0-9a-f]{64}$/;
const TS_RE = /^\d{1,16}$/;
const WINDOW_MS = 60_000;

/** 读头时大小写不敏感（Node IncomingHttpHeaders 通常已小写，测试/代理可能混用）。 */
function getHeader(headers: IncomingHttpHeaders, name: string): string | undefined {
  if (!headers) return undefined;
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== lower) continue;
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.join(',');
    return undefined;
  }
  return undefined;
}

/**
 * 自身 appKey：部署契约注入 `APP_BASE_PATH=/app/<appKey>`；测试/本地可用显式参数或环境变量覆盖。
 * 取不到时 fail-closed（无法校验 canonical 首行 == 自身 appKey）。
 */
function resolveOwnAppKey(explicit?: string): string | undefined {
  if (explicit && explicit.trim()) return explicit.trim();
  const basePath = process.env.APP_BASE_PATH?.trim();
  const match = basePath?.match(/^\/app\/([a-z0-9][a-z0-9-]*)\/*$/);
  if (match) return match[1];
  return process.env.XINGYU_APP_KEY?.trim() || process.env.APP_KEY?.trim() || undefined;
}

function canonicalString(parts: {
  appKey: string;
  timestamp: string;
  requestId: string;
  userId: string;
  tenantId: string;
  permissions: string;
}): string {
  return [
    parts.appKey,
    parts.timestamp,
    parts.requestId,
    parts.userId,
    parts.tenantId,
    parts.permissions,
  ].join('\n');
}

function parseList(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(',').filter((item) => item.length > 0);
}

/**
 * 校验 C2 §1 网关签名头。
 * - canonical = `<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>`
 * - appSecret 为 64 字符 hex 字符串，但作 HMAC key 时直接用其 ASCII 字节（不 hex 解码）
 * - ±60s 时间窗；大小写 hex 必须严格小写；canonical 首行必须是自身 appKey
 *
 * 注：C2 冻结签名没有 appKey 入参，但要求校验首行 == 自身 appKey；这里默认从
 * APP_BASE_PATH=/app/<appKey> 解析，并保留可选第 4 参供测试/显式注入。
 */
export function verifyGatewayHeaders(
  headers: IncomingHttpHeaders,
  secret: string,
  nowMs: number = Date.now(),
  appKey?: string,
): UserContext {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new UnauthorizedError('missing gateway secret');
  }
  const ownAppKey = resolveOwnAppKey(appKey);
  if (!ownAppKey) {
    throw new UnauthorizedError('own appKey not configured');
  }

  const tenantId = getHeader(headers, 'x-xingyu-tenant-id');
  const userId = getHeader(headers, 'x-xingyu-user-id');
  const requestId = getHeader(headers, 'x-xingyu-request-id');
  const timestamp = getHeader(headers, 'x-xingyu-timestamp');
  const permissionsHeader = getHeader(headers, 'x-xingyu-permissions');
  const signature = getHeader(headers, 'x-xingyu-signature');

  if (
    tenantId === undefined ||
    userId === undefined ||
    requestId === undefined ||
    timestamp === undefined ||
    permissionsHeader === undefined ||
    signature === undefined
  ) {
    throw new UnauthorizedError('missing required gateway headers');
  }
  if (!TS_RE.test(timestamp)) throw new UnauthorizedError('invalid timestamp');
  const ts = Number(timestamp);
  if (!Number.isSafeInteger(ts) || Math.abs(nowMs - ts) > WINDOW_MS) {
    throw new UnauthorizedError('timestamp out of window');
  }
  if (!UUID_RE.test(tenantId) || !UUID_RE.test(userId)) {
    throw new UnauthorizedError('invalid tenant or user id');
  }
  if (requestId.length === 0) throw new UnauthorizedError('invalid request id');
  if (!SIG_RE.test(signature)) throw new UnauthorizedError('invalid signature format');

  const canonical = canonicalString({
    appKey: ownAppKey,
    timestamp,
    requestId,
    userId,
    tenantId,
    permissions: permissionsHeader,
  });
  const expected = createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(canonical, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    throw new UnauthorizedError('invalid signature');
  }

  const confirmationIdRaw = getHeader(headers, 'x-xingyu-confirmation-id');
  const confirmationId = confirmationIdRaw && confirmationIdRaw.length > 0 ? confirmationIdRaw : undefined;

  return {
    tenantId,
    userId,
    permissions: parseList(permissionsHeader),
    roles: parseList(getHeader(headers, 'x-xingyu-roles')),
    requestId,
    ...(confirmationId ? { confirmationId } : {}),
  };
}
