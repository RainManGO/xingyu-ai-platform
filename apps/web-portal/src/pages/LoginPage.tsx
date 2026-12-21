import * as React from 'react';
import { Alert, Button, Card } from '@xingyu/ui';
import { resolveLanding } from '@xingyu/ui';
import type { MeResponse } from '@xingyu/api-types';
import { apiFetch, ApiError } from '../api/client';

function nextParam(): string | undefined {
  return new URLSearchParams(location.search).get('next') ?? undefined;
}

/**
 * 单一登录页（URL 为根路径 /login，不在 /portal 前缀下）。
 * 加载时 GET /me：401 → 显示表单；已登录 → 按 D-A 直接落地。
 */
export function LoginPage() {
  const [checking, setChecking] = React.useState(true);
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const expired = new URLSearchParams(location.search).get('expired') === '1';

  const land = React.useCallback((permissions: string[]) => {
    location.assign(resolveLanding(permissions, nextParam()));
  }, []);

  React.useEffect(() => {
    let active = true;
    apiFetch<MeResponse>('/api/v1/me')
      .then((me) => { if (active) land(me.permissions); })
      .catch(() => { if (active) setChecking(false); }) // 401 显示表单（apiFetch 在 /login 页不跳转）
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [land]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      // TODO: POST /api/v1/auth/login 契约未定稿；字段沿用 username/password 占位。
      await apiFetch('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      const me = await apiFetch<MeResponse>('/api/v1/me');
      land(me.permissions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败，请重试');
      setSubmitting(false);
    }
  }

  if (checking) return <div className="p-8 text-sm text-muted-foreground">正在检查登录状态…</div>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm space-y-5 p-6">
        <div>
          <h1 className="text-lg font-semibold">登录星宇AI 开发平台</h1>
          <p className="mt-1 text-sm text-muted-foreground">使用平台账号继续</p>
        </div>
        {expired && <Alert tone="warning" title="登录状态已过期，请重新登录" />}
        {error && <Alert tone="danger">{error}</Alert>}
        <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-1 text-sm">
            <span>用户名</span>
            <input
              className="w-full rounded-md border border-input bg-background px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>密码</span>
            <input
              type="password"
              className="w-full rounded-md border border-input bg-background px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? '登录中…' : '登录'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
