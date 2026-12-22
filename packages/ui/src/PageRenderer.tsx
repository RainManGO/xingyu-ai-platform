import * as React from 'react';
import { Alert, Badge, Button, Card, Skeleton, Table } from './components';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';
import { Checkbox } from './components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select';
import { Dialog, DialogContentInline, DialogHeader, DialogTitle } from './components/ui/dialog';
import { cn } from './cn';

/**
 * 线框 DSL 的纯函数渲染器（W1-04 / §7.5）。
 * 只消费白名单块与 spec 字段 key；无脚本 / HTML 注入；不渲染假数据；无 dangerouslySetInnerHTML。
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

export type ActionVariant = 'primary' | 'default' | 'danger';

export interface ActionRef {
  action: string;
  label: string;
  capabilityKey?: string;
  variant?: ActionVariant;
  confirm?: boolean;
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
  to?: string;
  permissionCode?: string;
  ownerOnly?: boolean;
  commentField?: string;
  commentRequired?: boolean;
}

export interface FieldDef {
  key: string;
  label?: string;
  required?: boolean;
  type?: string;
  readonly?: boolean;
  options?: Array<{ value: string; label?: string }>;
  fileOptions?: { multiple?: boolean; maxCount?: number };
}

/** 生成时 spec 的最小投影；由 wireframe 编译期产出，渲染时缺失则动作一律不渲染。 */
export interface ActionSpec {
  transitions?: TransitionSpec[];
  capabilities?: Array<{ key: string; permissionCode?: string }>;
  stateField?: string;
  states?: string[];
  fields?: FieldDef[];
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
  /** 同一 wireframe 的 action-dialog 页；confirm: true 动作打开含同名 action 的弹窗。 */
  dialogs?: WireframePage[];
  /** 当前打开的确认弹窗对应动作名（宿主 state；设置后渲染匹配的 DSL action-dialog）。 */
  openDialog?: string;
  /** 点击 confirm: true 动作时通知宿主打开弹窗（renderer 不直接提交、不用 window.confirm）。 */
  onOpenDialog?: (action: ActionRef) => void;
  /** 点击弹窗「取消」（或提交弹窗动作）后通知宿主关闭弹窗。 */
  onCloseDialog?: () => void;
}

/** DSL variant → Button variant：primary 实心主色 / default 描边 / danger 破坏性。 */
export const ACTION_BUTTON_VARIANT = {
  primary: 'default',
  default: 'outline',
  danger: 'destructive',
} as const;

/** 状态 → 统一色调映射（W1-04 §2；label 始终文本呈现，不靠颜色单独表意）。 */
export const STATE_TONE: Record<string, Tone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
};

const BUILTIN_ACTIONS = new Set(['create', 'view', 'cancel']);
const SYSTEM_FIELDS = new Set(['id', 'status', 'version', 'createdAt', 'updatedAt']);
const KNOWN_BLOCKS = new Set(['fields', 'table', 'status-badge', 'action-bar', 'comment-list', 'attachment-list', 'notice']);
const FIELD_REF_KEYS = new Set(['field', 'label', 'required', 'readonly', 'placeholder']);
const PAGE_TYPES = new Set(['list', 'form', 'detail', 'action-dialog']);

const FORMAT_ALLOWED: Record<ColumnFormat, readonly string[]> = {
  text: ['string', 'text', 'enum'],
  date: ['date'],
  datetime: ['datetime'],
  money: ['money', 'integer'],
  integer: ['integer'],
  user: ['userRef'],
  file: ['fileRef'],
  status: ['enum'],
};

/** C7 错误码中文文案（渲染器本地副本，与两端 api/client.ts 保持一致）。 */
const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: '登录状态已过期，请重新登录',
  forbidden: '无权限执行此操作',
  csrf_failed: '请求校验失败，请刷新页面后重试',
  not_found: '资源不存在或无权访问',
  validation_failed: '提交的内容不符合要求，请检查后重试',
  conflict: '操作冲突，请刷新后重试',
  invalid_transition: '当前状态不允许该操作，请刷新后重试',
  guard_plan_not_confirmed: '方案尚未确认，请先完成方案确认',
  guard_code_not_reviewed: '代码尚未通过审查，请先完成代码审查',
  guard_test_not_confirmed: '测试报告尚未确认，请先确认测试报告',
  stale_report: '代码已变更，测试报告已失效，请重新测试',
  hash_mismatch: '产物校验不一致，请刷新后重试',
  artifact_immutable: '产物已冻结，修改需生成新版本',
  artifact_out_of_scope: '生成物超出允许范围',
  deploy_in_progress: '已有部署正在进行，请稍后再试',
  app_unavailable: '应用暂不可用，请稍后重试',
  file_too_large: '文件过大，超出大小限制',
  quota_exceeded: '已达配额上限，请清理后再试',
  rate_limited: '操作太快，请稍后再试',
  model_unavailable: '智能服务暂不可用，请稍后重试',
  internal_error: '服务异常，请稍后重试',
  alias_conflict: '能力别名与已发布能力冲突',
};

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

  // cancel 在 transitions 中按 transition 校验；不在时才按内置动作处理（W1-04 §2.2）。
  const builtinOnly = BUILTIN_ACTIONS.has(action.action) && !(action.action === 'cancel' && transition);

  if (!builtinOnly) {
    if (!transition) return false;
    if (!transition.from.includes(String(status ?? ''))) return false;
  }

  const capability = spec.capabilities?.find((c) => c.key === action.capabilityKey);
  const permissionCode = capability?.permissionCode ?? transition?.permissionCode;
  if (permissionCode) {
    if (!ctx.permissions?.includes(permissionCode)) return false;
  } else if (!builtinOnly) {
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

/** W1-04 §3.2 / §7.4 页面级错误文案（原因 + 下一步；不暴露后端原始 message）。 */
const PAGE_ERROR_TEXT: Record<string, string> = {
  forbidden: '无权限查看，请申请权限后重试',
  not_found: '不存在或无权访问，请核对链接后重试',
  app_unavailable: '应用暂不可用，请稍后重试',
};

function errorText(error: NonNullable<RenderContext['error']>): string {
  return PAGE_ERROR_TEXT[error.code] ?? ERROR_MESSAGES[error.code] ?? '加载失败，请稍后重试';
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
    return String(record.displayName ?? record.label ?? record.name ?? record.id ?? '—');
  }
  return String(value);
}

function fieldDef(spec: ActionSpec | undefined, key: string): FieldDef | undefined {
  return spec?.fields?.find((f) => f.key === key);
}

function optionLabel(def: FieldDef | undefined, value: string): string {
  return def?.options?.find((o) => o.value === value)?.label ?? value;
}

function stateTone(value: string, states?: StatusState[]): Tone {
  const override = states?.find((s) => s.value === value)?.tone;
  return override ?? STATE_TONE[value] ?? 'neutral';
}

function stateLabel(value: string, def?: FieldDef, states?: StatusState[]): string {
  return states?.find((s) => s.value === value)?.label ?? optionLabel(def, value);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDate(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = new Date(value as string | number | Date);
  if (Number.isNaN(d.getTime())) return String(value);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatDateTime(value: unknown): string {
  if (value == null || value === '') return '—';
  const d = new Date(value as string | number | Date);
  if (Number.isNaN(d.getTime())) return String(value);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function withThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatMoney(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return valueText(value);
  const negative = num < 0;
  const [intPart, decPart] = Math.abs(num).toFixed(2).split('.');
  return `${negative ? '-' : ''}${withThousands(intPart)}.${decPart}`;
}

function formatInteger(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return valueText(value);
  return String(Math.round(num));
}

function formatFile(value: unknown): string {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) {
    if (value.length === 0) return '—';
    const names = value
      .map((item) => (item && typeof item === 'object' ? (item as Record<string, unknown>).name ?? (item as Record<string, unknown>).fileName : item))
      .filter((n): n is string => typeof n === 'string' && n.length > 0);
    return names.length ? names.join('、') : `${value.length} 个附件`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return String(record.name ?? record.fileName ?? record.id ?? '—');
  }
  return String(value);
}

/** §2.1 format ↔ FieldDef.type 映射渲染。未知字段/format 由校验拦截，这里兜底返回占位。 */
export function formatCell(value: unknown, format: ColumnFormat | undefined, field: string, spec?: ActionSpec): string {
  if (value == null || value === '') return '—';
  const def = fieldDef(spec, field);
  const effective = format;
  switch (effective) {
    case 'date':
      return formatDate(value);
    case 'datetime':
      return formatDateTime(value);
    case 'money':
      if (def?.type === 'integer') return formatInteger(value);
      return formatMoney(value);
    case 'integer':
      return formatInteger(value);
    case 'user':
      return valueText(value);
    case 'file':
      return formatFile(value);
    case 'status': {
      if (value == null || value === '') return '—';
      const statusDef = spec?.stateField ? fieldDef(spec, spec.stateField) : def;
      return stateLabel(String(value), statusDef);
    }
    case 'text':
    case undefined: {
      if (value == null || value === '') return '—';
      if (def?.type === 'enum') return optionLabel(def, String(value));
      return valueText(value);
    }
    default:
      return '—';
  }
}

// ---------- 校验（渲染期 cross-check，规则同 W1-04 §3） ----------

function validateBlock(block: Block, page: WireframePage, spec?: ActionSpec): string[] {
  const issues: string[] = [];
  const raw = block as Record<string, unknown>;
  const type = block.type;
  if (!KNOWN_BLOCKS.has(type)) {
    return [`未知块类型：${String(type)}`];
  }
  const stateField = spec?.stateField ?? 'status';

  if (type === 'fields') {
    const fields = raw.fields;
    if (!Array.isArray(fields) || fields.length === 0) {
      issues.push('fields 块不能为空');
    } else {
      if (fields.length > 50) issues.push('fields 块超过 50 个字段');
      for (const item of fields) {
        const ref = item as Record<string, unknown>;
        const extraKeys = Object.keys(ref).filter((k) => !FIELD_REF_KEYS.has(k));
        if (extraKeys.length) issues.push(`FieldRef 含多余键：${extraKeys.join(',')}`);
        if (typeof ref.field !== 'string') {
          issues.push('FieldRef 缺少 field');
          continue;
        }
        if (spec?.fields && !SYSTEM_FIELDS.has(ref.field) && !fieldDef(spec, ref.field)) {
          issues.push(`未知字段：${ref.field}`);
        }
      }
    }
  }

  if (type === 'table') {
    const columns = raw.columns;
    if (!Array.isArray(columns) || columns.length === 0) {
      issues.push('table.columns 不能为空');
    } else {
      if (columns.length > 20) issues.push('table.columns 超过 20 列');
      for (const item of columns) {
        const col = item as Partial<Column>;
        if (typeof col.field !== 'string' || !col.field) {
          issues.push('table 列缺少 field');
          continue;
        }
        const def = spec ? fieldDef(spec, col.field) : undefined;
        if (spec?.fields && !SYSTEM_FIELDS.has(col.field) && !def) {
          issues.push(`table 未知字段：${col.field}`);
          continue;
        }
        if (col.format !== undefined) {
          const allowed = FORMAT_ALLOWED[col.format];
          if (!allowed) {
            issues.push(`未知 format：${String(col.format)}`);
          } else if (col.format === 'status') {
            if (col.field !== stateField) issues.push(`format=status 仅允许状态机字段：${col.field}`);
            if (def && def.type !== 'enum') issues.push(`format=status 字段类型必须为 enum：${col.field}`);
          } else if (def?.type && !allowed.includes(def.type)) {
            issues.push(`format=${col.format} 与字段类型 ${def.type} 不匹配：${col.field}`);
          }
        }
      }
    }
    const pagination = raw.pagination as { pageSize?: number } | undefined;
    if (pagination && (typeof pagination.pageSize !== 'number' || pagination.pageSize < 1 || pagination.pageSize > 100)) {
      issues.push('table.pagination.pageSize 必须在 1–100');
    }
  }

  if (type === 'status-badge') {
    if (raw.field !== stateField) issues.push(`status-badge.field 必须等于 ${stateField}`);
    if (raw.states !== undefined) {
      if (!Array.isArray(raw.states)) {
        issues.push('status-badge.states 必须为数组');
      } else if (Array.isArray(spec?.states)) {
        const values = (raw.states as StatusState[]).map((s) => s.value);
        const expected = spec!.states!;
        const sameSet = values.length === expected.length
          && new Set(values).size === values.length
          && expected.every((v) => values.includes(v));
        if (!sameSet) issues.push('status-badge.states 与状态机 states 不一致');
      }
    }
  }

  if (type === 'action-bar') {
    const actions = raw.actions;
    if (!Array.isArray(actions) || actions.length === 0) {
      issues.push('action-bar.actions 不能为空');
    } else {
      if (actions.length > 12) issues.push('action-bar.actions 超过 12 个');
      for (const item of actions) {
        const action = item as ActionRef;
        const transition = spec?.transitions?.find((t) => t.action === action.action);
        if (!transition && !BUILTIN_ACTIONS.has(action.action)) {
          issues.push(`未知动作：${action.action}`);
        }
        if (action.capabilityKey && spec?.capabilities && !spec.capabilities.some((c) => c.key === action.capabilityKey)) {
          issues.push(`未知能力：${action.capabilityKey}`);
        }
      }
    }
  }

  if (type === 'comment-list') {
    if (typeof raw.field !== 'string' || (spec?.fields && !fieldDef(spec, raw.field))) {
      issues.push(`comment-list 未知字段：${String(raw.field)}`);
    }
  }

  if (type === 'attachment-list') {
    if (typeof raw.field !== 'string' || (spec?.fields && !fieldDef(spec, raw.field))) {
      issues.push(`attachment-list 未知字段：${String(raw.field)}`);
    } else if (spec?.fields) {
      const def = fieldDef(spec, raw.field);
      if (def && def.type !== 'fileRef') issues.push(`attachment-list.field 必须为 fileRef：${raw.field}`);
      const maxCount = typeof raw.maxCount === 'number' ? raw.maxCount : 5;
      if (maxCount > 5 || maxCount < 1) issues.push('attachment-list.maxCount 必须在 1–5');
      if (def?.fileOptions?.maxCount != null && maxCount > def.fileOptions.maxCount) {
        issues.push('attachment-list.maxCount 超过 spec 限制');
      }
    }
  }

  if (type === 'notice') {
    const text = raw.text;
    if (typeof text !== 'string') {
      issues.push('notice.text 必须为纯文本');
    } else if (/<\s*\/?\s*[a-zA-Z!][^>]*>/.test(text) || /\son\w+\s*=/i.test(text)) {
      issues.push('notice 只允许纯文本，禁止 HTML/脚本');
    }
  }

  // action-dialog 提交动作与 transition / capability / commentRequired 一致性（W1-04 §3.1）
  if (page.type === 'action-dialog' && type === 'action-bar') {
    const actions = Array.isArray(raw.actions) ? (raw.actions as ActionRef[]) : [];
    for (const action of actions) {
      if (BUILTIN_ACTIONS.has(action.action) && action.action !== 'cancel') continue;
      const transition = spec?.transitions?.find((t) => t.action === action.action);
      if (!transition) continue; // 未知动作已在上方报错
      const capability = spec?.capabilities?.find((c) => c.key === action.capabilityKey);
      if (capability?.permissionCode && transition.permissionCode && capability.permissionCode !== transition.permissionCode) {
        issues.push(`action-dialog 能力权限码与 transition 不一致：${action.action}`);
      }
      if (transition.commentRequired && transition.commentField) {
        const fieldsBlock = page.blocks.find((b) => b.type === 'fields') as Extract<Block, { type: 'fields' }> | undefined;
        const ref = fieldsBlock?.fields?.find((f) => f.field === transition.commentField);
        if (!ref || ref.required !== true) {
          issues.push(`commentRequired 动作需将 ${transition.commentField} 标为 required: true`);
        }
      }
    }
  }

  return issues;
}

/** 校验线框页面与 spec 的一致性，返回问题列表（空数组 = 通过）。 */
export function validateWireframe(page: WireframePage, spec?: ActionSpec): string[] {
  const issues: string[] = [];
  if (!PAGE_TYPES.has(page.type)) issues.push(`未知页面类型：${String(page.type)}`);
  if (!Array.isArray(page.blocks) || page.blocks.length === 0) {
    issues.push('页面 blocks 不能为空');
    return issues;
  }
  if (page.blocks.length > 12) issues.push('页面 blocks 不能超过 12 块');

  const types = new Set(page.blocks.map((b) => b.type));
  if (page.type === 'list' && !types.has('table')) issues.push('list 页必须包含 table 块');
  if (page.type === 'form' && !types.has('fields')) issues.push('form 页必须包含 fields 块');
  if (page.type === 'detail' && (!types.has('fields') || !types.has('status-badge'))) {
    issues.push('detail 页必须包含 fields 与 status-badge 块');
  }
  if (page.type === 'action-dialog' && (!types.has('fields') || !types.has('action-bar'))) {
    issues.push('action-dialog 页必须包含 fields 与 action-bar 块');
  }

  page.blocks.forEach((block, i) => {
    for (const issue of validateBlock(block, page, spec)) issues.push(`[块 ${i + 1}] ${issue}`);
  });
  return issues;
}

// ---------- 块渲染 ----------

type RenderBlockProps = { block: Block; ctx: RenderContext; spec?: ActionSpec; page: WireframePage };

function renderFields(
  block: Extract<Block, { type: 'fields' }>,
  ctx: RenderContext,
  spec?: ActionSpec,
  forceRequiredField?: string,
): React.ReactNode {
  const cols = block.columns === 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1';
  const hasData = ctx.data !== undefined;
  return (
    <div key="fields" className="space-y-3">
      {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
      <div className={cn('grid gap-x-6 gap-y-3', cols)}>
        {block.fields.map((field) => {
          const def = fieldDef(spec, field.field);
          const label = field.label ?? def?.label ?? field.field;
          const required = field.required ?? def?.required ?? false;
          const forced = forceRequiredField === field.field;
          const id = `field-${field.field}`;
          const value = readFromData(ctx.data, field.field);
          const empty = value == null || value === '';
          const defType = def?.type ?? 'string';
          return (
            <div key={field.field} className="space-y-1">
              <label htmlFor={id} className="block text-xs text-muted-foreground">
                {label}{(required || forced) ? ' *' : ''}
              </label>
              {ctx.loading ? (
                <Skeleton className="h-9 w-full" />
              ) : !hasData || empty ? (
                <div id={id} className="text-sm">—</div>
              ) : (
                <FieldControl
                  id={id}
                  type={defType}
                  value={value}
                  def={def}
                  placeholder={field.placeholder}
                  required={required || forced}
                  readOnly
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const INPUT_CLASS = 'read-only:bg-muted/40';

function FieldControl({
  id,
  type,
  value,
  def,
  placeholder,
  required,
  readOnly,
}: {
  id: string;
  type: string;
  value: unknown;
  def?: FieldDef;
  placeholder?: string;
  required?: boolean;
  readOnly?: boolean;
}) {
  switch (type) {
    case 'text':
      return <Textarea id={id} className={cn('min-h-20', INPUT_CLASS)} value={String(value)} readOnly={readOnly} placeholder={placeholder} />;
    case 'date':
      return <Input id={id} type="date" className={INPUT_CLASS} value={formatDate(value)} readOnly={readOnly} required={required} />;
    case 'datetime':
      return (
        <Input
          id={id}
          type="datetime-local"
          className={INPUT_CLASS}
          value={typeof value === 'string' ? value.slice(0, 16) : formatDateTime(value).replace(' ', 'T')}
          readOnly={readOnly}
          required={required}
        />
      );
    case 'money':
    case 'integer':
      return (
        <Input
          id={id}
          type="number"
          className={INPUT_CLASS}
          value={formatInteger(value)}
          readOnly={readOnly}
          required={required}
          inputMode="decimal"
        />
      );
    case 'boolean':
      return <Checkbox id={id} checked={Boolean(value)} disabled={readOnly} aria-readonly={readOnly || undefined} />;
    case 'enum': {
      const current = String(value);
      const options = def?.options ?? [];
      const all = options.some((o) => o.value === current) ? options : [{ value: current }, ...options];
      return (
        <Select value={current} disabled={readOnly} onValueChange={() => undefined}>
          <SelectTrigger id={id} aria-readonly={readOnly || undefined}><SelectValue /></SelectTrigger>
          <SelectContent>
            {all.map((o) => <SelectItem key={o.value} value={o.value}>{o.label ?? o.value}</SelectItem>)}
          </SelectContent>
        </Select>
      );
    }
    case 'userRef':
    case 'departmentRef':
      return <Input id={id} type="text" className={INPUT_CLASS} value={valueText(value)} readOnly={readOnly} placeholder={placeholder} required={required} />;
    case 'fileRef':
      return <Input id={id} type="text" className={INPUT_CLASS} value={formatFile(value)} readOnly={readOnly} placeholder={placeholder} />;
    default:
      return (
        <Input
          id={id}
          type="text"
          className={INPUT_CLASS}
          value={valueText(value)}
          readOnly={readOnly}
          placeholder={placeholder}
          required={required}
        />
      );
  }
}

function PagedTable({
  block,
  ctx,
  spec,
}: {
  block: Extract<Block, { type: 'table' }>;
  ctx: RenderContext;
  spec?: ActionSpec;
}) {
  const pageSize = Math.min(100, Math.max(1, block.pagination?.pageSize ?? 20));
  const [page, setPage] = React.useState(0);
  const rowActions = (block.rowActions ?? []).filter((a) => shouldRenderAction(a, ctx, spec));
  const columns = [
    ...block.columns.map((col) => ({
      key: col.field,
      header: col.label ?? fieldDef(spec, col.field)?.label ?? col.field,
      align: col.format === 'money' ? ('right' as const) : undefined,
    })),
    ...(rowActions.length ? [{ key: '__actions', header: '操作', align: undefined }] : []),
  ];
  const allRows = rowsOf(ctx.data).map((row) => {
    const mapped: Record<string, React.ReactNode> = {};
    for (const col of block.columns) {
      const value = row[col.field];
      if (col.format === 'status') {
        const text = formatCell(value, 'status', col.field, spec);
        mapped[col.field] = text === '—' ? '—' : <Badge tone={stateTone(String(value))}>{text}</Badge>;
      } else {
        mapped[col.field] = formatCell(value, col.format, col.field, spec);
      }
    }
    if (rowActions.length) {
      mapped.__actions = (
        <div className="flex gap-1">
          {rowActions.map((action) => (
            <Button key={action.action} variant="ghost" size="sm" onClick={() => ctx.actions?.[action.action]?.(row)}>
              {action.label}
            </Button>
          ))}
        </div>
      );
    }
    return mapped;
  });
  const totalPages = Math.max(1, Math.ceil(allRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = allRows.slice(safePage * pageSize, safePage * pageSize + pageSize);

  return (
    <div className="space-y-2">
      <Table
        columns={columns.map((col) => ({
          key: col.key,
          header: col.header,
          align: col.align,
          render: (row: Record<string, React.ReactNode>) => row[col.key] ?? '—',
        }))}
        rows={visibleRows}
        emptyText={block.emptyText ?? '暂无数据'}
      />
      {allRows.length > pageSize && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span>第 {safePage + 1} / {totalPages} 页，共 {allRows.length} 条</span>
          <Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>上一页</Button>
          <Button variant="outline" size="sm" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)}>下一页</Button>
        </div>
      )}
    </div>
  );
}

function renderTable(block: Extract<Block, { type: 'table' }>, ctx: RenderContext, spec?: ActionSpec): React.ReactNode {
  const columns = block.columns.map((col) => ({
    key: col.field,
    header: col.label ?? fieldDef(spec, col.field)?.label ?? col.field,
    align: col.format === 'money' ? ('right' as const) : undefined,
  }));
  if (ctx.loading) {
    return (
      <div key="table" className="space-y-2" aria-busy="true">
        {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
        <Table columns={columns} rows={[]} loading loadingRows={3} />
      </div>
    );
  }
  return (
    <div key="table" className="space-y-2">
      {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
      <PagedTable block={block} ctx={ctx} spec={spec} />
    </div>
  );
}

function renderStatusBadge(block: Extract<Block, { type: 'status-badge' }>, ctx: RenderContext, spec?: ActionSpec): React.ReactNode {
  const def = fieldDef(spec, block.field);
  const raw = ctx.state?.[block.field] ?? readFromData(ctx.data, block.field);
  return (
    <div key="status-badge" className="flex items-center gap-2">
      {block.title && <span className="text-xs text-muted-foreground">{block.title}</span>}
      {ctx.loading ? (
        <Skeleton className="h-5 w-16 rounded-full" />
      ) : raw == null || raw === '' ? (
        <span className="text-sm">—</span>
      ) : (
        <Badge tone={stateTone(String(raw), block.states)}>{stateLabel(String(raw), def, block.states)}</Badge>
      )}
    </div>
  );
}

function renderActionBar(
  block: Extract<Block, { type: 'action-bar' }>,
  ctx: RenderContext,
  page: WireframePage,
  spec?: ActionSpec,
): React.ReactNode {
  const visible = block.actions.filter((action) => shouldRenderAction(action, ctx, spec));
  const isDialog = page.type === 'action-dialog';
  if (visible.length === 0 && !isDialog) return null;
  return (
    <div key="action-bar" className="flex flex-wrap items-center gap-2">
      {block.title && <span className="text-xs text-muted-foreground">{block.title}</span>}
      {visible.map((action) => (
        <Button
          key={action.action}
          variant={ACTION_BUTTON_VARIANT[action.variant ?? 'default']}
          onClick={() => {
            if (action.confirm === true) {
              ctx.onOpenDialog?.(action);
              return;
            }
            ctx.actions?.[action.action]?.();
          }}
        >
          {action.label}
        </Button>
      ))}
      {isDialog && (
        <Button variant="outline" onClick={() => ctx.onCloseDialog?.()}>取消</Button>
      )}
    </div>
  );
}

function renderListBlock(block: Extract<Block, { type: 'comment-list' | 'attachment-list' }>, ctx: RenderContext): React.ReactNode {
  const isAttachment = block.type === 'attachment-list';
  const raw = readFromData(ctx.data, block.field);
  const items = Array.isArray(raw) ? raw : raw == null || raw === '' ? [] : [raw];
  const emptyText = isAttachment ? '暂无附件' : '暂无评论';
  return (
    <div key={block.type} className="space-y-1">
      {block.title && <h3 className="text-sm font-semibold">{block.title}</h3>}
      {ctx.loading ? (
        <div className="space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-2/3" /></div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {items.map((item, i) => (
            <li key={i} className="rounded border px-2 py-1">
              {itemText(item, isAttachment)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function itemText(item: unknown, isAttachment: boolean): string {
  if (item == null) return '—';
  if (typeof item !== 'object') return String(item);
  const r = item as Record<string, unknown>;
  if (isAttachment) return String(r.name ?? r.fileName ?? r.id ?? '附件');
  const author = r.authorName ?? r.displayName ?? r.author ?? r.createdBy ?? '';
  const text = r.content ?? r.comment ?? r.text ?? r.body ?? '';
  const time = r.createdAt ? formatDateTime(r.createdAt) : '';
  return [author && `${String(author)}：`, String(text), time && `（${time}）`].filter(Boolean).join('');
}

function renderBlock({ block, ctx, spec, page }: RenderBlockProps): React.ReactNode {
  if (!KNOWN_BLOCKS.has(block.type)) {
    return <Alert key={`unknown-${String(block.type)}`} tone="warning" title="未知块">该块暂不支持渲染</Alert>;
  }
  const issues = validateBlock(block, page, spec);
  if (issues.length > 0) {
    return (
      <Alert key={`invalid-${block.type}`} tone="danger" title="线框校验失败">
        {issues.join('；')}
      </Alert>
    );
  }
  switch (block.type) {
    case 'fields': {
      let forceRequiredField: string | undefined;
      if (page.type === 'action-dialog') {
        // 只按本弹窗自己的提交动作取 commentRequired（reject 必填 / approve 可选），不跨动作串味。
        const bar = page.blocks.find((b) => b.type === 'action-bar') as Extract<Block, { type: 'action-bar' }> | undefined;
        const t = bar?.actions
          .map((a) => spec?.transitions?.find((tr) => tr.action === a.action))
          .find((tr) => tr?.commentRequired && tr.commentField);
        if (t?.commentField) forceRequiredField = t.commentField;
      }
      return renderFields(block as Extract<Block, { type: 'fields' }>, ctx, spec, forceRequiredField);
    }
    case 'table':
      return renderTable(block as Extract<Block, { type: 'table' }>, ctx, spec);
    case 'status-badge':
      return renderStatusBadge(block as Extract<Block, { type: 'status-badge' }>, ctx, spec);
    case 'action-bar':
      return renderActionBar(block as Extract<Block, { type: 'action-bar' }>, ctx, page, spec);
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

/** 在 ctx.dialogs 中找含该 action 的 action-dialog 页（confirm: true 动作的确认弹窗）。 */
export function findActionDialog(dialogs: WireframePage[] | undefined, actionName: string): WireframePage | undefined {
  return dialogs?.find(
    (d) =>
      d.type === 'action-dialog' &&
      d.blocks.some(
        (b) => b.type === 'action-bar' && (b as Extract<Block, { type: 'action-bar' }>).actions.some((a) => a.action === actionName),
      ),
  );
}

function renderPageCard(page: WireframePage, ctx: RenderContext, spec?: ActionSpec): React.ReactNode {
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">{page.title}</h2>
      {page.blocks.map((block, index) => (
        <React.Fragment key={index}>
          {renderBlock({ block, ctx, spec, page })}
        </React.Fragment>
      ))}
    </Card>
  );
}

/**
 * 纯函数渲染入口。ctx.error 优先于其他状态；ctx.loading 触发内建骨架；
 * ctx.data 缺省时只渲染表头 / 标签 / 占位符，不渲染任何假数据。
 * ctx.openDialog 命中 ctx.dialogs 中的 action-dialog 页时叠加渲染确认弹窗。
 */
export function render(page: WireframePage, ctx: RenderContext, spec?: ActionSpec): React.ReactNode {
  if (ctx.error) {
    return <Alert tone="danger" title={errorText(ctx.error)} />;
  }
  const dialog = ctx.openDialog ? findActionDialog(ctx.dialogs, ctx.openDialog) : undefined;
  if (!dialog) return renderPageCard(page, ctx, spec);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) ctx.onCloseDialog?.(); }}>
      {renderPageCard(page, ctx, spec)}
      <DialogContentInline aria-label={dialog.title} className="gap-4">
        <DialogHeader><DialogTitle>{dialog.title}</DialogTitle></DialogHeader>
        {renderPageCard(dialog, ctx, spec)}
      </DialogContentInline>
    </Dialog>
  );
}

export const PageRenderer = { render, shouldRenderAction, validateWireframe, findActionDialog };
