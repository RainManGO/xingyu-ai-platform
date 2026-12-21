import { z } from 'zod';
import { ApiError } from './errors/api-error';

/** C7 §3 游标分页：(created_at, id) base64url；limit 1–100 默认 20。 */
export interface PageCursor {
  createdAt: string;
  id: string;
}

export interface PageQuery {
  limit: number;
  cursor: PageCursor | null;
}

const uuid = z.string().uuid();

export function parseLimit(raw: unknown): number {
  if (raw === undefined || raw === '') return 20;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 100) {
    throw new ApiError('validation_failed', 'limit 须为 1–100 的整数', [
      { field: 'limit', code: 'invalid', message: 'limit 须为 1–100 的整数' },
    ]);
  }
  return n;
}

export function encodeCursor(createdAt: Date | string, id: string): string {
  const iso = typeof createdAt === 'string' ? createdAt : createdAt.toISOString();
  return Buffer.from(JSON.stringify({ c: iso, i: id }), 'utf8').toString('base64url');
}

export function decodeCursor(raw: unknown): PageCursor | null {
  if (raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new ApiError('validation_failed', 'cursor 无效', [
      { field: 'cursor', code: 'format', message: 'cursor 无效' },
    ]);
  }
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { c?: unknown; i?: unknown };
    if (typeof parsed.c !== 'string' || !uuid.safeParse(parsed.i).success) {
      throw new Error('bad cursor');
    }
    const date = new Date(parsed.c);
    if (Number.isNaN(date.getTime())) throw new Error('bad cursor date');
    // 保留上游传入的时间戳精度（微秒），避免同毫秒行翻页遗漏；SQL 参数化 ::timestamptz 解析。
    return { createdAt: parsed.c, id: parsed.i as string };
  } catch {
    throw new ApiError('validation_failed', 'cursor 无效', [
      { field: 'cursor', code: 'format', message: 'cursor 无效' },
    ]);
  }
}

export function parsePageQuery(query: { limit?: unknown; cursor?: unknown }): PageQuery {
  return { limit: parseLimit(query.limit), cursor: decodeCursor(query.cursor) };
}
