import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState } from '@xingyu/ui';
import type { DevSession, DevSessionCreateRequest, Page } from '@xingyu/api-types';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../auth';
import { ENDPOINTS } from './endpoints';
import { PagePlaceholder } from './Placeholder';

/** 工作台首页：真实会话列表（GET /dev/sessions）+ 新建会话（POST /dev/sessions，需 dev.request.create）。 */
export function HomePage() {
  const navigate = useNavigate();
  const { permissions } = useAuth();
  const canCreate = permissions.includes('dev.request.create');
  const [sessions, setSessions] = React.useState<DevSession[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [showTitle, setShowTitle] = React.useState(false);
  const [title, setTitle] = React.useState('');

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<Page<DevSession>>(ENDPOINTS.sessions)
      .then((r) => { if (active) setSessions(r.items); })
      .catch((err: unknown) => { if (active) setError(err instanceof ApiError ? err.message : '会话列表加载失败'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function create() {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const body: DevSessionCreateRequest = title.trim() ? { title: title.trim() } : {};
      const session = await apiFetch<DevSession>(ENDPOINTS.createSession, { method: 'POST', body: JSON.stringify(body) });
      navigate(`/sessions/${session.id}`);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : '新建会话失败，请稍后重试');
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">工作台</h1>
          <p className="mt-1 text-sm text-muted-foreground">AI 开发会话、方案线框预览、代码审查与部署。</p>
        </div>
        {canCreate && (
          <Button size="sm" onClick={() => setShowTitle((v) => !v)}>新建会话</Button>
        )}
      </div>

      {showTitle && canCreate && (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-2 pt-4">
            <label className="flex-1 space-y-1 text-sm"><span>会话标题（可选）</span>
              <input
                className="w-full rounded-md border border-input bg-background px-3 py-2"
                value={title}
                maxLength={200}
                placeholder="留空则创建「新会话」"
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void create(); }}
              />
            </label>
            <Button onClick={() => void create()} disabled={creating}>{creating ? '创建中…' : '创建并进入'}</Button>
            <Button variant="outline" onClick={() => setShowTitle(false)}>取消</Button>
          </CardContent>
        </Card>
      )}

      {error && <Alert tone="danger" title={error}>请稍后重试。</Alert>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>最近会话</CardTitle></CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground" aria-busy="true">加载中…</p>
            ) : sessions.length === 0 ? (
              <EmptyState title="暂无开发会话" description="从需求描述开始一个新的 AI 开发会话。" />
            ) : (
              <ul className="space-y-2 text-sm">
                {sessions.slice(0, 10).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                    <Link className="rounded text-primary underline-offset-4 hover:underline" to={`/sessions/${s.id}`}>
                      {s.title ?? '未命名会话'}
                    </Link>
                    <span className="flex items-center gap-2">
                      <Badge tone="info">{s.state}</Badge>
                      <span className="text-xs text-muted-foreground">{new Date(s.updatedAt).toLocaleString()}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>快捷入口</CardTitle></CardHeader>
          <CardContent>
            <PagePlaceholder title="规约 / 方案 / 线框" description="会话详情采用单页分阶段展示当前产物与可执行动作。" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
