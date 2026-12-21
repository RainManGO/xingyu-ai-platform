import { describe, expect, it } from 'vitest';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../src/common/auth/password';
import { parseCookieHeader, safeEqual, sessionCookie, csrfCookie } from '../src/common/auth/cookies';
import { decodeCursor, encodeCursor, parseLimit } from '../src/common/pagination';
import { parseMultipart } from '../src/files/multipart';
import { FilesService, sanitizeFileName } from '../src/files/files.service';
import { ApiError } from '../src/common/errors/api-error';

describe('auth 基础原语', () => {
  it('scrypt 口令哈希：同口令不同盐、校验正确/错误', () => {
    const a = hashPassword('Secr3t-pass!');
    const b = hashPassword('Secr3t-pass!');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(verifyPassword('Secr3t-pass!', a)).toBe(true);
    expect(verifyPassword('wrong', a)).toBe(false);
    expect(verifyPassword('anything', DUMMY_PASSWORD_HASH)).toBe(false);
    expect(verifyPassword('x', null)).toBe(false);
    expect(verifyPassword('x', 'not-a-hash')).toBe(false);
  });

  it('Cookie 解析与属性（HttpOnly session / 可读 csrf）', () => {
    expect(parseCookieHeader('a=1; xingyu_session=abc.def; xingyu_csrf=x%20y')).toEqual({
      a: '1',
      xingyu_session: 'abc.def',
      xingyu_csrf: 'x y',
    });
    const s = sessionCookie('tok', 3600);
    expect(s).toContain('xingyu_session=tok');
    expect(s).toContain('HttpOnly');
    expect(s).toContain('SameSite=Lax');
    expect(s).toContain('Path=/');
    expect(csrfCookie('c', 3600)).not.toContain('HttpOnly');
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
  });
});

describe('游标分页', () => {
  it('encode/decode 往返并拒绝非法游标/limit', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const cur = decodeCursor(encodeCursor(new Date('2026-12-21T00:00:00.000Z'), id));
    expect(cur).toEqual({ createdAt: '2026-12-21T00:00:00.000Z', id });
    expect(decodeCursor(undefined)).toBeNull();
    expect(() => decodeCursor('not-base64!!')).toThrow();
    expect(parseLimit(undefined)).toBe(20);
    expect(parseLimit('100')).toBe(100);
    expect(() => parseLimit('0')).toThrow();
    expect(() => parseLimit('101')).toThrow();
    expect(() => parseLimit('abc')).toThrow();
  });
});

describe('multipart 解析与文件名净化', () => {
  it('解析字段与二进制文件', () => {
    const boundary = '----xingyuTestBoundary';
    const fileBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x00, 0xff]);
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="refType"\r\n\r\ndev_session\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`),
      fileBytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const parts = parseMultipart(body, `multipart/form-data; boundary=${boundary}`);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ name: 'refType', filename: null });
    expect(parts[0].data.toString('utf8')).toBe('dev_session');
    expect(parts[1]).toMatchObject({ name: 'file', filename: 'a.png', contentType: 'image/png' });
    expect(parts[1].data.equals(fileBytes)).toBe(true);
    expect(() => parseMultipart(Buffer.from('x'), 'multipart/form-data')).toThrow();
  });

  it('文件名拒绝路径穿越与控制字符被去除', () => {
    expect(sanitizeFileName(' 报告.pdf ')).toBe('报告.pdf');
    expect(sanitizeFileName('a\u0000b\n.pdf')).toBe('ab.pdf');
    expect(() => sanitizeFileName('../evil.png')).toThrow();
    expect(() => sanitizeFileName('dir/a.png')).toThrow();
    expect(() => sanitizeFileName('a\\b.png')).toThrow();
    expect(() => sanitizeFileName('a'.repeat(256))).toThrow();
    expect(() => sanitizeFileName('   ')).toThrow();
  });
});

describe('files trip_request 写权限口径（M-2 / M-3）', () => {
  const TENANT = '11111111-1111-4111-8111-111111111111';
  const USER = '22222222-2222-4222-8222-222222222222';
  const REF = '33333333-3333-4333-8333-333333333333';
  const FILE_ID = '44444444-4444-4444-8444-444444444444';
  const ROOT_ID = '55555555-5555-4555-8555-555555555555';
  const row = {
    id: FILE_ID,
    tenant_id: TENANT,
    root_id: ROOT_ID,
    storage_key: `${ROOT_ID}/1`,
    storage_backend: 'local',
    name: 'a.png',
    mime: 'image/png',
    size: 4,
    version: 1,
    parent_file_id: null,
    ref_type: 'trip_request',
    ref_id: REF,
    uploaded_by: USER,
    status: 'active',
    created_at: new Date('2026-12-21T00:00:00.000Z'),
    deleted_at: null,
  };
  const auth = {
    sessionId: 's',
    tenantId: TENANT,
    userId: USER,
    email: null,
    displayName: null,
    roles: [],
    permissions: ['trip.request.read_all'],
    csrfToken: 'c',
    expiresAt: new Date(),
  };

  function makeService(): FilesService {
    const client = {
      query: async (sql: string) => {
        if (sql.includes('FROM file_objects WHERE id = $1')) return { rows: [row], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      },
    };
    const db = { withUserContext: async (_auth: unknown, fn: (c: unknown) => Promise<unknown>) => fn(client) };
    const storage = {
      backend: 'local',
      put: async () => undefined,
      delete: async () => undefined,
      pathFor: () => '/tmp/unused',
      getStream: () => {
        throw new Error('unused');
      },
    };
    return new FilesService(db as never, storage as never);
  }

  it('read_all 只读权限不可上传或改名 trip_request 附件（写操作仅 trip.request.create）', async () => {
    const boundary = '----xingyuPerm';
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="refType"\r\n\r\ntrip_request\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="refId"\r\n\r\n${REF}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`),
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const service = makeService();
    await expect(
      service.upload(auth, body, `multipart/form-data; boundary=${boundary}`),
    ).rejects.toMatchObject({ code: 'forbidden' satisfies ApiError['code'] });
    await expect(service.rename(auth, FILE_ID, { name: 'b.png' })).rejects.toMatchObject({
      code: 'forbidden' satisfies ApiError['code'],
    });
  });
});
