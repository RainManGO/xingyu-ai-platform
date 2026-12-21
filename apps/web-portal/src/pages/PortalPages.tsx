import * as React from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Badge, Button, PageRenderer, Skeleton, Table, type RenderContext, type WireframePage } from '@xingyu/ui';
import { PORTAL_MOCK_DEFAULT, MOCK_APP_ROWS } from './portalMock';

/** /app/:appKey/* —— 应用页壳：入口 / 导航 / 返回门户 + PageRenderer 容器（W1-25 §4.1）。 */
const MOCK_APP_PAGE: WireframePage = {
  key: 'trip-list',
  type: 'list',
  title: '我的出差申请',
  blocks: [
    { type: 'notice', tone: 'info', text: '这里显示我提交的出差申请与审批进度。' },
    {
      type: 'table',
      emptyText: '还没有出差申请',
      pagination: { pageSize: 20 },
      columns: [
        { field: 'title', label: '事由' },
        { field: 'destination', label: '目的地' },
        { field: 'startDate', label: '开始日期', format: 'date' },
        { field: 'endDate', label: '结束日期', format: 'date' },
        { field: 'estimatedCost', label: '预计费用', format: 'money' },
        { field: 'status', label: '状态', format: 'status' },
      ],
    },
  ],
};

export function AppShell() {
  const { appKey } = useParams();
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'unavailable'>('loading');

  React.useEffect(() => {
    let active = true;
    if (PORTAL_MOCK_DEFAULT) {
      // MOCK：仅 trip-request 有演示页，其余 appKey 演示「目标不可达 → app_unavailable 维护页」。
      setStatus(appKey === 'trip-request' ? 'ready' : 'unavailable');
      return;
    }
    // 真实模式：应用页壳内容待网关/应用接口就绪后接入；失败按 app_unavailable 维护页兜底。
    setStatus('loading');
    fetch(`/api/v1/apps/${encodeURIComponent(appKey ?? '')}/pages`, { credentials: 'same-origin' })
      .then((r) => { if (active) setStatus(r.ok ? 'ready' : 'unavailable'); })
      .catch(() => { if (active) setStatus('unavailable'); });
    return () => { active = false; };
  }, [appKey]);

  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-4 border-b bg-card px-6">
        <Button variant="ghost" size="sm" onClick={() => location.assign('/portal/')}>返回门户</Button>
        <span className="text-sm font-semibold">应用 {appKey}</span>
      </header>
      <main className="mx-auto max-w-5xl p-6">
        {status === 'loading' && (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {status === 'unavailable' && (
          <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
            <Alert tone="danger" title="应用暂不可用，请稍后重试" />
            <Button variant="outline" onClick={() => location.assign('/portal/')}>返回门户</Button>
          </div>
        )}
        {status === 'ready' && (
          <div className="space-y-3">
            {PORTAL_MOCK_DEFAULT && (
              // MOCK：演示数据；真实运行态由应用注入数据 / permissions / actions。
              <Badge tone="warning">MOCK 演示数据</Badge>
            )}
            {(() => {
              const ctx: RenderContext = PORTAL_MOCK_DEFAULT ? { data: { items: MOCK_APP_ROWS } } : {};
              return PageRenderer.render(MOCK_APP_PAGE, ctx);
            })()}
          </div>
        )}
      </main>
    </div>
  );
}

/** /portal/files —— 只读列表 + 下载，不做管理动作（Q1）。 */
export function FilesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">我的文件</h1>
      <Table
        columns={[
          { key: 'name', header: '文件名' },
          { key: 'size', header: '大小' },
          { key: 'updatedAt', header: '更新时间' },
          { key: 'download', header: '操作' },
        ]}
        rows={[]}
        emptyText="暂无文件"
      />
      <Alert tone="info">仅提供只读列表与下载（下载走鉴权接口）；上传 / 重命名 / 归档在开发端文件管理页。</Alert>
    </div>
  );
}

/** /portal/notifications —— 通知主列表（完整，Q2）。 */
export function NotificationsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">通知</h1>
      <Table
        columns={[
          { key: 'title', header: '通知' },
          { key: 'createdAt', header: '时间' },
          { key: 'status', header: '状态' },
        ]}
        rows={[]}
        emptyText="暂无通知"
      />
      <Alert tone="info">未读优先展示；点击通知跳转并标记已读（占位，待通知接口就绪后接入）。</Alert>
    </div>
  );
}

/** /portal/todos —— 待办主列表（完整，Q2），open / done 切换。 */
export function TodosPage() {
  const [tab, setTab] = React.useState<'open' | 'done'>('open');
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">待办</h1>
      <div className="flex gap-2" role="tablist" aria-label="待办状态">
        <Button size="sm" variant={tab === 'open' ? 'default' : 'outline'} role="tab" aria-selected={tab === 'open'} onClick={() => setTab('open')}>待处理</Button>
        <Button size="sm" variant={tab === 'done' ? 'default' : 'outline'} role="tab" aria-selected={tab === 'done'} onClick={() => setTab('done')}>已完成</Button>
      </div>
      <Table
        columns={[{ key: 'title', header: '待办' }, { key: 'type', header: '类型' }, { key: 'createdAt', header: '时间' }]}
        rows={[]}
        emptyText="暂无待办"
      />
      <Alert tone="info">改派仅 API；点击待办跳转对应会话或应用页面（占位，待待办接口就绪后接入）。</Alert>
    </div>
  );
}
