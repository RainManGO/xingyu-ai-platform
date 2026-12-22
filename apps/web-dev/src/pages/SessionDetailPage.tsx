import * as React from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert, Badge, Button, Card, Skeleton, cn, Textarea,
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@xingyu/ui';
import type {
  DevSessionDetail, DevSessionMessage, MessagesSendResult, ModuleSpecVersionDto, Page,
} from '@xingyu/api-types';
import { apiFetch, ApiError, ERROR_MESSAGES } from '../api/client';
import { ENDPOINTS } from './endpoints';

/**
 * 会话详情：单页分阶段 G1→G5。按真实 state 映射阶段，allowedActions 决定动作可用性，
 * 消息区 + ModuleSpec 草稿区走真实端点；未落盘时以空/错误态呈现，不伪造数据。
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

const SPEC_MAX_BYTES = 64 * 1024;

/** POST messages 响应归一化：顶层字段即本轮用户消息（兼容旧单条响应），另带 assistant/spec/missingItems。 */
export function normalizeSendResult(raw: unknown): MessagesSendResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  // 权威形状：顶层 id/sessionId/role/content/createdAt + assistant 必返。
  if (
    typeof obj.id === 'string' && typeof obj.content === 'string' &&
    obj.assistant && typeof obj.assistant === 'object' &&
    Array.isArray(obj.missingItems)
  ) {
    return raw as MessagesSendResult;
  }
  // 兼容旧后端单条用户消息（无 assistant/spec）。
  if (
    typeof obj.id === 'string' && typeof obj.content === 'string' &&
    (obj.role === 'user' || obj.role === undefined)
  ) {
    return {
      ...(obj as unknown as DevSessionMessage),
      assistant: { id: '', sessionId: '', role: 'assistant', content: '', createdAt: '' },
      spec: null,
      missingItems: [],
    };
  }
  return null;
}

/** 发送消息失败文案：503 模型不可用给降级提示（不丢输入）；其余按 C7 文案。 */
export function sendErrorOf(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'model_unavailable') {
      return '模型未配置或暂不可用，可重试，或在下方手工填写规约';
    }
    return ERROR_MESSAGES[err.code] ?? err.message;
  }
  return '发送失败，请稍后重试';
}

/** 规约保存入参校验：content 必须是 JSON 对象且序列化 ≤64KB；missingItems ≤20 条、每条 1–200 字。 */
export function validateSpecInput(content: unknown, missingItems: string[]): string | null {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return '规约内容须为 JSON 对象';
  let bytes: number;
  try { bytes = new TextEncoder().encode(JSON.stringify(content)).length; } catch { return '规约内容无法序列化'; }
  if (bytes > SPEC_MAX_BYTES) return '规约内容不得超过 64KB';
  if (missingItems.length > 20) return '缺失项不得超过 20 条';
  if (missingItems.some((s) => !s.trim() || s.length > 200)) return '每条缺失项须为 1–200 个字符';
  return null;
}

/** JSON 文本 → 对象；本地解析失败返回消息，不发起请求。 */
export function parseSpecText(text: string): { content?: Record<string, unknown>; error?: string } {
  if (new TextEncoder().encode(text).length > SPEC_MAX_BYTES) return { error: '规约内容不得超过 64KB' };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { error: '规约内容不是合法 JSON' }; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: '规约内容须为 JSON 对象' };
  return { content: parsed as Record<string, unknown> };
}

/** 确认错误文案：409 冲突/守卫不满足、422 校验失败、artifact_immutable 等按 code 映射。 */
export function confirmErrorOf(err: unknown): string {
  if (!(err instanceof ApiError)) return '确认失败，请稍后重试';
  if (err.fieldErrors?.length) return err.fieldErrors.map((e) => `${e.field}: ${e.message}`).join('；');
  if (err.code === 'conflict') return '规约存在缺失项或未通过校验，请补全后再确认';
  return ERROR_MESSAGES[err.code] ?? err.message;
}

function stageIndexOf(state: string): number {
  const index = STAGES.findIndex((s) => (s.states as readonly string[]).includes(state));
  return index >= 0 ? index : 0;
}

/** 阶段条单步状态：已完成可点看历史；当前/未开始不可点。 */
export function stageView(currentStage: number, i: number): { done: boolean; current: boolean; clickable: boolean } {
  return { done: i < currentStage, current: i === currentStage, clickable: i < currentStage };
}

/** 会话详情加载错误分类：404 → 会话不存在；其它 → 错误态文案（不静默回退 MOCK）。 */
export function sessionLoadErrorOf(err: unknown): { notFound: boolean; message: string } {
  if (err instanceof ApiError && err.code === 'not_found') {
    return { notFound: true, message: '会话不存在' };
  }
  return { notFound: false, message: err instanceof ApiError ? err.message : '会话详情加载失败，请稍后重试' };
}

/** 显式 MOCK 标记：仅当 VITE_SESSION_MOCK=true 时启用；默认关闭，不影响真实路径。 */
const FORCE_MOCK = import.meta.env.VITE_SESSION_MOCK === 'true';

interface SessionData {
  state: string;
  allowedActions: string[];
}

export function SessionDetailPage() {
  const { id } = useParams();
  const [session, setSession] = React.useState<SessionData | null>(null);
  const [usingMock, setUsingMock] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [notFound, setNotFound] = React.useState(false);
  const [activeStage, setActiveStage] = React.useState(0);
  const [messages, setMessages] = React.useState<DevSessionMessage[]>([]);
  const [messagesError, setMessagesError] = React.useState<string | null>(null);
  const [input, setInput] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [sendError, setSendError] = React.useState<string | null>(null);
  const [spec, setSpec] = React.useState<ModuleSpecVersionDto | null>(null);
  const [specMissing, setSpecMissing] = React.useState(false);
  const [specError, setSpecError] = React.useState<string | null>(null);
  const [specEditing, setSpecEditing] = React.useState(false);
  const [specDraft, setSpecDraft] = React.useState('');
  const [specSaving, setSpecSaving] = React.useState(false);
  const [specErrors, setSpecErrors] = React.useState<string[]>([]);
  const [confirming, setConfirming] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const confirmTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  // 同一轮确认失败重试复用同一 key（服务端同 key 重放原响应，不同 body 409）。
  const [confirmKey, setConfirmKey] = React.useState<string | null>(null);

  const isDraft = session?.state === 'DRAFT';
  const canEditSpec = isDraft && !!session?.allowedActions.includes('editSpec');
  const canConfirmSpec = isDraft && !!session?.allowedActions.includes('confirmSpec');
  const hasMissingItems = (spec?.missingItems.length ?? 0) > 0;

  const reloadSession = React.useCallback(() => {
    if (!id) return Promise.resolve();
    return apiFetch<DevSessionDetail>(ENDPOINTS.sessionDetail(id)).then((r) => {
      setSession({ state: r.state, allowedActions: r.allowedActions ?? [] });
      setActiveStage(stageIndexOf(r.state));
    });
  }, [id]);

  const reloadMessages = React.useCallback(() => {
    if (!id) return Promise.resolve();
    setMessagesError(null);
    return apiFetch<Page<DevSessionMessage>>(ENDPOINTS.listMessages(id))
      .then((r) => { setMessages(r.items); }) // created_at ASC, id ASC（对话流正序，不反转）
      .catch((err: unknown) => {
        setMessagesError(err instanceof ApiError && err.code === 'not_found' ? null : (err instanceof ApiError ? err.message : '消息加载失败'));
      });
  }, [id]);

  const reloadSpec = React.useCallback(() => {
    if (!id) return Promise.resolve();
    setSpecError(null);
    setSpecMissing(false);
    return apiFetch<ModuleSpecVersionDto>(ENDPOINTS.getSpec(id))
      .then((r) => { setSpec(r); setSpecDraft(JSON.stringify(r.content, null, 2)); })
      .catch((err: unknown) => {
        // 404 = 无任何规约版本 → 空草稿态，手工填写入口，不弹错误。
        if (err instanceof ApiError && err.code === 'not_found') { setSpec(null); setSpecMissing(true); }
        else setSpecError(err instanceof ApiError ? err.message : '规约草稿加载失败');
      });
  }, [id]);

  React.useEffect(() => {
    let mounted = true;
    setSession(null);
    setLoadError(null);
    setNotFound(false);
    setMessages([]);
    setSpec(null);
    if (FORCE_MOCK) {
      setSession({ state: 'PLAN_GENERATED', allowedActions: ['commentPlan', 'confirmPlan'] });
      setActiveStage(stageIndexOf('PLAN_GENERATED'));
      setUsingMock(true);
      return () => { mounted = false; };
    }
    apiFetch<DevSessionDetail>(ENDPOINTS.sessionDetail(id ?? ''))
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

  React.useEffect(() => {
    if (!session || usingMock) return;
    void reloadMessages();
    void reloadSpec();
  }, [session, usingMock, reloadMessages, reloadSpec]);

  async function send() {
    if (sending || !id) return;
    const content = input.trim();
    if (!content) { setSendError('请输入内容'); return; }
    if (content.length > 4000) { setSendError('消息最多 4000 字'); return; }
    setSending(true);
    setSendError(null);
    try {
      const raw: unknown = await apiFetch(ENDPOINTS.sendMessage(id), {
        method: 'POST', body: JSON.stringify({ content }),
      });
      const result = normalizeSendResult(raw);
      if (result) {
        // 顶层字段即本轮用户消息；追加 assistant（必返），丢弃占位空 assistant（旧单条兼容）。
        const userMessage: DevSessionMessage = {
          id: result.id, sessionId: result.sessionId, role: result.role,
          content: result.content, createdAt: result.createdAt,
        };
        setMessages((prev) => [
          ...prev,
          userMessage,
          ...(result.assistant.id ? [result.assistant] : []),
        ]);
        if (result.spec) setSpec(result.spec);
        setInput('');
      } else {
        void reloadMessages();
      }
      void reloadSpec();
    } catch (err: unknown) {
      // 503：不落任何消息/规约，保留输入与现有草稿，提示可重试或手工填写。
      setSendError(sendErrorOf(err));
    } finally {
      setSending(false);
    }
  }

  async function saveSpec() {
    if (specSaving || !id) return;
    const parsed = parseSpecText(specDraft);
    if (parsed.error) { setSpecErrors([parsed.error]); return; }
    const validationError = validateSpecInput(parsed.content, spec?.missingItems ?? []);
    if (validationError) { setSpecErrors([validationError]); return; }
    setSpecSaving(true);
    setSpecErrors([]);
    try {
      const updated = await apiFetch<ModuleSpecVersionDto>(ENDPOINTS.patchSpec(id), {
        method: 'PATCH',
        body: JSON.stringify({ content: parsed.content, missingItems: spec?.missingItems ?? [] }),
      });
      setSpec(updated);
      setSpecDraft(JSON.stringify(updated.content, null, 2));
      setSpecEditing(false);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.fieldErrors?.length) {
        setSpecErrors(err.fieldErrors.map((e) => `${e.field}: ${e.message}`));
      } else {
        setSpecErrors([err instanceof ApiError ? (ERROR_MESSAGES[err.code] ?? err.message) : '保存失败，请稍后重试']);
      }
    } finally {
      setSpecSaving(false);
    }
  }

  async function confirmSpecDraft() {
    if (confirming || !id || hasMissingItems || !spec) return;
    setConfirming(true);
    setConfirmOpen(false);
    setActionError(null);
    // 新确认轮次生成新 key；失败重试复用同一 key（同 key 重放原响应）。
    const key = confirmKey ?? (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 14)}`);
    setConfirmKey(key);
    try {
      const r = await apiFetch<{ state: string; spec: ModuleSpecVersionDto }>(ENDPOINTS.confirmSpec(id), {
        method: 'POST', body: '{}',
      }, { idempotencyKey: key });
      setSpec(r.spec);
      setSpecDraft(JSON.stringify(r.spec.content, null, 2));
      await reloadSession();
      void reloadSpec();
    } catch (err: unknown) {
      setActionError(confirmErrorOf(err));
      void reloadSession();
    } finally {
      setConfirming(false);
    }
  }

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
          当前以 VITE_SESSION_MOCK=true 展示 MOCK 占位数据；关闭该开关后走真实 GET /api/v1/dev/sessions/:id。
        </Alert>
      )}

      <nav className="flex flex-wrap items-center" aria-label="阶段导航">
        {STAGES.map((stage, i) => {
          const { done, current, clickable } = stageView(currentStage, i);
          const dot = done ? <span aria-hidden="true">✓</span> : <span aria-hidden="true">{i + 1}</span>;
          const label = (
            <>
              <span aria-hidden="true" className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
                done && 'border-primary bg-primary text-primary-foreground',
                current && 'border-primary text-foreground',
                !done && !current && 'border-border text-muted-foreground',
              )}>{dot}</span>
              <span className={cn('text-sm', current ? 'font-semibold' : '', !done && !current ? 'text-muted-foreground' : '')}>{stage.label}</span>
              {current && <span className="text-xs text-muted-foreground">（当前）</span>}
            </>
          );
          return (
            <React.Fragment key={stage.gate}>
              <Button
                variant="ghost"
                size="sm"
                disabled={!clickable}
                aria-current={current ? 'step' : undefined}
                title={done ? '查看历史版本（只读）' : current ? '当前阶段' : '未开始'}
                onClick={clickable ? () => setActiveStage(i) : undefined}
                className={cn('flex items-center gap-2 px-1 py-1 text-left', !clickable && 'cursor-default')}
              >{label}</Button>
              {i < STAGES.length - 1 && (
                <span aria-hidden="true" className={cn('mx-2 h-px w-6 shrink-0', i < currentStage ? 'bg-primary' : 'bg-border')} />
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {/* 对话区：仅 DRAFT 可对话 */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">对话（G1 规约）</h2>
          {!isDraft && <Badge tone="neutral">仅 DRAFT 状态可对话</Badge>}
        </div>
        <div className="max-h-80 space-y-2 overflow-y-auto rounded-md border p-3" aria-label="会话消息">
          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">{messagesError ?? '描述你要开发的应用…'}</p>
          ) : messages.map((m) => (
            <div key={m.id} className={cn('max-w-[85%] rounded-md px-3 py-2 text-sm', m.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-muted')}>
              <span className="block text-xs opacity-70">{m.role === 'user' ? '我' : m.role === 'assistant' ? '助手' : '系统'}</span>
              <span className="whitespace-pre-wrap">{m.content}</span>
            </div>
          ))}
        </div>
        {sendError && <Alert tone="danger">{sendError}</Alert>}
        {isDraft && !usingMock ? (
          <div className="space-y-2">
            <Textarea
              className="min-h-20"
              placeholder="描述你要开发的应用…（Enter 发送，Shift+Enter 换行）"
              value={input}
              maxLength={4000}
              disabled={sending}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
            />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{input.length}/4000</span>
              <Button size="sm" onClick={() => void send()} disabled={sending || !input.trim()}>{sending ? '发送中…' : '发送'}</Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">当前状态不可发送消息（仅 DRAFT 可对话）。</p>
        )}
      </Card>

      {/* ModuleSpec 草稿区 */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">规约草稿（G1）</h2>
          {spec && <Badge tone={spec.status === 'confirmed' ? 'success' : 'neutral'}>v{spec.version} · {spec.status}</Badge>}
        </div>
        {specError ? (
          <Alert tone="danger" title={specError}>请稍后重试。</Alert>
        ) : !spec ? (
          <p className="text-sm text-muted-foreground">
            {specMissing ? '暂无规约草稿，可在下方手工填写规约。' : '规约草稿加载中…'}
          </p>
        ) : specEditing ? (
          <div className="space-y-2">
            <Textarea
              className="min-h-32 font-mono text-xs"
              value={specDraft}
              onChange={(e) => setSpecDraft(e.target.value)}
              aria-label="规约草稿内容"
              disabled={specSaving}
            />
            {specErrors.length > 0 && (
              <Alert tone="danger" title="保存失败">
                <ul className="list-disc pl-4">{specErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>
              </Alert>
            )}
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void saveSpec()} disabled={specSaving}>{specSaving ? '保存中…' : '保存草稿'}</Button>
              <Button size="sm" variant="outline" onClick={() => setSpecEditing(false)} disabled={specSaving}>取消</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap">{JSON.stringify(spec.content, null, 2)}</pre>
            <p className="text-xs text-muted-foreground">内容哈希：{spec.contentHash}</p>
            {hasMissingItems && (
              <div className="text-xs">
                <span>缺失项（补全前不可确认）：</span>
                <ul className="list-disc pl-4">{spec.missingItems.map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {canEditSpec && <Button size="sm" variant="outline" onClick={() => { setSpecDraft(JSON.stringify(spec.content, null, 2)); setSpecErrors([]); setSpecEditing(true); }}>编辑草稿</Button>}
              {canConfirmSpec && <Button size="sm" onClick={(e) => { confirmTriggerRef.current = e.currentTarget; setConfirmOpen(true); }} disabled={confirming || hasMissingItems} title={hasMissingItems ? '请先补全缺失项' : undefined}>{confirming ? '确认中…' : 'G1 确认规约'}</Button>}
              {spec.status === 'confirmed' && <Badge tone="success">规约已确认并冻结，下一步：生成技术方案</Badge>}
            </div>
          </div>
        )}
        {actionError && <Alert tone="danger">{actionError}</Alert>}
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">护栏动作（按服务端 allowedActions 控制禁用态）</span>
          {guard ? (
            <Button size="sm" variant="default" disabled={guardDisabled} title={guardDisabled ? '当前状态或权限不允许该操作' : undefined}>{guard.label}</Button>
          ) : (
            <span className="text-sm text-muted-foreground">该阶段无护栏动作</span>
          )}
        </div>
        <div className="text-xs text-muted-foreground">
          当前允许动作：{session.allowedActions.length ? session.allowedActions.join('、') : '无'}
        </div>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const el = confirmTriggerRef.current;
            if (el?.isConnected) el.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>确认规约（G1）</AlertDialogTitle>
            <AlertDialogDescription>
              确认后规约将冻结（版本 v{spec?.version}），后续修改需走正式退回流程。是否继续？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmSpecDraft()} disabled={confirming}>{confirming ? '确认中…' : '确认规约'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
