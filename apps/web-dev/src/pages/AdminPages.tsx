import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, Table } from '@xingyu/ui';
import type { DevSession, Page } from '@xingyu/api-types';
import { apiFetch, ApiError } from '../api/client';
import { PagePlaceholder } from './Placeholder';

/** /dev/apps —— 应用列表只读（部署历史 / 日志 / 回滚 / 下线 / manifest 占位见 AppDetailPage）。 */
export function AppsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">应用管理</h1>
      <Table
        columns={[
          { key: 'name', header: '应用名' },
          { key: 'key', header: '应用 Key' },
          { key: 'status', header: '状态' },
          { key: 'deployment', header: '当前部署版本' },
          { key: 'deployedAt', header: '最近部署时间' },
        ]}
        rows={[]}
        emptyText="暂无应用"
      />
      <Alert tone="info">列表数据待 API 就绪后接入（占位）。</Alert>
    </div>
  );
}

/** /dev/apps/:key —— 部署历史 / 日志 / 回滚 / 下线 / 确认能力 manifest 占位。 */
export function AppDetailPage() {
  const { key } = useParams();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">应用 {key}</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled title="待 API 就绪">回滚</Button>
        <Button variant="outline" size="sm" disabled title="待 API 就绪">下线</Button>
        <Button variant="outline" size="sm" disabled title="待 API 就绪">确认能力 Manifest</Button>
      </div>
      <Card>
        <CardHeader><CardTitle>部署历史</CardTitle></CardHeader>
        <CardContent>
          <Table
            columns={[
              { key: 'createdAt', header: '时间' },
              { key: 'version', header: '版本' },
              { key: 'status', header: '状态' },
              { key: 'operator', header: '操作人' },
            ]}
            rows={[]}
            emptyText="暂无部署记录"
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>日志（只读）</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">暂无部署日志（占位，待部署日志接口就绪后接入，≤1MB 截断）。</p>
        </CardContent>
      </Card>
      <Alert tone="info" title="占位说明">回滚 / 下线 / 确认能力 Manifest 均为写请求，接入时需带 Idempotency-Key 与 X-CSRF-Token，并按 app.rollback / app.offline 权限显隐。</Alert>
    </div>
  );
}

/** /dev/admin/* —— 用户/角色/权限查看、能力管理、审计、AI 会话列表、待办。 */
export function AdminUsersPage() {
  return <PagePlaceholder title="用户 / 角色 / 权限查看" description="只读列表占位：用户、角色与权限码查看。" todo="待用户/角色只读接口就绪后接入。" />;
}
export function AdminCapabilitiesPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">能力管理</h1>
      <Table
        columns={[{ key: 'key', header: '能力 Key' }, { key: 'name', header: '名称' }, { key: 'type', header: '类型' }, { key: 'permissionCode', header: '权限码' }]}
        rows={[]}
        emptyText="暂无能力"
      />
      <Alert tone="info">能力列表只读占位，待能力接口就绪后接入。</Alert>
    </div>
  );
}
export function AdminAuditPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">审计查询</h1>
      <Table
        columns={[{ key: 'createdAt', header: '时间' }, { key: 'actor', header: '操作人' }, { key: 'eventType', header: '事件' }, { key: 'summary', header: '摘要' }]}
        rows={[]}
        emptyText="暂无审计记录"
      />
      <Alert tone="info">审计只读列表占位，待审计查询接口就绪后接入。</Alert>
    </div>
  );
}
export function AdminSessionsPage() {
  const [sessions, setSessions] = React.useState<DevSession[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let mounted = true;
    apiFetch<Page<DevSession>>('/api/v1/dev/sessions')
      .then((r) => { if (mounted) setSessions(r.items); })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof ApiError ? err.message : '会话列表加载失败，请稍后重试');
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">AI 开发会话列表</h1>
      {error && <Alert tone="danger" title={error} />}
      <Table<DevSession>
        columns={[
          { key: 'title', header: '标题', render: (row) => (
            <Link className="rounded text-primary underline-offset-4 hover:underline" to={`/sessions/${row.id}`}>
              {row.title ?? '未命名会话'}
            </Link>
          ) },
          { key: 'state', header: '状态' },
          { key: 'updatedAt', header: '更新时间' },
        ]}
        rows={sessions}
        loading={loading}
        emptyText="暂无开发会话"
      />
    </div>
  );
}

/** /dev/admin/todos —— 只做跳转与改派（改派为 API 调用占位）。 */
export function AdminTodosPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">待确认待办</h1>
      <Table
        columns={[{ key: 'title', header: '待办' }, { key: 'status', header: '状态' }, { key: 'action', header: '操作' }]}
        rows={[]}
        emptyText="暂无待确认待办"
      />
      <Alert tone="info" title="改派">改派为 API 调用占位；Gate 待确认项可直达 /dev/sessions/:id。</Alert>
    </div>
  );
}

/** /dev/admin/files —— F7 文件管理主入口（上传 / 重命名 / 归档等动作占位）。 */
export function AdminFilesPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">文件管理</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled title="待文件接口就绪">上传</Button>
        <Button variant="outline" size="sm" disabled title="待文件接口就绪">重命名</Button>
        <Button variant="outline" size="sm" disabled title="待文件接口就绪">归档</Button>
      </div>
      <Table
        columns={[{ key: 'name', header: '文件名' }, { key: 'size', header: '大小' }, { key: 'updatedAt', header: '更新时间' }]}
        rows={[]}
        emptyText="暂无文件"
      />
      <Alert tone="warning" title="仅占位">管理动作待文件接口与权限码就绪后接入。</Alert>
    </div>
  );
}

export function SettingsPage() { return <PagePlaceholder title="设置" description="开发端设置占位。" />; }
