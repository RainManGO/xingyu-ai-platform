import * as React from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, cn } from '@xingyu/ui';
import { useAuth } from '../auth';
import { logout } from '../api/client';

type SettingsIconName = 'search' | 'user' | 'model' | 'system';

function SettingsIcon({ name, className }: { name: SettingsIconName; className?: string }) {
  const paths: Record<SettingsIconName, React.ReactNode> = {
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    model: <><path d="M12 2 2 7l10 5 10-5Z" /><path d="m2 17 10 5 10-5" /><path d="m2 12 10 5 10-5" /></>,
    system: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn('size-4 shrink-0', className)}>
      {paths[name]}
    </svg>
  );
}

interface SettingsNavItem {
  to: string;
  label: string;
  icon: SettingsIconName;
}

const SETTINGS_GROUPS: Array<{ label: string; items: SettingsNavItem[] }> = [
  {
    label: '设置',
    items: [{ to: '/settings', label: '个人设置', icon: 'user' }],
  },
  {
    label: '功能',
    items: [{ to: '/settings/models', label: '模型设置', icon: 'model' }],
  },
  {
    label: '系统',
    items: [{ to: '/settings/system', label: '系统设置', icon: 'system' }],
  },
];

const ADMIN_QUICK_LINKS = [
  { to: '/admin/audit', label: '审计' },
  { to: '/admin/files', label: '文件' },
  { to: '/admin/todos', label: '待办' },
  { to: '/admin/sessions', label: '开发会话' },
  { to: '/admin/users', label: '用户' },
  { to: '/admin/roles', label: '角色' },
  { to: '/admin/capabilities', label: '能力' },
];

function displayValue(value: string | null | undefined): string {
  return value && value.trim() ? value : '—';
}

function rolesText(roles: string[] | undefined): string {
  return roles && roles.length > 0 ? roles.join('、') : '—';
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
}

/** 设置布局页：WorkBuddy 风格设置导航（搜索过滤 + 分组条目） + 子页面 Outlet。 */
export function SettingsPage() {
  const [query, setQuery] = React.useState('');
  const keyword = query.trim().toLowerCase();
  const groups = SETTINGS_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!keyword) return true;
        return item.label.toLowerCase().includes(keyword) || group.label.toLowerCase().includes(keyword);
      }),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">设置</h1>
        <p className="mt-1 text-sm text-muted-foreground">个人账号、模型配置与系统信息。</p>
      </div>
      <div className="flex min-w-0 flex-col gap-4 md:flex-row md:gap-6">
        <nav aria-label="设置导航" className="min-w-0 shrink-0 md:w-60">
          <div className="relative mb-4">
            <SettingsIcon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="搜索设置项"
              placeholder="搜索设置项"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          {groups.length === 0 ? (
            <EmptyState title="未找到设置项" compact />
          ) : (
            <div className="flex flex-col gap-4">
              {groups.map((group) => (
                <div key={group.label}>
                  <p className="mb-1 px-2 text-xs font-medium text-muted-foreground">{group.label}</p>
                  <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
                    {group.items.map((item) => (
                      <li key={item.to} className="shrink-0">
                        <NavLink
                          to={item.to}
                          end
                          className={({ isActive }) =>
                            cn(
                              'flex items-center gap-2 whitespace-nowrap rounded-md px-2 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                              isActive
                                ? 'bg-muted font-medium text-foreground'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                            )
                          }
                        >
                          <SettingsIcon name={item.icon} />
                          <span>{item.label}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </nav>
        <div className="min-w-0 flex-1">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

/** 个人设置：当前账号只读信息 + 退出登录。 */
export function PersonalSettingsPage() {
  const { me } = useAuth();
  const [loggingOut, setLoggingOut] = React.useState(false);
  const loggingOutRef = React.useRef(false);

  function onLogout() {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setLoggingOut(true);
    void logout();
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle>个人设置</CardTitle>
          <p className="text-sm text-muted-foreground">当前登录账号信息（只读）；退出登录后需重新认证。</p>
        </div>
        <Button variant="destructive" className="w-full sm:w-auto" onClick={onLogout} disabled={loggingOut}>
          {loggingOut ? '退出中…' : '退出登录'}
        </Button>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <InfoRow label="显示名称" value={displayValue(me?.displayName)} />
          <InfoRow label="用户名" value={displayValue(me?.username)} />
          <InfoRow label="邮箱" value={displayValue(me?.email)} />
          <InfoRow label="用户 ID" value={displayValue(me?.userId)} />
          <InfoRow label="租户 ID" value={displayValue(me?.tenantId)} />
          <InfoRow label="角色" value={rolesText(me?.roles)} />
        </dl>
      </CardContent>
    </Card>
  );
}

/** 系统设置：只读平台/租户信息 + 现有管理入口快捷链接。 */
export function SystemSettingsPage() {
  const { me, permissions } = useAuth();
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>平台信息</CardTitle>
          <p className="text-sm text-muted-foreground">只读系统与租户信息。</p>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <InfoRow label="平台名称" value="星宇AI 开发平台" />
            <InfoRow label="所属租户" value={displayValue(me?.tenantId)} />
            <InfoRow label="当前角色" value={rolesText(me?.roles)} />
            <InfoRow label="已授予权限" value={`${permissions.length} 项`} />
            <InfoRow label="版本" value="开发工作台" />
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>管理入口</CardTitle>
          <p className="text-sm text-muted-foreground">常用管理页面快捷入口。</p>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 sm:grid-cols-2">
            {ADMIN_QUICK_LINKS.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <span>{item.label}</span>
                  <span aria-hidden="true" className="text-muted-foreground">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
