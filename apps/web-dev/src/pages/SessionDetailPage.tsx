import * as React from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, Skeleton, cn } from '@xingyu/ui';
import type { DevSessionDetail } from '@xingyu/api-types';
import { apiFetch, ApiError } from '../api/client';

/**
 * 会话详情：单页分阶段 G1→G5（不采用多 tab）。按 state 展示当前产物 + allowedActions，
 * 阶段导航在同一页内切换历史只读视图；护栏动作按 allowedActions 置禁用态。
 */
const STAGES = [
  { gate: 'G1', label: 'G1 规约', states: ['DRAFT', 'SPEC_CONFIRMED'] },
  { gate: 'G2', label: 'G2 方案', states: ['PLAN_GENERATED', 'PLAN_CONFIRMED'] },
  { gate: 'G3', label: 'G3 代码审查', states: ['CODE_GENERATED', 'CODE_REVIEWED'] },
  { gate: 'G4', label: 'G4 测试报告', states: ['TESTED', 'TEST_CONFIRMED'] },
  { gate: 'G5', label: 'G5 部署', states: ['DEPLOYED', 'PUBLISHED', 'PORTAL_MATCHABLE'] },
] as const;

const GUARD_ACTIONS = [
  { key: 'confirmSpec', label: 'G1 确认规约', gate: 'G1', permission: 'dev.spec.confirm' },
  { key: 'confirmPlan', label: 'G2 确认方案', gate: 'G2', permission: 'dev.plan.confirm' },
  { key: 'reviewPass', label: 'G3 审查通过', gate: 'G3', permission: 'dev.code.review' },
  { key: 'confirmTest', label: 'G4 确认报告', gate: 'G4', permission: 'dev.test.confirm' },
  { key: 'deploy', label: 'G5 一键部署', gate: 'G5', permission: 'app.deploy' },
] as const;

// MOCK: 会话接口 /api/v1/sessions/:id 未就绪时的占位状态与 allowedActions（与交互稿 §5.2 对齐）。
const MOCK_STATE_ACTIONS: Record<string, string[]> = {
  DRAFT: ['sendMessage', 'editSpec', 'confirmSpec', 'cancel'],
  SPEC_CONFIRMED: ['generatePlan'],
  PLAN_GENERATED: ['commentPlan', 'confirmPlan'],
  PLAN_CONFIRMED: ['revisePlan', 'generateCode'],
  CODE_GENERATED: ['editCode', 'regenerate', 'reviewPass', 'reviewReject'],
  CODE_REVIEWED: ['runTest'],
  TESTED: ['confirmTest', 'editCode'],
  TEST_CONFIRMED: ['deploy'],
  DEPLOYED: ['viewApp', 'rollback', 'offline'],
  PUBLISHED: ['viewApp', 'rollback', 'offline'],
  PORTAL_MATCHABLE: ['viewApp', 'rollback', 'offline'],
  CANCELLED: [],
};

const MOCK_STATE = 'PLAN_GENERATED';

// MOCK: 各阶段产物占位（真实产物待 GET /api/v1/sessions/:id 契约就绪后接入）。
const MOCK_ARTIFACTS: Record<string, { title: string; summary: string; items: string[] }> = {
  G1: {
    title: '规约（ModuleSpec）',
    summary: '对话产出的模块规约草稿；确认后冻结（修改需新版本）。',
    items: ['模块：出差申请 trip-request', '字段：title / destination / startDate / endDate / estimatedCost / reason', '状态机：PENDING → APPROVED / REJECTED / WITHDRAWN'],
  },
  G2: {
    title: '方案（DesignPlan）',
    summary: '只读方案预览：ER 图、状态机图、接口清单、权限矩阵、线框 5 页。',
    items: ['权限矩阵：trip.request.create / approve / reject / cancel', '线框：trip-list / trip-approve-list / trip-create / trip-detail / trip-approve-dialog', 'missingItems：无'],
  },
  G3: {
    title: '代码版本（CodeVersion）',
    summary: '文件树 + 文件级 diff（与父版本对比）+ 单文件手改入口。',
    items: ['文件树：src/handlers/trips.ts 等 8 个文件', 'diff：与父版本对比', '审查：通过 / 驳回（驳回需填意见）'],
  },
  G4: {
    title: '测试报告（TestReport）',
    summary: '报告绑定当前 CodeVersion；代码变更后旧报告失效。',
    items: ['通过 12 / 失败 0 / 覆盖率 78%', '权限与安全用例：通过', '日志：≤1MB 截断展示'],
  },
  G5: {
    title: '部署（Deployment）',
    summary: '一键部署：build → migrate → start → health → 切流 → 发布 → 注册。',
    items: ['部署环境：staging（占位）', '能力注册：trip.request.approve 等 4 项', '支持回滚 / 下线'],
  },
};

function stageIndexOf(state: string): number {
  const index = STAGES.findIndex((s) => (s.states as readonly string[]).includes(state));
  return index >= 0 ? index : 0;
}

/** 阶段条单步状态：已完成可点看历史；当前/未开始不可点。 */
export function stageView(currentStage: number, i: number): { done: boolean; current: boolean; clickable: boolean } {
  return { done: i < currentStage, current: i === currentStage, clickable: i < currentStage };
}

interface SessionData {
  state: string;
  allowedActions: string[];
}

/** 显式 MOCK 标记：仅当 VITE_SESSION_MOCK=true 时启用，真实字段未就绪时展示占位；默认关闭。 */
const FORCE_MOCK = import.meta.env.VITE_SESSION_MOCK === 'true';

/** 会话详情加载错误分类：404 → 会话不存在；其它 → 错误态文案（不静默回退 MOCK）。 */
export function sessionLoadErrorOf(err: unknown): { notFound: boolean; message: string } {
  if (err instanceof ApiError && err.code === 'not_found') {
    return { notFound: true, message: '会话不存在' };
  }
  return { notFound: false, message: err instanceof ApiError ? err.message : '会话详情加载失败，请稍后重试' };
}

export function SessionDetailPage() {
  const { id } = useParams();
  const [session, setSession] = React.useState<SessionData | null>(null);
  const [usingMock, setUsingMock] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [notFound, setNotFound] = React.useState(false);
  const [activeStage, setActiveStage] = React.useState(0);

  React.useEffect(() => {
    let mounted = true;
    setSession(null);
    setLoadError(null);
    setNotFound(false);
    if (FORCE_MOCK) {
      setSession({ state: MOCK_STATE, allowedActions: MOCK_STATE_ACTIONS[MOCK_STATE] });
      setActiveStage(stageIndexOf(MOCK_STATE));
      setUsingMock(true);
      return () => { mounted = false; };
    }
    apiFetch<DevSessionDetail>(`/api/v1/dev/sessions/${id}`)
      .then((r) => {
        if (!mounted) return;
        setSession({ state: r.state, allowedActions: r.allowedActions ?? [] });
        setActiveStage(stageIndexOf(r.state));
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const result = sessionLoadErrorOf(err);
        if (result.notFound) setNotFound(true);
        else setLoadError(result.message);
      });
    return () => { mounted = false; };
  }, [id]);

  if (notFound) {
    return <Alert tone="warning" title="会话不存在">该会话不存在或无权访问，请返回工作台刷新列表。</Alert>;
  }
  if (loadError) {
    return <Alert tone="danger" title={loadError}>请稍后重试。</Alert>;
  }
  if (!session) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const currentStage = stageIndexOf(session.state);
  const viewing = STAGES[activeStage];
  const artifact = MOCK_ARTIFACTS[viewing.gate];
  const guard = GUARD_ACTIONS.find((a) => a.gate === viewing.gate);
  const guardDisabled = !guard || activeStage !== currentStage || !session.allowedActions.includes(guard.key);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">会话 {id}</h1>
        <Badge tone={currentStage >= 4 ? 'success' : 'info'}>{session.state}</Badge>
        {usingMock && <Badge tone="warning">MOCK 占位数据</Badge>}
      </div>

      {usingMock && (
        <Alert tone="warning" title="演示数据">
          当前以 VITE_SESSION_MOCK=true 展示 MOCK 占位数据（state / allowedActions 非真实）；关闭该开关后走真实 GET /api/v1/dev/sessions/:id。
        </Alert>
      )}

      <nav className="flex flex-wrap items-center" aria-label="阶段导航">
        {STAGES.map((stage, i) => {
          const { done, current, clickable } = stageView(currentStage, i);
          const dot = done ? (
            <span aria-hidden="true">✓</span>
          ) : (
            <span aria-hidden="true">{i + 1}</span>
          );
          const label = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
                  done && 'border-primary bg-primary text-primary-foreground',
                  current && 'border-primary text-foreground',
                  !done && !current && 'border-border text-muted-foreground',
                )}
              >
                {dot}
              </span>
              <span className={cn('text-sm', current ? 'font-semibold' : '', !done && !current ? 'text-muted-foreground' : '')}>
                {stage.label}
              </span>
              {current && <span className="text-xs text-muted-foreground">（当前）</span>}
            </>
          );
          return (
            <React.Fragment key={stage.gate}>
              <button
                type="button"
                disabled={!clickable}
                aria-current={current ? 'step' : undefined}
                title={done ? '查看历史版本（只读）' : current ? '当前阶段' : '未开始'}
                onClick={clickable ? () => setActiveStage(i) : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-sm px-1 py-1 text-left',
                  clickable && 'cursor-pointer hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  !clickable && 'cursor-default',
                )}
              >
                {label}
              </button>
              {i < STAGES.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn('mx-2 h-px w-6 shrink-0', i < currentStage ? 'bg-primary' : 'bg-border')}
                />
              )}
            </React.Fragment>
          );
        })}
      </nav>

      <Card className="space-y-3 p-6">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">{viewing.label} · {artifact.title}</h2>
          {activeStage !== currentStage && (
            <>
              <Badge tone="neutral">历史版本（只读）</Badge>
              <Button variant="ghost" size="sm" onClick={() => setActiveStage(currentStage)}>返回当前阶段</Button>
            </>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{artifact.summary}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {artifact.items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">护栏动作（按服务端 allowedActions 控制禁用态）</span>
          {guard ? (
            <Button
              size="sm"
              variant="default"
              disabled={guardDisabled}
              title={guardDisabled ? '当前状态或权限不允许该操作' : undefined}
            >
              {guard.label}
            </Button>
          ) : (
            <span className="text-sm text-muted-foreground">该阶段无护栏动作</span>
          )}
        </div>
        <div className="text-xs text-muted-foreground">
          当前允许动作：{session.allowedActions.length ? session.allowedActions.join('、') : '无'}
        </div>
      </Card>
    </div>
  );
}
