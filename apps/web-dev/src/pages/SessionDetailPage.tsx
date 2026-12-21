import * as React from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, EmptyState, Skeleton } from '@xingyu/ui';
import { apiFetch } from '../api/client';

/**
 * 会话详情：单页分阶段（不采用多 tab）。按 state 展示当前产物 + allowedActions，
 * 阶段导航在同一页内切换；Gate 待确认项可由此页直达。
 */
type Stage = { key: string; label: string; state: string; artifact?: string };

const STAGES: Stage[] = [
  { key: 'chat', label: '对话', state: 'SPEC_DRAFT' },
  { key: 'spec', label: '规约', state: 'SPEC_CONFIRMED', artifact: 'spec' },
  { key: 'plan', label: '方案', state: 'PLAN_CONFIRMED', artifact: 'plan' },
  { key: 'wireframe', label: '线框预览', state: 'GENERATED', artifact: 'wireframe' },
  { key: 'review', label: '审查', state: 'CODE_REVIEWED', artifact: 'review' },
  { key: 'test', label: '测试报告', state: 'TEST_CONFIRMED', artifact: 'testReport' },
  { key: 'deploy', label: '部署', state: 'DEPLOYED', artifact: 'deployment' },
];

export function SessionDetailPage() {
  const { id } = useParams();
  const [state, setState] = React.useState<string | null>(null);
  const [active, setActive] = React.useState(0);
  const currentState = state ?? STAGES[active].state;

  React.useEffect(() => {
    let mounted = true;
    // TODO: GET /api/v1/sessions/:id 契约就绪后读取真实 state / allowedActions。
    apiFetch<{ state?: string }>(`/api/v1/sessions/${id}`)
      .then((r) => { if (mounted && r.state) setState(r.state); })
      .catch(() => { /* 骨架阶段保留占位状态 */ });
    return () => { mounted = false; };
  }, [id]);

  const allowedActions = ['confirm', 'retry']; // TODO: 从会话接口读取
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">会话 {id}</h1>
        <Badge tone="info">{currentState}</Badge>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="阶段导航">
        {STAGES.map((stage, i) => (
          <Button
            key={stage.key}
            size="sm"
            variant={i === active ? 'default' : 'outline'}
            aria-current={i === active ? 'step' : undefined}
            onClick={() => setActive(i)}
          >
            {stage.label}
          </Button>
        ))}
      </div>
      <Card className="p-6">
        <h2 className="text-base font-semibold">{STAGES[active].label}</h2>
        <div className="mt-3">
          {state === null ? (
            <div className="space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>
          ) : (
            <EmptyState title="暂无产物预览" description="接口就绪后在此展示当前阶段的规约 / 方案 / 线框 / 报告。" />
          )}
        </div>
      </Card>
      <Card className="p-4">
        <p className="mb-2 text-xs text-muted-foreground">当前可用动作（仅展示，接口就绪后接入）</p>
        <div className="flex gap-2">
          {allowedActions.map((action) => <Button key={action} variant="outline" size="sm">{action}</Button>)}
        </div>
      </Card>
      <Alert tone="warning" title="线框预览">方案确认后由 PageRenderer 渲染 list / form / detail 三类页面。</Alert>
    </div>
  );
}
