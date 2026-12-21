import * as React from 'react';
import { Alert, Badge, Button, Card, Skeleton, Table } from './components';
import { cn } from './cn';

/**
 * 线框 DSL 的纯函数渲染器（W1-04 / §7.5）。
 * 只消费白名单块与 spec 字段 key；无脚本 / HTML 注入；不渲染假数据。
 */

export type Tone = 'neutral' | 'info' | 'warning' | 'danger' | 'success';
export type PageType = 'list' | 'form' | 'detail' | 'action-dialog';
export type ColumnFormat = 'text' | 'date' | 'datetime' | 'money' | 'integer' | 'user' | 'file' | 'status';

export interface FieldRef {
  field: string;
  label?: string;
  required?: boolean;
  readonly?: boolean;
  placeholder?: string;
}

export interface Column {
  field: string;
  label?: string;
  format?: ColumnFormat;
}

export interface ActionRef {
  action: string;
  label: string;
  capabilityKey?: string;
  variant?: 'default' | 'secondary' | 'outline' | 'ghost' | 'danger';
  confirm?: string;
}

export type StatusState = { value: string; label?: string; tone?: Tone };

export type Block =
  | { type: 'fields'; title?: string; fields: FieldRef[]; columns?: 1 | 2 }
  | { type: 'table'; title?: string; columns: Column[]; rowActions?: ActionRef[]; emptyText?: string; pagination?: { pageSize: number } }
  | { type: 'status-badge'; title?: string; field: string; states?: StatusState[] }
  | { type: 'action-bar'; title?: string; actions: ActionRef[] }
  | { type: 'comment-list'; title?: string; field: string }
  | { type: 'attachment-list'; title?: string; field: string; maxCount?: number; accept?: string[] }
  | { type: 'notice'; tone: Tone; text: string }
  | { type: string; [key: string]: unknown };

export interface WireframePage {
  key: string;
  type: PageType;
  title: string;
  capabilityKey?: string;
  route?: string;
  blocks: Block[];
}

export interface TransitionSpec {
  action: string;
  from: string[];
  permissionCode?: string;
  ownerOnly?: boolean;
}

/** 生成时 spec 的最小投影；由 wireframe 编译期产出，渲染时缺失则动作一律不渲染。 */
export interface ActionSpec {
  transitions?: TransitionSpec[];
  capabilities?: Array<{ key: string; permissionCode?: string }>;
  stateField?: string;
  states?: string[];
  fields?: Array<{ key: string; label?: string; required?: boolean; type?: string; readonly?: boolean }>;
}

export interface RenderContext {
  data?: unknown;
  actions?: Record<string, (...args: unknown[]) => void>;
  state?: Record<string, unknown>;
  permissions?: readonly string[];
  /** 当前用户 id，供 ownerOnly 判定。 */
  currentUserId?: string;
  loading?: boolean;
  error?: { code: string; message?: string };
}

const BUILTIN_ACTIONS = new Set(['create', 'view', 'cancel']);

/**
 * action-bar 渲染三条件：状态 ∈ transition.from、权限 ⊇ permissionCode、ownerOnly 需 createdBy 一致。
 * spec 缺失（或 transition / 权限码无法确定）时保守不渲染，不禁用置灰。
 */
export function shouldRenderAction(
  action: ActionRef,
  ctx: RenderContext,
  spec?: ActionSpec,
): boolean {
  if (!spec) return false;

  const statusField = spec.stateField ?? 'status';
  const status = ctx.state?.[statusField] ?? readFromData(ctx.data, statusField);
  const transition = spec.transitions?.find((t) => t.action === action.action);
  const builtin = BUILTIN_ACTIONS.has(action.action);

  if (!builtin) {
    if (!transition) return false;
    if (!transition.from.includes(String(status ?? ''))) return false;
  }

  const capability = spec.capabilities?.find((c) => c.key === action.capabilityKey);
  const permissionCode = capability?.permissionCode ?? transition?.permissionCode;
  if (permissionCode) {
    if (!ctx.permissions?.includes(permissionCode)) return false;
  } else if (!builtin) {
    return false;
  }

  const ownerOnly = transition?.ownerOnly === true;
  if (ownerOnly) {
    const createdBy = ctx.state?.createdBy ?? readFromData(ctx.data, 'createdBy');
    if (!ctx.currentUserId || createdBy == null || String(createdBy) !== String(ctx.currentUserId)) return false;
  }

  return true;
}

function readFromData(data: unknown, key: string): unknown {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return (data as Record<string, unknown>)[key];
  }
  return undefined;
}

const ERROR_TEXT: Record<string, string> = {
  forbidden: '无权限查看',
  not_found: '不存在或无权访问',
  app_unavailable: '应用暂不可用',
};

function errorText(error: NonNullable<RenderContext['error']>): string {
  return ERROR_TEXT[error.code] ?? error.message ?? '加载失败';
}

function rowsOf(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)) {
    return (data as { items: Record<string, unknown>[] }).items;
  }
  return [];
}

function valueText(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'object') {
    if (Array.isArray(value)) return value.length ? `${value.length} 项` : '—';
    const record = value as Record<string, unknown>;
    return String(record.label ?? record.name ?? record.id ?? '—');
  }
  return String(value);
}

function renderFields(block: Extract<Block, { type: 'fields' }>, ctx: RenderContext): React.ReactNode {
  const cols = block.columns === 2 ? 'grid-cols-2' : 'grid-cols-1';
  return (
    <div key="fields" className="space-y-2">
      {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
      <div className={cn('grid gap-x-6 gap-y-3', cols)}>
        {block.fields.map((field) => (
          <div key={field.field} className="space-y-1">
            <span className="text-xs text-muted-foreground">{field.label ?? field.field}{field.required ? ' *' : ''}</span>
            {ctx.loading ? (
              <Skeleton className="h-4 w-2/3" />
            ) : (
              <div className="text-sm">{valueText(readFromData(ctx.data, field.field))}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function renderTable(block: Extract<Block, { type: 'table' }>, ctx: RenderContext): React.ReactNode {
  const columns = block.columns.map((col) => ({ key: col.field, header: col.label ?? col.field }));
  if (ctx.loading) {
    return (
      <div key="table" className="space-y-2" aria-busy="true">
        {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
        <Table
          columns={columns}
          rows={[0, 1, 2].map(() => Object.fromEntries(block.columns.map((c) => [c.field, null])) as Record<string, unknown>)}
        />
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-4 w-full" />)}
        </div>
      </div>
    );
  }
  const rows = rowsOf(ctx.data).map((row) =>
    Object.fromEntries(
      block.columns.map((col) => [col.field, valueText(row[col.field])]),
    ) as Record<string, string>,
  );
  return (
    <div key="table" className="space-y-2">
      {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
      <Table columns={columns} rows={rows} emptyText={block.emptyText ?? '暂无数据'} />
    </div>
  );
}

function renderStatusBadge(block: Extract<Block, { type: 'status-badge' }>, ctx: RenderContext): React.ReactNode {
  const toneFor = (value: string): Tone => {
    const override = block.states?.find((s) => s.value === value);
    if (override?.tone) return override.tone;
    const map: Record<string, Tone> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger', WITHDRAWN: 'neutral' };
    return map[value] ?? 'neutral';
  };
  const labelFor = (value: string): string => block.states?.find((s) => s.value === value)?.label ?? value;
  const raw = ctx.state?.[block.field] ?? readFromData(ctx.data, block.field);
  return (
    <div key="status-badge" className="flex items-center gap-2">
      {block.title && <span className="text-xs text-muted-foreground">{block.title}</span>}
      {ctx.loading ? (
        <Skeleton className="h-5 w-16 rounded-full" />
      ) : raw == null || raw === '' ? (
        <span className="text-sm">—</span>
      ) : (
        <Badge tone={toneFor(String(raw))}>{labelFor(String(raw))}</Badge>
      )}
    </div>
  );
}

function renderActionBar(block: Extract<Block, { type: 'action-bar' }>, ctx: RenderContext, spec?: ActionSpec): React.ReactNode {
  const visible = block.actions.filter((action) => shouldRenderAction(action, ctx, spec));
  if (visible.length === 0) return null;
  return (
    <div key="action-bar" className="flex flex-wrap items-center gap-2">
      {block.title && <span className="text-xs text-muted-foreground">{block.title}</span>}
      {visible.map((action) => (
        <Button
          key={action.action}
          variant={action.variant ?? 'default'}
          onClick={() => {
            if (action.confirm && !window.confirm(action.confirm)) return;
            ctx.actions?.[action.action]?.();
          }}
        >
          {action.label}
        </Button>
      ))}
      <Button variant="ghost" onClick={() => ctx.actions?.cancel?.()}>取消</Button>
    </div>
  );
}

function renderListBlock(block: Extract<Block, { type: 'comment-list' | 'attachment-list' }>, ctx: RenderContext): React.ReactNode {
  const isAttachment = block.type === 'attachment-list';
  const raw = readFromData(ctx.data, block.field);
  const count = Array.isArray(raw) ? raw.length : 0;
  const labels = Array.isArray(raw)
    ? raw.map((item) => valueText(item)).join('、')
    : '';
  return (
    <div key={block.type} className="space-y-1">
      {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
      {ctx.loading ? (
        <Skeleton className="h-4 w-1/2" />
      ) : count === 0 ? (
        <p className="text-sm text-muted-foreground">{isAttachment ? '暂无附件' : '暂无评论'}</p>
      ) : (
        <p className="text-sm">{isAttachment ? `${count} 个附件` : `${count} 条评论`}{labels ? `：${labels}` : ''}</p>
      )}
    </div>
  );
}

function renderBlock(block: Block, ctx: RenderContext, spec?: ActionSpec): React.ReactNode {
  switch (block.type) {
    case 'fields':
      return renderFields(block as Extract<Block, { type: 'fields' }>, ctx);
    case 'table':
      return renderTable(block as Extract<Block, { type: 'table' }>, ctx);
    case 'status-badge':
      return renderStatusBadge(block as Extract<Block, { type: 'status-badge' }>, ctx);
    case 'action-bar':
      return renderActionBar(block as Extract<Block, { type: 'action-bar' }>, ctx, spec);
    case 'comment-list':
    case 'attachment-list':
      return renderListBlock(block as Extract<Block, { type: 'comment-list' | 'attachment-list' }>, ctx);
    case 'notice': {
      const notice = block as Extract<Block, { type: 'notice' }>;
      const alertTone = notice.tone === 'neutral' ? 'info' : notice.tone;
      return <Alert key="notice" tone={alertTone}>{notice.text}</Alert>;
    }
    default:
      return <Alert key={`unknown-${String(block.type)}`} tone="warning" title="未知块">该块暂不支持渲染</Alert>;
  }
}

/**
 * 纯函数渲染入口。ctx.error 优先于其他状态；ctx.loading 触发内建骨架；
 * ctx.data 缺省时只渲染表头 / 标签 / 占位符，不渲染任何假数据。
 */
export function render(page: WireframePage, ctx: RenderContext, spec?: ActionSpec): React.ReactNode {
  if (ctx.error) {
    return <Alert tone="danger" title={errorText(ctx.error)}>{ctx.error.message}</Alert>;
  }
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">{page.title}</h2>
      {page.blocks.map((block, index) => (
        <React.Fragment key={index}>{renderBlock(block, ctx, spec)}</React.Fragment>
      ))}
    </Card>
  );
}

export const PageRenderer = { render, shouldRenderAction };
