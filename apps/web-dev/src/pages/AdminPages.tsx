import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, NoAccess, Table, type TableColumn } from '@xingyu/ui';
import type {
  AdminApplication, AdminAuditEvent, AdminCapability, AdminDeployment, AdminPermission, AdminRole,
  AdminTodo, AdminUser, DevSession, DeploymentLogs, FileObject, Page,
} from '@xingyu/api-types';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../auth';
import { PagePlaceholder } from './Placeholder';

/** 契约 §7.11 / 曹操 R-8 端点路径（单一来源，便于核对与测试）。 */
export const ADMIN_ENDPOINTS = {
  users: '/api/v1/admin/users',
  roles: '/api/v1/admin/roles',
  permissions: '/api/v1/admin/permissions',
  capabilities: '/api/v1/admin/capabilities',
  auditEvents: '/api/v1/admin/audit/events',
  todos: '/api/v1/admin/todos',
  files: '/api/v1/admin/files',
  apps: '/api/v1/apps',
  adminDevSessions: '/api/v1/admin/dev/sessions',
  deploymentDetail: '/api/v1/app-deployments',
} as const;

/** 平台权限门控：无契约权限码则不发请求、直接无权限空态。 */
function AdminGuard({ permission, children }: { permission: string; children: React.ReactNode }) {
  const { permissions } = useAuth();
  if (!permissions.includes(permission)) {
    return <NoAccess title="无权限查看" description={`当前账号缺少平台权限 ${permission}。`} />;
  }
  return <>{children}</>;
}

/** 只读列表卡片：Card + 筛选 + Table（加载/空/失败/分页）；管理页不含任何编辑入口。 */
function ReadOnlyTableCard<T extends object>({
  title,
  columns,
  emptyText,
  filterPlaceholder = '筛选…',
  loadPage,
}: {
  title: string;
  columns: Array<TableColumn<T>>;
  emptyText: string;
  filterPlaceholder?: string;
  /** 后羿 W3 锁定端点：Page<T> = { items, nextCursor }，游标分页。 */
  loadPage: (cursor?: string) => Promise<Page<T>>;
}) {
  const [filter, setFilter] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [data, setData] = React.useState<T[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setData([]);
    setCursor(null);
    loadPage()
      .then((r) => { if (active) { setData(r.items); setCursor(r.nextCursor); } })
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : '加载失败');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadPage]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await loadPage(cursor);
      setData((prev) => [...prev, ...r.items]);
      setCursor(r.nextCursor);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : '加载失败');
    } finally {
      setLoadingMore(false);
    }
  }

  const visible = filter.trim()
    ? data.filter((row) => Object.values(row as Record<string, unknown>).some((v) => String(v ?? '').toLowerCase().includes(filter.trim().toLowerCase())))
    : data;
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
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
          <>
            <Table columns={columns} rows={visible} loading={loading} emptyText={filter ? '没有匹配的记录' : emptyText} />
            {cursor && !loading && (
              <Button variant="outline" size="sm" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? '加载中…' : '加载更多'}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** /dev/apps —— 应用列表只读（详情 / 部署历史见 AppDetailPage）。 */
export function AppsPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminApplication>>(`${ADMIN_ENDPOINTS.apps}${qs}`);
  }, []);
  return (
    <AdminGuard permission="app.deploy">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">应用管理</h1>
        <ReadOnlyTableCard
          title="应用列表（只读）"
          columns={[
            { key: 'name', header: '应用名' },
            { key: 'key', header: '应用 Key', render: (row) => (
              <Link className="rounded text-primary underline-offset-4 hover:underline" to={`/apps/${row.key}`}>{row.key}</Link>
            ) },
            { key: 'status', header: '状态' },
            { key: 'activeDeploymentId', header: '当前部署' },
            { key: 'updatedAt', header: '最近更新时间' },
          ]}
          loadPage={loadPage}
          emptyText="暂无应用"
        />
      </div>
    </AdminGuard>
  );
}

/** /dev/apps/:key —— 应用详情、部署历史、日志（只读）；写操作占位。 */
export function AppDetailPage() {
  const { key } = useParams();
  const [app, setApp] = React.useState<AdminApplication | null>(null);
  const [appError, setAppError] = React.useState<string | null>(null);
  const [selectedDeployment, setSelectedDeployment] = React.useState<string | null>(null);
  const [logs, setLogs] = React.useState<DeploymentLogs | null>(null);
  const [logsError, setLogsError] = React.useState<string | null>(null);

  const loadDeployments = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminDeployment>>(`/api/v1/apps/${encodeURIComponent(key ?? '')}/deployments${qs}`);
  }, [key]);

  React.useEffect(() => {
    let active = true;
    setApp(null);
    setAppError(null);
    apiFetch<AdminApplication>(`/api/v1/apps/${encodeURIComponent(key ?? '')}`)
      .then((r) => { if (active) setApp(r); })
      .catch((err: unknown) => { if (active) setAppError(err instanceof ApiError ? err.message : '加载失败'); });
    return () => { active = false; };
  }, [key]);

  React.useEffect(() => {
    if (!selectedDeployment) { setLogs(null); return; }
    let active = true;
    setLogsError(null);
    // 契约 §7.11：GET /api/v1/app-deployments/:id 响应即 DeploymentLogs（含日志）。
    apiFetch<DeploymentLogs>(`${ADMIN_ENDPOINTS.deploymentDetail}/${encodeURIComponent(selectedDeployment)}`)
      .then((r) => { if (active) setLogs(r); })
      .catch((err: unknown) => { if (active) setLogsError(err instanceof ApiError ? err.message : '加载失败'); });
    return () => { active = false; };
  }, [selectedDeployment]);

  return (
    <AdminGuard permission="app.deploy">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">应用 {key}</h1>
        {appError && <Alert tone="danger" title={appError}>应用详情加载失败。</Alert>}
        {app && (
          <Card><CardContent className="space-y-1 pt-4 text-sm">
            <p>名称：{app.name}</p>
            <p>状态：{app.status}</p>
            <p>活跃部署：{app.activeDeploymentId ?? '无'}</p>
          </CardContent></Card>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled title="写操作不在只读页范围">回滚</Button>
          <Button variant="outline" size="sm" disabled title="写操作不在只读页范围">下线</Button>
          <Button variant="outline" size="sm" disabled title="写操作不在只读页范围">确认能力 Manifest</Button>
        </div>
        <ReadOnlyTableCard
          title="部署历史（只读）"
          columns={[
            { key: 'createdAt', header: '时间' },
            { key: 'imageTag', header: '版本', render: (row) => (
              <Button variant="link" size="sm" onClick={() => setSelectedDeployment(row.id)}>{row.imageTag}</Button>
            ) },
            { key: 'status', header: '状态' },
            { key: 'createdBy', header: '操作人' },
          ]}
          loadPage={loadDeployments}
          emptyText="暂无部署记录"
        />
        <Card>
          <CardHeader><CardTitle>日志（只读）</CardTitle></CardHeader>
          <CardContent>
            {logsError ? <Alert tone="danger" title={logsError}>日志加载失败。</Alert> : logs ? (
              <div className="space-y-1">
                {logs.items.map((line, i) => <p key={i} className="font-mono text-xs">{line}</p>)}
                {logs.truncated && <p className="text-xs text-muted-foreground">（日志已截断）</p>}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">选择上方部署版本查看日志（≤1MB 截断）。</p>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminGuard>
  );
}

/** /dev/admin/users —— users + user_directory（只读）。 */
export function AdminUsersPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminUser>>(`${ADMIN_ENDPOINTS.users}${qs}`);
  }, []);
  return (
    <AdminGuard permission="platform.identity.manage">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">用户管理</h1>
        <ReadOnlyTableCard
          title="用户列表（只读）"
          columns={[
            { key: 'displayName', header: '姓名' },
            { key: 'email', header: '邮箱' },
            { key: 'departmentName', header: '部门' },
            { key: 'status', header: '状态' },
            { key: 'roles', header: '角色', render: (row) => row.roles.join('、') },
          ]}
          loadPage={loadPage}
          emptyText="暂无用户"
          filterPlaceholder="按姓名 / 邮箱 / 部门筛选"
        />
      </div>
    </AdminGuard>
  );
}

/** /dev/admin/roles —— roles + permissions（只读）。 */
export function AdminRolesPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminRole>>(`${ADMIN_ENDPOINTS.roles}${qs}`);
  }, []);
  const loadPerms = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminPermission>>(`${ADMIN_ENDPOINTS.permissions}${qs}`);
  }, []);
  return (
    <AdminGuard permission="platform.identity.manage">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">角色与权限</h1>
        <ReadOnlyTableCard
          title="角色列表（只读）"
          columns={[
            { key: 'key', header: '角色 Key' },
            { key: 'name', header: '名称' },
            { key: 'permissions', header: '权限码', render: (row) => row.permissions.join('、') },
          ]}
          loadPage={loadPage}
          emptyText="暂无角色"
        />
        <ReadOnlyTableCard
          title="权限码列表（只读）"
          columns={[
            { key: 'code', header: '权限码' },
            { key: 'name', header: '名称' },
            { key: 'description', header: '说明' },
          ]}
          loadPage={loadPerms}
          emptyText="暂无权限码"
        />
      </div>
    </AdminGuard>
  );
}

/** /dev/admin/capabilities —— 能力管理（只读）。 */
export function AdminCapabilitiesPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminCapability>>(`${ADMIN_ENDPOINTS.capabilities}${qs}`);
  }, []);
  return (
    <AdminGuard permission="platform.capability.write">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">能力管理</h1>
        <ReadOnlyTableCard
          title="能力列表（只读）"
          columns={[
            { key: 'key', header: '能力 Key' },
            { key: 'name', header: '名称' },
            { key: 'type', header: '类型' },
            { key: 'permissionCode', header: '权限码' },
            { key: 'status', header: '状态' },
          ]}
          loadPage={loadPage}
          emptyText="暂无能力"
        />
      </div>
    </AdminGuard>
  );
}

/** /dev/admin/audit —— 审计查询（只读）。 */
export function AdminAuditPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminAuditEvent>>(`${ADMIN_ENDPOINTS.auditEvents}${qs}`);
  }, []);
  return (
    <AdminGuard permission="platform.audit.read">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">审计查询</h1>
        <ReadOnlyTableCard
          title="审计记录（只读）"
          columns={[
            { key: 'createdAt', header: '时间' },
            { key: 'actorId', header: '操作人' },
            { key: 'eventType', header: '事件' },
            { key: 'capabilityKey', header: '能力' },
            { key: 'result', header: '结果' },
          ]}
          loadPage={loadPage}
          emptyText="暂无审计记录"
          filterPlaceholder="按时间 / 操作人 / 事件筛选"
        />
      </div>
    </AdminGuard>
  );
}

/** /dev/admin/sessions —— 管理端全量只读会话（/admin/dev/sessions，需 platform 权限；与 /dev/sessions「我发起的」语义不同）。 */
export function AdminSessionsPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<DevSession>>(`${ADMIN_ENDPOINTS.adminDevSessions}${qs}`);
  }, []);
  return (
    <AdminGuard permission="platform.audit.read">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">AI 开发会话列表（管理端全量）</h1>
        <ReadOnlyTableCard
          title="全部开发会话（只读）"
          columns={[
            { key: 'title', header: '标题', render: (row) => (
              <Link className="rounded text-primary underline-offset-4 hover:underline" to={`/sessions/${row.id}`}>
                {row.title ?? '未命名会话'}
              </Link>
            ) },
            { key: 'state', header: '状态' },
            { key: 'updatedAt', header: '更新时间' },
          ]}
          loadPage={loadPage}
          emptyText="暂无开发会话"
        />
      </div>
    </AdminGuard>
  );
}

/** /dev/admin/todos —— 待确认待办（只读，改派写操作占位）。 */
export function AdminTodosPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<AdminTodo>>(`${ADMIN_ENDPOINTS.todos}${qs}`);
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">待确认待办</h1>
      <ReadOnlyTableCard
        title="待办列表（只读）"
        columns={[
          { key: 'title', header: '待办' },
          { key: 'type', header: '类型' },
          { key: 'status', header: '状态' },
          { key: 'dueHint', header: '提示' },
        ]}
        loadPage={loadPage}
        emptyText="暂无待确认待办"
      />
      <Alert tone="info" title="改派">改派为写操作占位（需 platform.todo.reassign + Idempotency-Key）；Gate 待确认项可直达 /dev/sessions/:id。</Alert>
    </div>
  );
}

/** /dev/admin/files —— 文件管理只读列表（上传 / 重命名 / 归档写动作占位）。 */
export function AdminFilesPage() {
  const loadPage = React.useCallback(async (cursor?: string) => {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiFetch<Page<FileObject>>(`${ADMIN_ENDPOINTS.files}${qs}`);
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">文件管理</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled title="写操作不在只读页范围">上传</Button>
        <Button variant="outline" size="sm" disabled title="写操作不在只读页范围">重命名</Button>
        <Button variant="outline" size="sm" disabled title="写操作不在只读页范围">归档</Button>
      </div>
      <ReadOnlyTableCard
        title="文件列表（只读）"
        columns={[
          { key: 'name', header: '文件名' },
          { key: 'size', header: '大小' },
          { key: 'updatedAt', header: '更新时间' },
          { key: 'status', header: '状态' },
        ]}
        loadPage={loadPage}
        emptyText="暂无文件"
      />
    </div>
  );
}

export function SettingsPage() { return <PagePlaceholder title="设置" description="开发端设置占位。" />; }
