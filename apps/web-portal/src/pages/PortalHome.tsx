import * as React from 'react';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, hasDevPermission } from '@xingyu/ui';
import { useAuth } from '../auth';

/** 门户首页：⌘K 搜索占位 + 菜单兜底占位 + 最近使用空态 + D-C 切换入口。 */
export function PortalHome() {
  const { permissions } = useAuth();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const showDev = hasDevPermission(permissions);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">星宇AI · 门户</h1>
          <p className="mt-1 text-sm text-muted-foreground">找到你要用的业务能力</p>
        </div>
        {showDev && (
          <Button variant="outline" size="sm" onClick={() => location.assign('/dev/')}>
            开发工作台
          </Button>
        )}
      </div>

      <button
        type="button"
        aria-label="搜索应用与能力"
        className="flex w-full items-center gap-2 rounded-md border border-input bg-card px-3 py-3 text-left text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setSearchOpen(true)}
      >
        <span aria-hidden="true">⌕</span>
        <span>搜索应用与能力…</span>
        <kbd className="ml-auto rounded border px-1.5 py-0.5 text-xs">⌘K</kbd>
      </button>
      {searchOpen && <Alert tone="info" title="搜索">⌘K 命令面板占位，待交互稿与检索接口就绪后实现。</Alert>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>常用菜单</CardTitle></CardHeader>
          <CardContent>
            <EmptyState title="暂无常用应用" description="菜单兜底占位，后续按使用频率生成。" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>最近使用</CardTitle></CardHeader>
          <CardContent>
            <EmptyState title="暂无最近使用" description="访问业务应用后会在此显示。" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
