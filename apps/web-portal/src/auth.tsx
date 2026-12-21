import * as React from 'react';
import type { MeResponse } from '@xingyu/api-types';
import { apiFetch } from './api/client';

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
