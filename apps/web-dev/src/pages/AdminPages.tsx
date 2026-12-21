import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, Table, type TableColumn } from '@xingyu/ui';
import type { DevSession, Page } from '@xingyu/api-types';
import { apiFetch } from '../api/client';
import { PagePlaceholder } from './Placeholder';

/** 只读列表卡片：Card + 筛选 + Table（空/加载/失败态）；管理页不含任何编辑入口。 */
function ReadOnlyTableCard<T extends object>({
  title,
  columns,
  rows,
  emptyText,
  filterPlaceholder = '筛选…',
  load,
}: {
  title: string;
  columns: Array<TableColumn<T>>;
  rows: readonly T[];
  emptyText: string;
  filterPlaceholder?: string;
  /** 接口就绪后传入；未就绪时仅用 rows（空数组）展示占位空态。 */
  load?: () => Promise<readonly T[]>;
}) {
  const [filter, setFilter] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [data, setData] = React.useState<readonly T[]>(rows);
  React.useEffect(() => {
    if (!load) { setData(rows); return; }
    let active = true;
    setLoading(true);
    setError(null);
    load()
      .then((r) => { if (active) setData(r); })
      .catch(() => { if (active) setError('加载失败'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load, rows]);
  const visible = filter.trim()
    ? data.filter((row) => Object.values(row as Record<string, unknown>).some((v) => String(v ?? '').toLowerCase().includes(filter.trim().toLowerCase())))
    : data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <input
          aria-label={`${title}筛选`}
          className="w-full max-w-xs rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          placeholder={filterPlaceholder}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {error ? (
          <Alert tone="danger" title={error}>请稍后重试，或调整筛选条件。</Alert>
        ) : (
          <Table columns={columns} rows={visible} loading={loading} emptyText={filter ? '没有匹配的记录' : emptyText} />
        )}
      </CardContent>
    </Card>
  );
}

/** /dev/apps —— 应用列表只读（部署历史 / 日志 / 回滚 / 下线 / manifest 占位见 AppDetailPage）。 */
export function AppsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">应用管理</h1>
      <ReadOnlyTableCard
        title="应用列表（只读）"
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
      <Alert tone="info">后端端点待补：GET /api/v1/apps（响应建议 Page&lt;AdminApplication&gt;，字段按 C8 applications；排除 db_password）。</Alert>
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
      <Alert tone="warning" title="后端端点待补">详情 GET /api/v1/apps/:key（AdminApplication）、部署历史 GET /api/v1/apps/:key/deployments（Page&lt;AdminDeployment&gt;）、日志 GET /api/v1/apps/:key/deployments/:id/logs；回滚 / 下线 / 确认 Manifest 为写请求（C7 §3：POST /api/v1/apps/:key/rollback、/offline，必带 Idempotency-Key 与 X-CSRF-Token，按 app.rollback / app.offline 权限显隐）。</Alert>
    </div>
  );
}

/** /dev/admin/* —— 用户/角色/权限查看、能力管理、审计、AI 会话列表、待办。 */
export function AdminUsersPage() {
  return <PagePlaceholder title="用户 / 角色 / 权限查看" description="只读列表占位：用户、角色与权限码查看（C8 users/roles/permissions）。" todo="后端端点待补：GET /api/v1/admin/users、/admin/roles、/admin/permissions（响应建议 Page<AdminUser>/AdminRole[]/AdminPermission[]）。" />;
}
export function AdminCapabilitiesPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">能力管理</h1>
      <ReadOnlyTableCard
        title="能力列表（只读）"
        columns={[{ key: 'key', header: '能力 Key' }, { key: 'name', header: '名称' }, { key: 'type', header: '类型' }, { key: 'permissionCode', header: '权限码' }]}
        rows={[]}
        emptyText="暂无能力"
      />
      <Alert tone="info">后端端点待补：GET /api/v1/admin/capabilities（响应建议 Page&lt;AdminCapability&gt;，字段按 C8 §2.7）。</Alert>
    </div>
  );
}
export function AdminAuditPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">审计查询</h1>
      <ReadOnlyTableCard
        title="审计记录（只读）"
        columns={[{ key: 'createdAt', header: '时间' }, { key: 'actor', header: '操作人' }, { key: 'eventType', header: '事件' }, { key: 'summary', header: '摘要' }]}
        rows={[]}
        emptyText="暂无审计记录"
        filterPlaceholder="按时间 / 操作人 / 事件筛选"
      />
      <Alert tone="info">后端端点待补：GET /api/v1/admin/audit-events（?actorId=&amp;eventType=&amp;limit=&amp;cursor=，响应建议 Page&lt;AdminAuditEvent&gt;，字段按 C8 audit_events）。</Alert>
    </div>
  );
}
export function AdminSessionsPage() {
  const load = React.useCallback(async () => {
    const r = await apiFetch<Page<DevSession>>('/api/v1/dev/sessions');
    return r.items;
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">AI 开发会话列表</h1>
      <ReadOnlyTableCard
        title="开发会话（只读）"
        columns={[
          { key: 'title', header: '标题', render: (row) => (
            <Link className="rounded text-primary underline-offset-4 hover:underline" to={`/sessions/${row.id}`}>
              {row.title ?? '未命名会话'}
            </Link>
          ) },
          { key: 'state', header: '状态' },
          { key: 'updatedAt', header: '更新时间' },
        ]}
        rows={[]}
        load={load}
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
      <ReadOnlyTableCard
        title="待确认待办（只读）"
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
      <ReadOnlyTableCard
        title="文件列表（只读）"
        columns={[{ key: 'name', header: '文件名' }, { key: 'size', header: '大小' }, { key: 'updatedAt', header: '更新时间' }]}
        rows={[]}
        emptyText="暂无文件"
      />
      <Alert tone="warning" title="仅占位">管理动作待文件接口与权限码就绪后接入。</Alert>
    </div>
  );
}

export function SettingsPage() { return <PagePlaceholder title="设置" description="开发端设置占位。" />; }
