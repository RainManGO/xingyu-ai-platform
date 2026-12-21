import type * as React from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { Button, NoAccess, hasDevPermission } from '@xingyu/ui';
import { AuthProvider, RequireBusinessPermission, useAuth } from './auth';
import { logout } from './api/client';
import { LoginPage } from './pages/LoginPage';
import { PortalHome } from './pages/PortalHome';
import { FilesPage, NotificationsPage, TodosPage, AppShell } from './pages/PortalPages';

/**
 * 运行端路由表（浏览器 Router 无 basename，即 basename="/"）：
 * /login 在根路径不能被 /portal 吃掉；/portal/* 为门户（需任一业务权限）；/app/:appKey/* 为应用页壳。
 */
export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/portal" element={<RequireBusinessPermission><PortalLayout><PortalHome /></PortalLayout></RequireBusinessPermission>} />
        <Route path="/portal/files" element={<RequireBusinessPermission><PortalLayout><FilesPage /></PortalLayout></RequireBusinessPermission>} />
        <Route path="/portal/notifications" element={<RequireBusinessPermission><PortalLayout><NotificationsPage /></PortalLayout></RequireBusinessPermission>} />
        <Route path="/portal/todos" element={<RequireBusinessPermission><PortalLayout><TodosPage /></PortalLayout></RequireBusinessPermission>} />
        <Route path="/app/:appKey/*" element={<AppShell />} />
        <Route path="*" element={
          <NoAccess title="页面不存在" description="未匹配到门户页面。" backHref="/portal/" backLabel="返回门户" />
        } />
      </Routes>
    </AuthProvider>
  );
}

function PortalLayout({ children }: { children: React.ReactNode }) {
  const { permissions, me } = useAuth();
  const showDev = hasDevPermission(permissions);
  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-6 border-b bg-card px-6">
        <Link to="/portal" className="text-sm font-semibold">星宇AI · 门户</Link>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
          <Link className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to="/portal">首页</Link>
          <Link className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to="/portal/files">文件</Link>
          <Link className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to="/portal/notifications">通知</Link>
          <Link className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to="/portal/todos">待办</Link>
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          {me?.displayName && <span className="text-muted-foreground">{me.displayName}</span>}
          {showDev && (
            <Button variant="outline" size="sm" onClick={() => location.assign('/dev/')}>
              开发工作台
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => { void logout(); }}>退出</Button>
        </div>
      </header>
      {children}
    </div>
  );
}
