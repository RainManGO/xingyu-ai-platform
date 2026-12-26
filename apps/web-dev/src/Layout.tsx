import * as React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Badge, Button, Separator, Tooltip, TooltipTrigger, TooltipContent, cn,
  SidebarProvider, Sidebar, SidebarTrigger, SidebarInset, SidebarHeader, SidebarFooter,
  SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarGroupContent,
  SidebarMenu, SidebarMenuItem, SidebarMenuButton,
  Collapsible, CollapsibleTrigger, CollapsibleContent,
  Breadcrumb, BreadcrumbList, BreadcrumbItem, BreadcrumbLink, BreadcrumbPage, BreadcrumbSeparator,
  hasBusinessPermission,
} from '@xingyu/ui';
import { useAuth } from './auth';

type IconName = 'home' | 'apps' | 'settings' | 'audit' | 'files' | 'todos' | 'sessions' | 'users' | 'roles' | 'capabilities';

function NavIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9" /></>,
    apps: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-4v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H3v-4h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V3h4v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
    audit: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /><path d="M8 13h8" /><path d="M8 17h5" /></>,
    files: <><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></>,
    todos: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
    sessions: <><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
    roles: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /></>,
    capabilities: <><path d="M12 2 2 7l10 5 10-5Z" /><path d="m2 17 10 5 10-5" /><path d="m2 12 10 5 10-5" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

interface NavItem {
  label: string;
  to: string;
  icon: IconName;
}

const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: '平台',
    items: [
      { label: '工作台', to: '/', icon: 'home' },
      { label: '应用', to: '/apps', icon: 'apps' },
    ],
  },
  {
    label: '管理',
    items: [
      { label: '审计', to: '/admin/audit', icon: 'audit' },
      { label: '文件', to: '/admin/files', icon: 'files' },
      { label: '待办', to: '/admin/todos', icon: 'todos' },
      { label: '开发会话', to: '/admin/sessions', icon: 'sessions' },
      { label: '用户', to: '/admin/users', icon: 'users' },
      { label: '角色', to: '/admin/roles', icon: 'roles' },
      { label: '能力', to: '/admin/capabilities', icon: 'capabilities' },
    ],
  },
];

const ADMIN_LABELS: Record<string, string> = {
  '/admin/audit': '审计',
  '/admin/files': '文件',
  '/admin/todos': '待办',
  '/admin/sessions': '开发会话',
  '/admin/users': '用户',
  '/admin/roles': '角色',
  '/admin/capabilities': '能力',
};

export interface BreadcrumbEntry {
  label: string;
  href?: string;
}

/** 面包屑按路由派生：开发工作台 > 当前页名（应用/管理多一层）。 */
export function deriveBreadcrumb(pathname: string): BreadcrumbEntry[] {
  const root: BreadcrumbEntry = { label: '开发工作台', href: '/' };
  if (pathname === '/') return [root, { label: '工作台' }];
  if (pathname.startsWith('/sessions/')) return [root, { label: '会话' }];
  if (pathname.startsWith('/review/')) return [root, { label: '代码审查' }];
  if (pathname === '/apps') return [root, { label: '应用' }];
  if (pathname.startsWith('/apps/')) {
    const key = decodeURIComponent(pathname.split('/')[2] ?? '');
    return [root, { label: '应用', href: '/apps' }, { label: key || '应用' }];
  }
  if (pathname === '/settings') return [root, { label: '设置', href: '/settings' }, { label: '个人设置' }];
  if (pathname === '/settings/models') return [root, { label: '设置', href: '/settings' }, { label: '模型设置' }];
  if (pathname === '/settings/system') return [root, { label: '设置', href: '/settings' }, { label: '系统设置' }];
  if (pathname.startsWith('/settings/')) return [root, { label: '设置', href: '/settings' }];
  if (pathname.startsWith('/admin/')) {
    const section = pathname.split('/').slice(0, 3).join('/');
    const label = ADMIN_LABELS[section];
    return label ? [root, { label: '管理' }, { label }] : [root, { label: '管理' }];
  }
  return [root];
}

function isNavActive(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/' || pathname.startsWith('/sessions/') || pathname.startsWith('/review/');
  if (to === '/apps') return pathname === '/apps' || pathname.startsWith('/apps/');
  return pathname === to || pathname.startsWith(`${to}/`);
}

function userInitials(primary: string): string {
  return (primary.trim().slice(0, 2) || '用').toUpperCase();
}

/** 开发端外壳：shadcn sidebar-07 风格 inset 工作台 + 顶栏面包屑/待办铃铛/进入门户。 */
export function Layout({ children }: { children: React.ReactNode }) {
  const { me, permissions } = useAuth();
  const { pathname } = useLocation();
  const showPortal = hasBusinessPermission(permissions);
  const crumbs = deriveBreadcrumb(pathname);

  const primaryName = me ? (me.displayName || me.username || me.email || '当前用户') : '';
  const secondaryParts = me
    ? [me.username, me.email].filter((v): v is string => Boolean(v) && v !== primaryName)
    : [];
  const settingsActive = isNavActive('/settings', pathname);

  return (
    <SidebarProvider className="bg-background">
      <Sidebar collapsible="icon" variant="inset">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild size="lg" tooltip="星宇AI 开发工作台">
                <Link to="/">
                  <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                    <span className="text-sm font-semibold">星</span>
                  </div>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold">星宇AI</span>
                    <span className="truncate text-xs text-sidebar-foreground/70">开发工作台</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          {NAV_GROUPS.map((group) => (
            <Collapsible key={group.label} defaultOpen className="group/collapsible">
              <SidebarGroup>
                <SidebarGroupLabel asChild>
                  <CollapsibleTrigger
                    type="button"
                    className="flex w-full items-center justify-between rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                  >
                    <span>{group.label}</span>
                    <ChevronDownIcon />
                  </CollapsibleTrigger>
                </SidebarGroupLabel>
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu className="ml-2 border-l border-sidebar-border pl-2 group-data-[collapsible=icon]:ml-0 group-data-[collapsible=icon]:border-l-0 group-data-[collapsible=icon]:pl-0">
                      {group.items.map((item) => {
                        const active = isNavActive(item.to, pathname);
                        return (
                          <SidebarMenuItem key={item.to}>
                            <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                              <Link to={item.to} aria-current={active ? 'page' : undefined}>
                                <NavIcon name={item.icon} />
                                <span>{item.label}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          ))}
        </SidebarContent>

        <SidebarFooter>
          <div className="flex items-center gap-2 p-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1 group-data-[collapsible=icon]:p-0">
            {me && (
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-xs font-medium text-sidebar-accent-foreground">
                  {userInitials(primaryName)}
                </div>
                <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-medium">{primaryName}</span>
                  {secondaryParts.length > 0 && (
                    <span className="truncate text-xs text-sidebar-foreground/70">{secondaryParts.join(' · ')}</span>
                  )}
                </div>
              </div>
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  asChild
                  variant="ghost"
                  size="icon"
                  className={cn('ml-auto size-8 shrink-0 group-data-[collapsible=icon]:ml-0', settingsActive && 'bg-sidebar-accent text-sidebar-accent-foreground')}
                >
                  <Link
                    to="/settings"
                    aria-label="设置"
                    aria-current={settingsActive ? 'page' : undefined}
                    data-active={settingsActive ? 'true' : 'false'}
                  >
                    <NavIcon name="settings" />
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right" align="center">设置</TooltipContent>
            </Tooltip>
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="flex h-svh flex-col overflow-hidden">
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4" />
          <Breadcrumb>
            <BreadcrumbList>
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <React.Fragment key={`${crumb.label}-${index}`}>
                    {index > 0 && <BreadcrumbSeparator />}
                    <BreadcrumbItem>
                      {last ? (
                        <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                      ) : crumb.href ? (
                        <BreadcrumbLink asChild>
                          <Link to={crumb.href}>{crumb.label}</Link>
                        </BreadcrumbLink>
                      ) : (
                        <span>{crumb.label}</span>
                      )}
                    </BreadcrumbItem>
                  </React.Fragment>
                );
              })}
            </BreadcrumbList>
          </Breadcrumb>
          <div className="ml-auto flex items-center gap-3">
            {/* 最小铃铛：未读数仅统计 dev.* 相关待办；Gate 待确认项直达会话详情。占位计数为 0。 */}
            <Link
              to="/admin/todos"
              aria-label="待办通知"
              className="relative rounded p-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BellIcon />
              <Badge className="absolute -right-1 -top-1 h-4 min-w-4 px-1" tone="warning">0</Badge>
            </Link>
            {showPortal && (
              <Button variant="outline" size="sm" onClick={() => location.assign('/portal/')}>
                进入门户
              </Button>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-auto p-4 md:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
