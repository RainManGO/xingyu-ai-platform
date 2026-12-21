import { randomUUID } from 'node:crypto';

const REQUEST_ID_HEADER = 'x-request-id';
const INCOMING_REQUEST_ID_HEADER = 'x-xingyu-request-id';
const requestIds = new WeakMap<object, string>();

// 结构化类型：不依赖 fastify 的具体版本（platform-fastify 与直接依赖可能解析到不同版本）。
type ReqLike = { headers: Record<string, string | string[] | undefined> };
type ReplyLike = { header: (key: string, value: string) => unknown };

/**
 * 请求 ID 中间件：优先沿用网关签发的 X-Xingyu-Request-Id，
 * 否则用入站 X-Request-Id，最后 fallback 生成 req-<uuid>；回写响应头 X-Request-Id。
 * C6 §2：网关生成 requestId，应用继承并记录（RFC7807 与响应头一致，C7 §1）。
 */
export function requestIdMiddleware(req: ReqLike, reply: ReplyLike, done: () => void): void {
  const incoming =
    req.headers[INCOMING_REQUEST_ID_HEADER] ?? req.headers[REQUEST_ID_HEADER] ?? `req-${randomUUID()}`;
  const requestId = Array.isArray(incoming) ? (incoming[0] ?? `req-${randomUUID()}`) : incoming;
  requestIds.set(req, requestId);
  void reply.header('X-Request-Id', requestId);
  done();
}

export function requestIdOf(req: object): string {
  return requestIds.get(req) ?? 'req-unknown';
}
