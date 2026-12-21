/** 进程内每用户滑动窗口限流（与登录限流同风格；按 env 阈值可调）。 */
export const RATE_LIMIT_WINDOW_MS = 60_000;

export function rateLimitFromEnv(name: string, fallback: number, env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: () => number,
    private readonly windowMs: number = RATE_LIMIT_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {}

  allow(key: string): boolean {
    const now = this.now();
    const cutoff = now - this.windowMs;
    let hits = this.hits.get(key);
    if (!hits) {
      hits = [];
      this.hits.set(key, hits);
    } else {
      const firstAlive = hits.findIndex((at) => at > cutoff);
      if (firstAlive > 0) hits.splice(0, firstAlive);
      else if (firstAlive === -1) hits.length = 0;
    }
    if (hits.length >= this.limit()) return false;
    hits.push(now);
    return true;
  }
}
