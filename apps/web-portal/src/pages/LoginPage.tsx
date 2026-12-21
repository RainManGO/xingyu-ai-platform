import * as React from 'react';
import { Alert, Button, Card } from '@xingyu/ui';
import { resolveLanding } from '@xingyu/ui';
import type { LoginRequest, MeResponse } from '@xingyu/api-types';
import { apiFetch, ApiError } from '../api/client';

const SERVICE_UNAVAILABLE = '服务暂不可用，请稍后重试';

function nextParam(): string | undefined {
  return new URLSearchParams(location.search).get('next') ?? undefined;
}

/**
 * 单一登录页（URL 为根路径 /login，不在 /portal 前缀下）。
 * 加载时 GET /me：401 → 显示表单；已登录 → 按 D-A 直接落地（不显示表单）。
 */
export function LoginPage() {
  const [checking, setChecking] = React.useState(true);
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [unavailable, setUnavailable] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const expired = new URLSearchParams(location.search).get('expired') === '1';

  const land = React.useCallback((permissions: string[]) => {
    location.assign(resolveLanding(permissions, nextParam()));
  }, []);

  React.useEffect(() => {
    let active = true;
    apiFetch<MeResponse>('/api/v1/me')
      .then((me) => { if (active) land(me.permissions); })
      .catch((err: unknown) => {
        if (!active) return;
        // 401（ApiError unauthorized）→ 未登录显示表单；其他失败（网络/5xx）→ 提示服务暂不可用。
        if (!(err instanceof ApiError) || err.code !== 'unauthorized') setUnavailable(true);
        setChecking(false);
      });
    return () => { active = false; };
  }, [land]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setUnavailable(false);
    try {
      const body: LoginRequest = { username, password };
      await apiFetch('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      const me = await apiFetch<MeResponse>('/api/v1/me');
      land(me.permissions);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.code === 'unauthorized' ? '账号或密码错误，请重试' : err.message);
      } else {
        setUnavailable(true);
        setError(SERVICE_UNAVAILABLE);
      }
      setSubmitting(false);
    }
  }

  if (checking) return <div className="p-8 text-sm text-muted-foreground">正在检查登录状态…</div>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm space-y-5 p-6">
        <div>
          <h1 className="text-lg font-semibold">星宇AI 开发平台</h1>
          <p className="mt-1 text-sm text-muted-foreground">使用平台账号继续</p>
        </div>
        {expired && <Alert tone="warning" title="登录状态已过期，请重新登录" />}
        {unavailable && <Alert tone="warning" title={SERVICE_UNAVAILABLE} />}
        {error && <Alert tone="danger">{error}</Alert>}
        <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-1 text-sm">
            <span>账号</span>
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
            <span className="flex items-center gap-2">
              <input
                type={showPassword ? 'text' : 'password'}
                className="w-full rounded-md border border-input bg-background px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? '隐藏' : '显示'}
              </Button>
            </span>
          </label>
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? '登录中…' : '登录'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
