import * as React from 'react';
import { Alert, NoAccess } from '@xingyu/ui';
import { apiFetch } from './api/client';
import type { MeResponse } from '@xingyu/api-types';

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
    // /login 由 web-portal 承载，本应用路由不会再命中；但直接挂载时也不跳转。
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

/** 开发端路由守卫：任一 dev.* 权限才可进；仅业务权限显示返回门户入口。 */
export function RequireDevPermission({ children }: { children: React.ReactNode }) {
  const { permissions, loading, me } = useAuth();
  if (loading) return <div className="p-8 text-sm text-muted-foreground">加载中…</div>;
  if (!me || permissions.length === 0) {
    return <Alert tone="warning" title="登录状态不可用">请返回登录页重新登录。</Alert>;
  }
  if (!permissions.some((p) => p.startsWith('dev.'))) {
    const hasBusiness = permissions.some((p) => !p.startsWith('dev.') && !p.startsWith('app.') && !p.startsWith('platform.'));
    return (
      <NoAccess
        description="当前账号没有开发工作台权限。"
        backHref={hasBusiness ? '/portal/' : undefined}
        backLabel="返回门户"
      />
    );
  }
  return <>{children}</>;
}
