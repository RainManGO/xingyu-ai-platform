const SENSITIVE_KEY_RE =
  /(password|passwd|pwd|secret|token|api[_-]?key|credential|authorization|cookie|signature|hmac)/i;

export const REDACTED = '[REDACTED]';

/** 脱敏敏感字段（口令/密钥/token/hash）；保留非敏感业务字段。 */
export function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = REDACTED;
      } else if (typeof child === 'string') {
        out[key] = scrubTextSecrets(child);
      } else {
        out[key] = redactValue(child);
      }
    }
    return out;
  }
  if (typeof value === 'string') return scrubTextSecrets(value);
  return value;
}

/** 文本脱敏：连接串口令、Bearer、key=value 形式密钥/口令/连接串。 */
export function scrubTextSecrets(text: string): string {
  return text
    .replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)([^@\s]+)(@)/gi, `$1${REDACTED}$3`)
    .replace(/(\bBearer\s+)[A-Za-z0-9._~+/=-]+/gi, `$1${REDACTED}`)
    .replace(
      /(\b[A-Za-z0-9_]*(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|APIKEY|DATABASE_URL|COOKIE_SECRET)[A-Za-z0-9_]*\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      `$1${REDACTED}`,
    )
    .replace(
      /(["']?(?:password|passwd|pwd|secret|token|api[_-]?key|db_password)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      `$1${REDACTED}`,
    );
}

export function scrubLogText(text: string, dbPassword?: string | null): string {
  let out = text;
  if (dbPassword && dbPassword.length > 0) {
    out = out.split(dbPassword).join(REDACTED);
  }
  return scrubTextSecrets(out);
}
