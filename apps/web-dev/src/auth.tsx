import * as React from 'react';
import { Button, NoAccess, hasDevPermission, hasBusinessPermission } from '@xingyu/ui';
import { apiFetch, logout } from './api/client';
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

/** 开发端路由守卫：任一 dev.* 权限才可进；无权限显示 NoAccess + 返回门户/退出登录。 */
export function RequireDevPermission({ children }: { children: React.ReactNode }) {
  const { permissions, loading, me } = useAuth();
  if (loading) return <div className="p-8 text-sm text-muted-foreground" aria-busy="true">加载中…</div>;
  if (!me || permissions.length === 0) {
    return (
      <NoAccess title="登录状态不可用" description="请重新登录后访问开发工作台。">
        <Button variant="outline" onClick={() => location.assign('/login')}>重新登录</Button>
      </NoAccess>
    );
  }
  if (!hasDevPermission(permissions)) {
    const hasBusiness = hasBusinessPermission(permissions);
    return (
      <NoAccess
        description="当前账号没有开发工作台权限。"
        backHref={hasBusiness ? '/portal/' : undefined}
        backLabel="返回门户"
      >
        {!hasBusiness && (
          <Button variant="ghost" onClick={() => { void logout(); }}>退出登录</Button>
        )}
      </NoAccess>
    );
  }
  return <>{children}</>;
}
