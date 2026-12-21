import * as React from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button } from '@xingyu/ui';
import { hasBusinessPermission } from '@xingyu/ui';
import { useAuth } from './auth';

/** 开发端外壳：顶部导航 + 最小铃铛（仅 dev.* 相关待办数，Gate 项直达会话）+ 进入门户入口。 */
export function Layout({ children }: { children: React.ReactNode }) {
  const { permissions } = useAuth();
  const showPortal = hasBusinessPermission(permissions);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 flex h-14 items-center gap-6 border-b bg-card px-6">
        <Link to="/" className="text-sm font-semibold">星宇AI · 开发工作台</Link>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
          <Link className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" to="/">工作台</Link>
          <Link className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" to="/apps">应用</Link>
          <Link className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" to="/admin/audit">审计</Link>
          <Link className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" to="/admin/files">文件</Link>
          <Link className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" to="/admin/todos">待办</Link>
          <Link className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" to="/settings">设置</Link>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {/* 最小铃铛：未读数仅统计 dev.* 相关待办；Gate 待确认项直达会话详情。占位计数为 0。 */}
          <Link
            to="/admin/todos"
            aria-label="待办通知"
            className="relative rounded p-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span aria-hidden="true">🔔</span>
            <Badge className="absolute -right-1 -top-1 h-4 min-w-4 px-1" tone="warning">0</Badge>
          </Link>
          {showPortal && (
            <Button variant="outline" size="sm" onClick={() => location.assign('/portal/')}>
              进入门户
            </Button>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
