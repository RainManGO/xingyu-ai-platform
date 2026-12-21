import { useParams } from 'react-router-dom';
import { Alert, Button, Table } from '@xingyu/ui';
import { PagePlaceholder } from './Placeholder';

/** /dev/apps —— 应用列表只读（部署历史 / 日志 / 回滚 / 下线 / manifest 占位见 AppDetailPage）。 */
export function AppsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">应用管理</h1>
      <Table
        columns={[{ key: 'key', header: '应用 Key' }, { key: 'name', header: '名称' }, { key: 'status', header: '状态' }]}
        rows={[]}
        emptyText="暂无已发布应用"
      />
      <Alert tone="info">列表数据待 API 就绪后接入。</Alert>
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
        <Button variant="outline" size="sm">部署历史</Button>
        <Button variant="outline" size="sm">日志</Button>
        <Button variant="outline" size="sm">回滚</Button>
        <Button variant="outline" size="sm">下线</Button>
        <Button variant="outline" size="sm">确认能力 Manifest</Button>
      </div>
      <PagePlaceholder title="应用详情" description="各管理动作均为占位，待 API 与交互稿就绪后实现。" todo="回滚 / 下线 / 确认门等写请求需带 Idempotency-Key 与 X-CSRF-Token。" />
    </div>
  );
}

/** /dev/admin/* —— 用户/角色/权限查看、能力管理、审计、AI 会话列表、待办。 */
export function AdminUsersPage() { return <PagePlaceholder title="用户 / 角色 / 权限查看" />; }
export function AdminCapabilitiesPage() { return <PagePlaceholder title="能力管理" />; }
export function AdminAuditPage() { return <PagePlaceholder title="审计查询" description="审计只读列表占位。" />; }
export function AdminSessionsPage() { return <PagePlaceholder title="AI 开发会话列表" />; }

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

/** /dev/admin/files —— F7 文件管理只读最小页（上传 / 重命名 / 归档等动作占位）。 */
export function AdminFilesPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">文件管理</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm">上传</Button>
        <Button variant="outline" size="sm">重命名</Button>
        <Button variant="outline" size="sm">归档</Button>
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
