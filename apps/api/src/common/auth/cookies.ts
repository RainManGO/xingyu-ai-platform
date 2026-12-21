import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'xingyu_session';
export const CSRF_COOKIE = 'xingyu_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    let value = part.slice(idx + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function isSecureCookie(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';
}

function formatCookie(name: string, value: string, maxAgeSeconds: number, httpOnly: boolean): string {
  const attrs = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`];
  if (httpOnly) attrs.push('HttpOnly');
  if (isSecureCookie()) attrs.push('Secure');
  return attrs.join('; ');
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  return formatCookie(SESSION_COOKIE, token, maxAgeSeconds, true);
}

export function csrfCookie(csrfToken: string, maxAgeSeconds: number): string {
  return formatCookie(CSRF_COOKIE, csrfToken, maxAgeSeconds, false);
}

export function clearAuthCookies(): string[] {
  return [formatCookie(SESSION_COOKIE, '', 0, true), formatCookie(CSRF_COOKIE, '', 0, false)];
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}
