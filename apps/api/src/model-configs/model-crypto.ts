import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const MODEL_CONFIG_CIPHER_VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** 解析 32 字节加密密钥：64 位 hex 或 base64；缺失/非法返回 null（不抛错，服务启动不受影响）。 */
export function parseModelConfigSecret(raw: string | undefined = process.env.MODEL_CONFIG_SECRET): Buffer | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, 'hex');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length !== 32) return null;
  // 拒绝非法填充导致截断的 base64
  if (decoded.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, '')) return null;
  return decoded;
}

/** AES-256-GCM 加密：12 字节随机 IV，输出 v1:<iv_b64url>:<tag_b64url>:<ct_b64url>。 */
export function encryptApiKey(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    MODEL_CONFIG_CIPHER_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ct.toString('base64url'),
  ].join(':');
}

export function decryptApiKey(ciphertext: string, key: Buffer): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== MODEL_CONFIG_CIPHER_VERSION) {
    throw new Error('unsupported model config ciphertext');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const ct = Buffer.from(parts[3], 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error('invalid model config ciphertext');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

/** key 明文末 4 位；无 key 或长度 < 4 返回 null。 */
export function apiKeyLast4(plaintext: string | null): string | null {
  if (plaintext === null || plaintext.length < 4) return null;
  return plaintext.slice(-4);
}
