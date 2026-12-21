import { Alert, Button, Card, EmptyState, Table } from '@xingyu/ui';
import { useParams } from 'react-router-dom';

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
      <Alert tone="info">仅提供只读列表与下载；上传 / 重命名 / 归档在开发端文件管理页。</Alert>
    </div>
  );
}

/** /portal/notifications —— 通知主列表（完整，Q2）。 */
export function NotificationsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">通知</h1>
      <Card className="p-6">
        <EmptyState title="暂无通知" description="通知主列表占位，待通知接口就绪后接入分页与已读状态。" />
      </Card>
    </div>
  );
}

/** /portal/todos —— 待办主列表（完整，Q2）。 */
export function TodosPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">待办</h1>
      <Card className="p-6">
        <EmptyState title="暂无待办" description="待办主列表占位，待接口就绪后接入五态与确认执行。" />
      </Card>
    </div>
  );
}

/** /app/:appKey/* —— 真实页面由网关转发，本应用只做前端入口 / 返回门户壳。 */
export function AppShell() {
  const { appKey } = useParams();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-center">
      <div>
        <h1 className="text-xl font-semibold">应用 {appKey}</h1>
        <p className="mt-1 text-sm text-muted-foreground">应用页面由网关转发至业务应用容器，此页仅为入口壳占位。</p>
      </div>
      <Button variant="outline" onClick={() => location.assign('/portal/')}>返回门户</Button>
    </div>
  );
}
