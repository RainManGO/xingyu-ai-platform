import * as React from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  hasDevPermission,
  Input,
  Label,
  Textarea,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from '@xingyu/ui';
import type {
  ConfirmExecuteRequest,
  PortalConfirmation,
  PortalMenuItem,
  PortalRouteRequest,
  PortalRouteResult,
} from '@xingyu/api-types';
import { useAuth } from '../auth';
import { apiFetch, ApiError, ERROR_MESSAGES } from '../api/client';
import {
  MOCK_EXAMPLES,
  MOCK_MENU,
  PORTAL_MOCK_DEFAULT,
  mockPortalExecute,
  mockPortalRoute,
} from './portalMock';

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `idem-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

function isSafeRoute(route?: string): boolean {
  return typeof route === 'string' && route.startsWith('/') && !route.startsWith('//') && !route.includes('\\');
}

/** 路由失败 → 展示文案与色调；429 走 warning，其余 danger 且只用通用文案（不暴露后端细节）。 */
export function routeErrorOf(err: unknown): { text: string; tone: 'warning' | 'danger' } {
  if (err instanceof ApiError && err.code === 'rate_limited') {
    return { text: '操作太快，请稍后再试', tone: 'warning' };
  }
  return { text: '服务暂不可用，请稍后重试', tone: 'danger' };
}

/** 提交前校验审批意见：必填缺失 / 超 500 字 → 可读提示（不提交、不核销确认单）。 */
export function validateComment(raw: string, required: boolean): string | null {
  const trimmed = raw.trim();
  if (required && !trimmed) return '请填写审批意见';
  if (trimmed.length > 500) return '审批意见最多 500 字';
  return null;
}

/** execute 失败文案：409 已被审批不关弹窗可重试；429 限流稍后重试；其余按 ERROR_MESSAGES 或通用提示。 */
export function executeErrorOf(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'conflict') return '已被审批，请刷新后查看最新状态';
    if (err.code === 'rate_limited') return '操作太快，请稍后再试';
    return err.message;
  }
  return '执行结果未确认，请到出差申请详情核对后再试';
}

/** 门户首页：⌘K 命令框 + 五态结果 + 授权菜单兜底 + D-C 切换入口。 */
export function PortalHome() {
  const { permissions } = useAuth();
  const showDev = hasDevPermission(permissions);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [mock, setMock] = React.useState(PORTAL_MOCK_DEFAULT);
  const [query, setQuery] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [result, setResult] = React.useState<PortalRouteResult | null>(null);
  const [routeError, setRouteError] = React.useState<{ text: string; tone: 'warning' | 'danger' } | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [menu, setMenu] = React.useState<PortalMenuItem[]>(mock ? MOCK_MENU : []);
  const [commandOpen, setCommandOpen] = React.useState(false);
  const routeAbortRef = React.useRef<AbortController | null>(null);
  const confirmOpen = result?.type === 'confirm_action' && !!result.confirmation;
  const confirmOpenRef = React.useRef(false);
  confirmOpenRef.current = confirmOpen;
  const confirmJustClosedRef = React.useRef(false);

  // 授权菜单兜底（真实接口失败不阻塞命令框）。
  React.useEffect(() => {
    if (mock) {
      setMenu(MOCK_MENU);
      return;
    }
    let active = true;
    apiFetch<PortalMenuItem[] | { items: PortalMenuItem[] }>('/api/v1/portal/menu')
      .then((r) => { if (active) setMenu(Array.isArray(r) ? r : r.items ?? []); })
      .catch(() => { if (active) setMenu([]); });
    return () => { active = false; };
  }, [mock]);

  // ⌘K / Ctrl+K 唤起，Esc 关闭。
  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(true);
        inputRef.current?.focus();
        return;
      }
      if (e.key === 'Escape') {
        // 弹窗打开或刚由弹窗关闭（同一次 Esc 冒泡到 window）时不处理全局 Esc，
        // 由 Radix Dialog 关闭并把焦点归还搜索框；避免 blur 抢走焦点。
        if (confirmOpenRef.current || confirmJustClosedRef.current) return;
        // Esc 取消正在理解的路由请求（保留确认弹窗，避免误触取消副作用）。
        routeAbortRef.current?.abort();
        routeAbortRef.current = null;
        setLoading(false);
        setCommandOpen(false);
        setResult((prev) => (prev?.type === 'confirm_action' ? prev : null));
        setRouteError(null);
        inputRef.current?.blur();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // navigate：提示后跳应用页壳 / 目标路由。
  React.useEffect(() => {
    if (result?.type !== 'navigate') return;
    if (!isSafeRoute(result.route)) return;
    const timer = window.setTimeout(() => location.assign(result.route as string), 600);
    return () => window.clearTimeout(timer);
  }, [result]);

  async function routeQuery(text: string, mockOverride?: boolean) {
    const q = text.trim();
    if (!q || loading) return;
    const useMock = mockOverride ?? mock;
    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;
    setQuery(q);
    setLoading(true);
    setRouteError(null);
    setSuccess(null);
    setResult(null);
    try {
      const res: PortalRouteResult = useMock
        ? mockPortalRoute(q)
        : await apiFetch<PortalRouteResult>('/api/v1/portal/route', {
            method: 'POST',
            body: JSON.stringify({ utterance: q } satisfies PortalRouteRequest),
            signal: controller.signal,
          });
      if (!controller.signal.aborted) setResult(res);
    } catch (err) {
      if (controller.signal.aborted) return; // Esc 取消：无提示、无副作用
      setRouteError(routeErrorOf(err));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void routeQuery(query);
  }

  function closeConfirm() {
    confirmJustClosedRef.current = true;
    window.setTimeout(() => { confirmJustClosedRef.current = false; }, 0);
    setResult(null);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">星宇AI · 门户</h1>
          <p className="mt-1 text-sm text-muted-foreground">找到你要用的业务能力</p>
        </div>
        <div className="flex items-center gap-2">
          {mock && <Badge tone="warning">MOCK 演示模式</Badge>}
          <Button variant="ghost" size="sm" onClick={() => { setMock((v) => !v); setResult(null); setRouteError(null); }}>
            {mock ? '切换到真实接口' : '切回 MOCK 演示'}
          </Button>
          {showDev && (
            <Button variant="outline" size="sm" onClick={() => location.assign('/dev/')}>
              开发工作台
            </Button>
          )}
        </div>
      </div>

      <form onSubmit={submit} className="space-y-2" role="search">
        <div className="flex items-center gap-2 rounded-md border border-input bg-card px-3 py-2 focus-within:ring-2 focus-within:ring-ring">
          <span aria-hidden="true">⌕</span>
          <Input
            ref={inputRef}
            aria-label="描述你想做的事"
            className="w-full border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
            placeholder="说出你想做的事，例如：我想看我的出差申请 / 通过一下这张出差申请"
            value={query}
            maxLength={500}
            onFocus={() => setCommandOpen(true)}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="rounded border px-1.5 py-0.5 text-xs">⌘K</kbd>
        </div>
        {commandOpen && (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{loading ? '正在理解…' : ''}</span>
            <span>Enter 发送 · Esc 关闭（最多 500 字）</span>
          </div>
        )}
      </form>

      {commandOpen && !result && !loading && !routeError && !success && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">试试：</span>
          {MOCK_EXAMPLES.map((example) => (
            <Button key={example} variant="outline" size="sm" onClick={() => { setQuery(example); void routeQuery(example); }}>
              {example}
            </Button>
          ))}
        </div>
      )}

      {loading && (
        <p role="status" aria-busy="true" className="text-sm text-muted-foreground">正在理解…</p>
      )}

      {routeError && <Alert tone={routeError.tone} title={routeError.tone === 'warning' ? '请求过于频繁' : '操作失败'}>{routeError.text}</Alert>}

      {success && <Alert tone="success" title={success} />}

      {result?.type === 'navigate' && (
        isSafeRoute(result.route) ? (
          <Alert tone="info" title={`已找到：${result.capability?.name ?? '目标页面'} → 正在打开`} />
        ) : (
          <div className="space-y-2">
            <Alert tone="danger" title={ERROR_MESSAGES.app_unavailable} />
            <Button variant="outline" size="sm" onClick={() => setResult(null)}>返回门户</Button>
          </div>
        )
      )}

      {result?.type === 'clarify' && (
        <Card className="space-y-3 p-4">
          <p className="text-sm font-medium">请选择你要使用的功能</p>
          {result.missingParams && result.missingParams.length > 0 && (
            <Alert tone="warning" title={`还需要补充：${result.missingParams.join('、')}`} />
          )}
          <div className="flex flex-wrap gap-2">
            {(result.options ?? []).slice(0, 3).map((option) => (
              <Button key={option.label} variant="outline" onClick={() => void routeQuery(option.label)}>
                {option.label}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {result?.type === 'denied' && (
        <Alert tone="warning" title="你没有权限使用该功能，可从下方菜单进入你有权的功能" />
      )}

      {result?.type === 'fallback' && (
        <Alert
          tone="info"
          title="没找到对应功能，试试下面的菜单"
        >
          {result.degraded ? '智能匹配暂不可用，已切换到菜单' : undefined}
        </Alert>
      )}

      {result?.type === 'confirm_action' && result.confirmation && (
        <ConfirmDialog
          confirmation={result.confirmation}
          mock={mock}
          inputRef={inputRef}
          onCancel={closeConfirm}
          onSuccess={() => {
            setResult(null);
            setSuccess('已通过');
          }}
        />
      )}

      {(!result || result.type !== 'confirm_action') && (
        <MenuSection menu={menu} />
      )}
    </div>
  );
}

function MenuSection({ menu }: { menu: PortalMenuItem[] }) {
  return (
    <Card>
      <CardHeader><CardTitle>授权菜单</CardTitle></CardHeader>
      <CardContent>
        {menu.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无可用的授权菜单</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {menu.map((item) => (
              <li key={item.key} className="flex items-center gap-2">
                {item.type === 'page' && item.route ? (
                  <a
                    className="rounded text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    href={item.route}
                  >
                    {item.name}
                  </a>
                ) : (
                  <>
                    <span>{item.name}</span>
                    <Badge tone="neutral">仅展示，不直接执行</Badge>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** confirm_action 确认弹窗：能力名 + 参数摘要 + 审批意见 + 5 分钟有效期倒计时。 */
function ConfirmDialog({
  confirmation,
  mock,
  inputRef,
  onCancel,
  onSuccess,
}: {
  confirmation: PortalConfirmation;
  mock: boolean;
  inputRef: React.RefObject<HTMLInputElement>;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const expiresAtMs = React.useMemo(() => {
    const parsed = confirmation.expiresAt ? new Date(confirmation.expiresAt).getTime() : NaN;
    return Number.isNaN(parsed) ? Date.now() + 5 * 60 * 1000 : parsed;
  }, [confirmation.expiresAt]);
  const [remaining, setRemaining] = React.useState(() => Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000)));
  const [comment, setComment] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // 同一确认单失败重试复用同一个 Idempotency-Key（服务端按 key 重放/去重）。
  const idempotencyKeyRef = React.useRef(newIdempotencyKey());

  React.useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer); // 卸载清理，避免定时器泄漏
  }, [expiresAtMs]);

  const expired = remaining <= 0;

  function focusSearchInput() {
    const el = inputRef.current;
    if (el?.isConnected) el.focus();
  }

  function scheduleFocusReturn() {
    // 取消/成功会直接卸载弹窗，Radix 的 onCloseAutoFocus 不触发；关闭后异步归还焦点。
    window.setTimeout(focusSearchInput, 0);
  }

  function cancel() {
    if (!mock) {
      // 取消无副作用：只让确认单失效，失败也不阻塞关闭。
      void apiFetch(`/api/v1/portal/actions/confirmations/${encodeURIComponent(confirmation.confirmationId)}/cancel`, {
        method: 'POST',
      }).catch(() => undefined);
    }
    onCancel();
    scheduleFocusReturn();
  }

  // Esc/遮罩关闭由 Radix Dialog 的 onOpenChange 统一处理（见下）。

  async function execute() {
    if (expired) {
      setError('确认已过期，请重新发起');
      return;
    }
    const commentError = validateComment(comment, !!confirmation.commentRequired);
    if (commentError) {
      setError(commentError);
      return;
    }
    setSubmitting(true);
    setError(null);
    const trimmed = comment.trim();
    const body: ConfirmExecuteRequest = {
      confirmationId: confirmation.confirmationId,
      ...(trimmed ? { comment: trimmed } : {}),
    };
    try {
      if (mock) {
        await mockPortalExecute(body);
      } else {
        await apiFetch('/api/v1/portal/actions/execute', {
          method: 'POST',
          body: JSON.stringify(body),
        }, { idempotencyKey: idempotencyKeyRef.current });
      }
      onSuccess();
      scheduleFocusReturn();
    } catch (err) {
      // 失败不核销确认单：保持弹窗打开可重试（同 Idempotency-Key）；429 也只在失败后解锁按钮，不长时间锁死。
      setError(executeErrorOf(err));
      setSubmitting(false);
    }
  }

  const minutes = String(Math.floor(remaining / 60)).padStart(2, '0');
  const seconds = String(remaining % 60).padStart(2, '0');

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting) cancel(); }}>
      <DialogContent
        className="max-w-md"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          focusSearchInput();
        }}
      >
        <DialogHeader>
          <DialogTitle>确认执行</DialogTitle>
          <DialogDescription>
            {confirmation.capabilityName ?? confirmation.capabilityKey}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1 text-sm">
          <p className="text-muted-foreground">参数摘要</p>
          <p className="whitespace-pre-wrap">{confirmation.summary ?? JSON.stringify(confirmation.params ?? {}, null, 2)}</p>
        </div>
        <Label className="block space-y-1 text-sm">
          <span>
            审批意见{confirmation.commentRequired ? ' *' : '（可选）'}
          </span>
          <Textarea
            maxLength={500}
            placeholder={confirmation.commentRequired ? '请填写驳回意见，最多 500 字' : '可选，最多 500 字'}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </Label>
        <p className="text-xs text-muted-foreground" aria-live="polite" aria-atomic="true">
          确认单 5 分钟内有效（剩余 {minutes}:{seconds}）
        </p>
        {expired && <Alert tone="danger" title="确认已过期，请重新发起" />}
        {error && <div role="alert" aria-live="assertive"><Alert tone="danger">{error}</Alert></div>}
        <DialogFooter>
          <Button variant="outline" onClick={cancel} disabled={submitting}>取消</Button>
          <Button onClick={() => void execute()} disabled={submitting || expired}>
            {submitting ? '执行中…' : '确认执行'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
