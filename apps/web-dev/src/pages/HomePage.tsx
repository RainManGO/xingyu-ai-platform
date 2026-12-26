import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle,
  EmptyState, Input, Label, Skeleton,
} from '@xingyu/ui';
import type { DevSession, DevSessionCreateRequest, Page } from '@xingyu/api-types';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../auth';
import { ENDPOINTS } from './endpoints';

const QUICK_LINKS = [
  { to: '/apps', title: '应用管理', description: '查看已发布应用与部署记录。' },
  { to: '/settings/models', title: '模型设置', description: '维护租户级模型与连接配置。' },
  { to: '/admin/audit', title: '审计', description: '查看平台审计事件（只读）。' },
];

function HomeSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Card key={i}>
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><Skeleton className="h-5 w-32" /></CardHeader>
        <CardContent><Skeleton className="h-48 w-full" /></CardContent>
      </Card>
    </div>
  );
}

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
      <div className="flex flex-wrap items-center justify-between gap-3">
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
          <CardHeader><CardTitle className="text-base">新建会话</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-end gap-2 pt-0">
            <Label className="flex-1 space-y-1 text-sm"><span>会话标题（可选）</span>
              <Input
                value={title}
                maxLength={200}
                placeholder="留空则创建「新会话」"
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void create(); }}
              />
            </Label>
            <Button onClick={() => void create()} disabled={creating}>{creating ? '创建中…' : '创建并进入'}</Button>
            <Button variant="outline" onClick={() => setShowTitle(false)}>取消</Button>
          </CardContent>
        </Card>
      )}

      {error && <Alert tone="danger" title={error}>请稍后重试。</Alert>}

      {loading ? (
        <HomeSkeleton />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-base font-semibold">最近会话</h2>
            {sessions.length === 0 ? (
              <EmptyState title="暂无开发会话" description="从需求描述开始一个新的 AI 开发会话。" />
            ) : (
              <div className="grid gap-4 md:grid-cols-3">
                {sessions.slice(0, 10).map((s) => (
                  <Card key={s.id} className="flex flex-col">
                    <CardHeader className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-base leading-snug">
                          <Link
                            to={`/sessions/${s.id}`}
                            className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {s.title ?? '未命名会话'}
                          </Link>
                        </CardTitle>
                        <Badge tone="info">{s.state}</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col justify-between gap-4 text-sm">
                      <p className="text-xs text-muted-foreground">更新于 {new Date(s.updatedAt).toLocaleString()}</p>
                      <Link
                        to={`/sessions/${s.id}`}
                        className="rounded text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        进入会话 →
                      </Link>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">快捷入口</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {QUICK_LINKS.map((item) => (
                <Card key={item.to}>
                  <CardHeader className="space-y-1">
                    <CardTitle className="text-base">
                      <Link
                        to={item.to}
                        className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {item.title}
                      </Link>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">{item.description}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
