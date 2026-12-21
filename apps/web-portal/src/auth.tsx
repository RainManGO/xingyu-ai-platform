import * as React from 'react';
import { Alert, Button, NoAccess, hasBusinessPermission, hasDevPermission } from '@xingyu/ui';
import type { MeResponse } from '@xingyu/api-types';
import { apiFetch, logout } from './api/client';

/** 运行端鉴权状态：/login 自身不触发跳转（由 LoginPage 处理 401 显示表单）。 */
interface AuthValue {
  me: MeResponse | null;
  permissions: string[];
  loading: boolean;
  reload: () => void;
}

const AuthContext = React.createContext<AuthValue>({ me: null, permissions: [], loading: true, reload: () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = React.useState<MeResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    if (location.pathname === '/login') {
      setLoading(false);
      return;
    }
    apiFetch<MeResponse>('/api/v1/me')
      .then((data) => { if (active) setMe(data); })
      .catch(() => { if (active) setMe(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [nonce]);

  const value = React.useMemo<AuthValue>(
    () => ({ me, permissions: me?.permissions ?? [], loading, reload: () => setNonce((n) => n + 1) }),
    [me, loading],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  return React.useContext(AuthContext);
}

/** /portal/* 守卫（Q-01）：需任一业务权限；无权限显示 NoAccess + 返回开发端/退出登录，不 404。 */
export function RequireBusinessPermission({ children }: { children: React.ReactNode }) {
  const { permissions, loading, me } = useAuth();
  if (loading) return <div className="p-8 text-sm text-muted-foreground" aria-busy="true">加载中…</div>;
  if (!me || permissions.length === 0) {
    return (
      <Alert tone="warning" title="登录状态不可用">
        <Button variant="outline" size="sm" onClick={() => location.assign('/login')}>前往登录</Button>
      </Alert>
    );
  }
  if (!hasBusinessPermission(permissions)) {
    const hasDev = hasDevPermission(permissions);
    return (
      <NoAccess
        description="当前账号没有运行端门户权限。"
        backHref={hasDev ? '/dev/' : undefined}
        backLabel="返回开发工作台"
      >
        {!hasDev && <Button variant="ghost" onClick={() => { void logout(); }}>退出登录</Button>}
      </NoAccess>
    );
  }
  return <>{children}</>;
}
