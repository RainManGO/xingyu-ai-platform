import { readFileSync } from 'node:fs';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  findActionDialog,
  formatCell,
  render,
  shouldRenderAction,
  validateWireframe,
  type ActionSpec,
  type Block,
  type RenderContext,
  type WireframePage,
} from './PageRenderer';

const loadJson = (rel: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as Record<string, unknown>;

const tripWireframe = loadJson('../../../docs/architecture/contracts/examples/wireframe-trip.json') as { pages: WireframePage[] };
const tripModule = loadJson('../../../docs/architecture/contracts/examples/module-spec-trip.json') as {
  fields: Array<{ key: string; label?: string; required?: boolean; type?: string; readonly?: boolean; options?: Array<{ value: string; label?: string }>; fileOptions?: { maxCount?: number } }>;
  stateMachine: {
    field: string;
    states: string[];
    transitions: Array<{ action: string; from: string[]; to?: string; permission: string; ownerOnly?: boolean; commentField?: string; commentRequired?: boolean }>;
  };
  capabilities: Array<{ key: string; permissionCode?: string }>;
};

const spec: ActionSpec = {
  stateField: tripModule.stateMachine.field,
  states: tripModule.stateMachine.states,
  transitions: tripModule.stateMachine.transitions.map((t) => ({
    action: t.action,
    from: t.from,
    to: t.to,
    permissionCode: t.permission,
    ownerOnly: t.ownerOnly,
    commentField: t.commentField,
    commentRequired: t.commentRequired,
  })),
  capabilities: tripModule.capabilities.map((c) => ({ key: c.key, permissionCode: c.permissionCode })),
  fields: tripModule.fields.map((f) => ({
    key: f.key,
    label: f.label,
    required: f.required,
    type: f.type,
    readonly: f.readonly,
    options: f.options,
    fileOptions: f.fileOptions,
  })),
};

const ALL_PERMISSIONS = [
  'trip.request.create',
  'trip.request.approve',
  'trip.request.reject',
  'trip.request.cancel',
  'trip.request.read_all',
  'trip.request.detail',
  'trip.request.approve.list',
];

const pageByKey = (key: string): WireframePage => {
  const page = tripWireframe.pages.find((p) => p.key === key);
  if (!page) throw new Error(`missing page ${key}`);
  return page;
};

const html = (node: unknown): string => renderToStaticMarkup(node as ReactElement);

describe('wireframe-trip.json 正样例（5 页）', () => {
  it('样例包含 4 类页面与 7 类块，且校验全部通过', () => {
    const types = new Set(tripWireframe.pages.map((p) => p.type));
    expect(types).toEqual(new Set(['list', 'form', 'detail', 'action-dialog']));
    const blocks = new Set(tripWireframe.pages.flatMap((p) => p.blocks.map((b) => b.type)));
    for (const t of ['fields', 'table', 'status-badge', 'action-bar', 'comment-list', 'attachment-list', 'notice']) {
      expect(blocks.has(t)).toBe(true);
    }
    for (const page of tripWireframe.pages) {
      expect(validateWireframe(page, spec)).toEqual([]);
    }
  });

  it('trip-list：notice + action-bar + table（表头/行操作/空态）', () => {
    const out = html(render(pageByKey('trip-list'), { permissions: ALL_PERMISSIONS, actions: {} }, spec));
    expect(out).toContain('我的出差申请');
    expect(out).toContain('这里显示我提交的出差申请与审批进度。');
    expect(out).toContain('新建出差申请');
    for (const header of ['事由', '目的地', '开始日期', '结束日期', '预计费用', '状态']) {
      expect(out).toContain(header);
    }
    expect(out).toContain('还没有出差申请');
    expect(out).toContain('操作');
  });

  it('trip-approve-list：空态文案为暂无待审批的出差申请（R-10 已删页级 status-badge），status-badge 预览 — 见 trip-detail', () => {
    const out = html(render(pageByKey('trip-approve-list'), { permissions: ALL_PERMISSIONS }, spec));
    expect(out).toContain('待我审批');
    expect(out).toContain('暂无待审批的出差申请');
    expect(out).toContain('申请人');
    const detail = html(render(pageByKey('trip-detail'), { permissions: ALL_PERMISSIONS }, spec));
    expect(detail).toContain('>—<');
  });

  it('trip-create：预览态 label + —（不渲染假数据/空控件），附件空态，提交按钮', () => {
    const out = html(render(pageByKey('trip-create'), { permissions: ALL_PERMISSIONS, actions: {} }, spec));
    expect(out).toContain('新建出差申请');
    expect(out).toContain('事由 *');
    expect(out).toContain('>—<');
    expect(out).not.toContain('<input');
    expect(out).toContain('暂无附件');
    expect(out).toContain('提交申请');
  });

  it('trip-create：有数据时按 FieldDef.type 推控件（Input/Textarea/DatePicker/数字 Input，只读语义）', () => {
    const out = html(render(pageByKey('trip-create'), {
      permissions: ALL_PERMISSIONS,
      actions: {},
      data: {
        title: '北京出差',
        destination: '北京',
        startDate: '2026-03-01',
        endDate: '2026-03-03',
        estimatedCost: 1200,
        reason: '客户拜访',
      },
    }, spec));
    expect(out).toContain('value="北京出差"');
    expect(out).toContain('<textarea');
    expect(out).toContain('客户拜访');
    expect(out).toContain('type="date"');
    expect(out).toContain('type="number"');
    expect(out).toContain('readonly');
  });

  it('trip-detail：status-badge + fields + 评论/附件空态 + 动作按三条件渲染', () => {
    const ctx: RenderContext = {
      permissions: ALL_PERMISSIONS,
      state: { status: 'PENDING', createdBy: 'u-1' },
      currentUserId: 'u-1',
      data: { title: '北京出差', status: 'PENDING', createdBy: 'u-1' },
      actions: {},
    };
    const out = html(render(pageByKey('trip-detail'), ctx, spec));
    expect(out).toContain('出差申请详情');
    expect(out).toContain('待审批'); // status label 取 spec options
    expect(out).toContain('北京出差');
    expect(out).toContain('暂无附件');
    expect(out).toContain('暂无评论');
    expect(out).toContain('通过');
    expect(out).toContain('驳回');
    expect(out).toContain('撤回');
  });

  it('trip-approve-dialog：提交按钮 + 内置取消 + 警告 notice', () => {
    const out = html(render(pageByKey('trip-approve-dialog'), { permissions: ALL_PERMISSIONS, actions: {} }, spec));
    expect(out).toContain('通过出差申请');
    expect(out).toContain('审批意见');
    expect(out).toContain('通过');
    expect(out).toContain('取消');
    expect(out).toContain('确认通过后，申请人将收到通知');
  });
});

describe('运行态：真实数据 + format 映射 + 分页', () => {
  const listPage = pageByKey('trip-list');

  it('table 行按 format 映射 money/date/user/status/text', () => {
    const out = html(render(listPage, {
      permissions: ALL_PERMISSIONS,
      data: {
        items: [
          {
            title: '上海出差',
            destination: '上海',
            startDate: '2026-03-01T00:00:00.000Z',
            endDate: '2026-03-03T00:00:00.000Z',
            estimatedCost: 1234.5,
            status: 'PENDING',
          },
        ],
      },
    }, spec));
    expect(out).toContain('上海出差');
    expect(out).toContain('2026-03-01');
    expect(out).toContain('2026-03-03');
    expect(out).toContain('1,234.50');
    expect(out).toContain('待审批');
    expect(out).toContain('查看');
    expect(out).not.toContain('还没有出差申请');
  });

  it('formatCell 映射表逐行', () => {
    expect(formatCell(1234.5, 'money', 'estimatedCost', spec)).toBe('1,234.50');
    expect(formatCell(12, 'money', 'version', spec)).toBe('12');
    expect(formatCell(12.6, 'integer', 'version', spec)).toBe('13');
    expect(formatCell('2026-03-01T08:00:00.000Z', 'date', 'startDate', spec)).toBe('2026-03-01');
    expect(formatCell('2026-03-01T08:05:00', 'datetime', 'createdAt', spec)).toMatch(/^2026-03-01 \d{2}:05$/);
    expect(formatCell({ displayName: '张三' }, 'user', 'applicantUserId', spec)).toBe('张三');
    expect(formatCell([{ name: 'a.pdf' }, { name: 'b.png' }], 'file', 'attachments', spec)).toBe('a.pdf、b.png');
    expect(formatCell('PENDING', 'status', 'status', spec)).toBe('待审批');
    expect(formatCell('APPROVED', 'text', 'status', spec)).toBe('已通过');
    expect(formatCell(null, 'money', 'estimatedCost', spec)).toBe('—');
  });

  it('分页 pageSize 默认 20（25 行 → 第 1/2 页）', () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({
      title: `出差-${i + 1}`,
      destination: '北京',
      startDate: '2026-01-01',
      endDate: '2026-01-02',
      estimatedCost: 100,
      status: 'PENDING',
    }));
    const out = html(render(listPage, { permissions: ALL_PERMISSIONS, data: rows }, spec));
    expect(out).toContain('第 1 / 2 页，共 25 条');
    expect(out).toContain('出差-20');
    expect(out).not.toContain('出差-21');
  });

  it('comment-list / attachment-list 有数据时渲染条目', () => {
    const detail = pageByKey('trip-detail');
    const out = html(render(detail, {
      permissions: [],
      data: {
        approvalComment: [{ authorName: '李四', content: '同意', createdAt: '2026-01-02T03:04:00' }],
        attachments: [{ name: '行程单.pdf' }],
      },
    }, spec));
    expect(out).toContain('李四：同意');
    expect(out).toContain('行程单.pdf');
  });

  it('preview（无 data）不渲染假数据：fields 为 —，table 只显示表头 + emptyText，badge 为 —', () => {
    const out = html(render(pageByKey('trip-create'), { permissions: ALL_PERMISSIONS }, spec));
    expect(out).not.toContain('出差-');
    expect(out).toContain('>—<');
    const list = html(render(pageByKey('trip-list'), { permissions: ALL_PERMISSIONS }, spec));
    expect(list).toContain('还没有出差申请');
  });
});

describe('状态：loading / error / 未知块 / 校验失败', () => {
  it('loading → Skeleton（table 表头 + 3 行、fields label + 骨架、status-badge 中性骨架）', () => {
    const table = html(render(pageByKey('trip-list'), { loading: true, permissions: ALL_PERMISSIONS }, spec));
    expect(table).toContain('aria-busy="true"');
    expect(table.match(/animate-pulse/g)?.length).toBeGreaterThanOrEqual(18); // 6 列 × 3 行
    const badge = html(render(pageByKey('trip-detail'), { loading: true, permissions: ALL_PERMISSIONS }, spec));
    expect(badge).toContain('animate-pulse');
    const form = html(render(pageByKey('trip-create'), { loading: true, permissions: ALL_PERMISSIONS }, spec));
    expect(form).toContain('animate-pulse');
  });

  it('error → danger notice，文案含原因+下一步且不展示内部细节', () => {
    const out = html(render(pageByKey('trip-list'), {
      permissions: ALL_PERMISSIONS,
      error: { code: 'forbidden', message: 'internal stack trace' },
    }, spec));
    expect(out).toContain('无权限查看');
    expect(out).toContain('请申请权限后重试');
    expect(out).not.toContain('internal stack trace');
    expect(html(render(pageByKey('trip-list'), { error: { code: 'not_found', message: 'x' } }, spec))).toContain('请核对链接后重试');
    expect(html(render(pageByKey('trip-list'), { error: { code: 'app_unavailable', message: 'x' } }, spec))).toContain('请稍后重试');
    expect(html(render(pageByKey('trip-list'), { error: { code: 'conflict', message: '' } }, spec))).toContain('操作冲突');
    const unknown = html(render(pageByKey('trip-list'), { error: { code: 'weird', message: 'raw detail' } }, spec));
    expect(unknown).toContain('加载失败，请稍后重试');
    expect(unknown).not.toContain('raw detail');
  });

  it('table money 列（表头 + 单元格）右对齐', () => {
    const out = html(render(pageByKey('trip-list'), {
      permissions: ALL_PERMISSIONS,
      data: { items: [{ title: '出差', estimatedCost: 1234.5, status: 'PENDING' }] },
    }, spec));
    expect(out).toContain('预计费用');
    expect(out).toMatch(/<th[^>]*class="[^"]*text-right[^"]*"[^>]*>预计费用<\/th>/);
    expect(out).toContain('1,234.50');
    expect(out).toContain('text-right');
  });

  it('未知块 → 占位 notice，不崩溃', () => {
    const page: WireframePage = {
      key: 'weird',
      type: 'list',
      title: '未知块页',
      blocks: [{ type: 'table', columns: [{ field: 'a' }] }, { type: 'html', html: '<script>alert(1)</script>' } as unknown as Block],
    };
    const out = html(render(page, { data: { items: [] } }));
    expect(out).toContain('未知块');
    expect(out).toContain('该块暂不支持渲染');
    expect(out).not.toContain('<script>');
  });

  it('校验失败块 → 渲染占位（validation_failed 口径）', () => {
    const page: WireframePage = {
      key: 'bad-fields',
      type: 'form',
      title: '坏表单',
      blocks: [{ type: 'fields', fields: [] }],
    };
    const issues = validateWireframe(page, spec);
    expect(issues.some((i) => i.includes('fields 块不能为空'))).toBe(true);
    const out = html(render(page, {}, spec));
    expect(out).toContain('线框校验失败');
    expect(out).toContain('fields 块不能为空');
  });
});

describe('action-bar 渲染三条件（shouldRenderAction）', () => {
  const detail = pageByKey('trip-detail');
  const action = (name: string) => {
    const bar = detail.blocks.find((b) => b.type === 'action-bar') as Extract<Block, { type: 'action-bar' }>;
    const ref = bar.actions.find((a) => a.action === name);
    if (!ref) throw new Error(`missing action ${name}`);
    return ref;
  };
  const base: RenderContext = {
    permissions: ALL_PERMISSIONS,
    state: { status: 'PENDING' },
    currentUserId: 'u-1',
    data: { status: 'PENDING', createdBy: 'u-1' },
  };

  it('(a) 状态 ∈ transition.from：APPROVED 时全部转移动作不渲染', () => {
    const ctx = { ...base, state: { status: 'APPROVED', createdBy: 'u-1' }, data: { status: 'APPROVED', createdBy: 'u-1' } };
    expect(shouldRenderAction(action('approve'), ctx, spec)).toBe(false);
    expect(shouldRenderAction(action('reject'), ctx, spec)).toBe(false);
    expect(shouldRenderAction(action('cancel'), ctx, spec)).toBe(false);
    const out = html(render(detail, ctx, spec));
    expect(out).not.toContain('>通过<');
    expect(out).not.toContain('>驳回<');
    expect(out).not.toContain('>撤回<');
  });

  it('(b) 权限 ⊇ permissionCode：缺 reject 权限时驳回不渲染，其余仍渲染', () => {
    const ctx = { ...base, permissions: ['trip.request.approve', 'trip.request.cancel'] };
    expect(shouldRenderAction(action('approve'), ctx, spec)).toBe(true);
    expect(shouldRenderAction(action('reject'), ctx, spec)).toBe(false);
    expect(shouldRenderAction(action('cancel'), ctx, spec)).toBe(true);
    const out = html(render(detail, ctx, spec));
    expect(out).toContain('>通过<');
    expect(out).not.toContain('驳回');
    expect(out).toContain('>撤回<');
  });

  it('(c) ownerOnly：createdBy 与当前用户不一致时撤回不渲染', () => {
    const ctx = { ...base, currentUserId: 'u-2' };
    expect(shouldRenderAction(action('cancel'), ctx, spec)).toBe(false);
    expect(shouldRenderAction(action('approve'), ctx, spec)).toBe(true);
    const out = html(render(detail, ctx, spec));
    expect(out).not.toContain('>撤回<');
  });

  it('条件全不满足时 action-bar 整条不渲染（不是置灰）；spec 缺失保守不渲染', () => {
    const ctx = { ...base, permissions: [], state: { status: 'APPROVED' }, data: { status: 'APPROVED' } };
    const out = html(render(detail, ctx, spec));
    expect(out).not.toContain('<button');
    expect(shouldRenderAction(action('approve'), base, undefined)).toBe(false);
  });
});

describe('W1-04 校验规则（validateWireframe）', () => {
  it('status-badge states 必须与状态机严格一致', () => {
    const page: WireframePage = {
      key: 'bad-badge',
      type: 'detail',
      title: '坏徽标',
      blocks: [
        { type: 'status-badge', field: 'status', states: [{ value: 'PENDING', label: '待审' }] },
        { type: 'fields', fields: [{ field: 'title' }] },
      ],
    };
    expect(validateWireframe(page, spec).some((i) => i.includes('与状态机'))).toBe(true);
    const ok: WireframePage = {
      ...page,
      blocks: [
        {
          type: 'status-badge',
          field: 'status',
          states: [
            { value: 'PENDING', label: '待审', tone: 'info' },
            { value: 'APPROVED', label: '已批', tone: 'success' },
            { value: 'REJECTED', label: '驳回', tone: 'danger' },
            { value: 'WITHDRAWN', label: '撤回', tone: 'neutral' },
          ],
        },
        { type: 'fields', fields: [{ field: 'title' }] },
      ],
    };
    expect(validateWireframe(ok, spec)).toEqual([]);
    const out = html(render(ok, { data: { status: 'PENDING' } }, spec));
    expect(out).toContain('待审');
  });

  it('format 与 FieldDef.type 不匹配 / status 用于非状态字段 → 问题', () => {
    const page: WireframePage = {
      key: 'bad-format',
      type: 'list',
      title: '坏格式',
      blocks: [
        {
          type: 'table',
          columns: [
            { field: 'title', format: 'date' },
            { field: 'destination', format: 'status' },
          ],
        },
      ],
    };
    const issues = validateWireframe(page, spec);
    expect(issues.some((i) => i.includes('不匹配'))).toBe(true);
    expect(issues.some((i) => i.includes('status 仅允许状态机字段'))).toBe(true);
  });

  it('未知字段 / 多余 FieldRef 键 / attachment-list 非 fileRef / comment-list 未知字段', () => {
    const page: WireframePage = {
      key: 'bad-fields',
      type: 'detail',
      title: '坏字段',
      blocks: [
        { type: 'status-badge', field: 'status' },
        { type: 'fields', fields: [{ field: 'title', options: [] } as unknown as { field: string }] },
        { type: 'attachment-list', field: 'approvalComment' },
        { type: 'comment-list', field: 'nope' },
      ],
    };
    const issues = validateWireframe(page, spec).join('\n');
    expect(issues).toContain('多余键');
    expect(issues).toContain('attachment-list.field 必须为 fileRef');
    expect(issues).toContain('comment-list 未知字段');
  });

  it('notice 纯文本：含 HTML/script 校验失败', () => {
    const page: WireframePage = {
      key: 'bad-notice',
      type: 'form',
      title: '坏通知',
      blocks: [
        { type: 'fields', fields: [{ field: 'title' }] },
        { type: 'notice', tone: 'info', text: '<img src=x onerror=alert(1)>' },
      ],
    };
    expect(validateWireframe(page, spec).some((i) => i.includes('纯文本'))).toBe(true);
  });

  it('action-dialog：提交能力权限码与 transition 不一致 + commentRequired 未标 required', () => {
    const badSpec: ActionSpec = {
      ...spec,
      transitions: (spec.transitions ?? []).map((t) => (t.action === 'approve' ? { ...t, commentRequired: true, commentField: 'approvalComment' } : t)),
    };
    const page: WireframePage = {
      key: 'trip-approve-dialog',
      type: 'action-dialog',
      title: '通过出差申请',
      blocks: [
        { type: 'fields', fields: [{ field: 'approvalComment', label: '审批意见', required: false }] },
        { type: 'action-bar', actions: [{ action: 'approve', label: '通过', capabilityKey: 'trip.request.reject' }] },
      ],
    };
    const issues = validateWireframe(page, badSpec).join('\n');
    expect(issues).toContain('权限码与 transition 不一致');
    expect(issues).toContain('required: true');
  });

  it('action 不在 transitions 且非内置白名单 → 问题；未知 capabilityKey → 问题', () => {
    const page: WireframePage = {
      key: 'bad-action',
      type: 'detail',
      title: '坏动作',
      blocks: [
        { type: 'status-badge', field: 'status' },
        { type: 'fields', fields: [{ field: 'title' }] },
        { type: 'action-bar', actions: [{ action: 'fly', label: '飞', capabilityKey: 'no.such' }] },
      ],
    };
    const issues = validateWireframe(page, spec).join('\n');
    expect(issues).toContain('未知动作：fly');
    expect(issues).toContain('未知能力：no.such');
  });
});

describe('W1-04 R-10：variant 映射与 confirm: true → DSL action-dialog', () => {
  const rejectDialog: WireframePage = {
    key: 'trip-reject-dialog',
    type: 'action-dialog',
    title: '驳回出差申请',
    capabilityKey: 'trip.request.reject',
    blocks: [
      { type: 'fields', fields: [{ field: 'approvalComment', label: '审批意见', required: true }] },
      { type: 'action-bar', actions: [{ action: 'reject', label: '驳回', variant: 'danger', capabilityKey: 'trip.request.reject' }] },
    ],
  };
  const cancelDialog: WireframePage = {
    key: 'trip-cancel-dialog',
    type: 'action-dialog',
    title: '撤回出差申请',
    capabilityKey: 'trip.request.cancel',
    blocks: [
      { type: 'fields', fields: [{ field: 'approvalComment', label: '说明' }] },
      { type: 'action-bar', actions: [{ action: 'cancel', label: '确认撤回', variant: 'danger', capabilityKey: 'trip.request.cancel' }] },
    ],
  };
  const dialogs = [pageByKey('trip-approve-dialog'), rejectDialog, cancelDialog];
  const detailCtx: RenderContext = {
    permissions: ALL_PERMISSIONS,
    state: { status: 'PENDING', createdBy: 'u-1' },
    currentUserId: 'u-1',
    data: { status: 'PENDING', createdBy: 'u-1', title: '北京出差' },
    actions: {},
    dialogs,
  };

  it('生成的 reject / cancel dialog 通过 wireframe 校验', () => {
    expect(validateWireframe(rejectDialog, spec)).toEqual([]);
    expect(validateWireframe(cancelDialog, spec)).toEqual([]);
  });

  it('variant 映射：primary→Button default（实心主色）、default→outline、danger→destructive', () => {
    const list = html(render(pageByKey('trip-list'), { permissions: ALL_PERMISSIONS }, spec));
    expect(list).toMatch(/<button[^>]*class="[^"]*bg-primary text-primary-foreground[^"]*"[^>]*>新建出差申请<\/button>/);
    const detail = html(render(pageByKey('trip-detail'), detailCtx, spec));
    expect(detail).toMatch(/<button[^>]*class="[^"]*bg-destructive text-destructive-foreground[^"]*"[^>]*>驳回<\/button>/);
    expect(detail).toMatch(/<button[^>]*class="[^"]*border border-input bg-background[^"]*"[^>]*>撤回<\/button>/);
    const dialog = html(render(pageByKey('trip-approve-dialog'), { permissions: ALL_PERMISSIONS, actions: {}, state: { status: 'PENDING' } }, spec));
    expect(dialog).toMatch(/<button[^>]*class="[^"]*bg-primary text-primary-foreground[^"]*"[^>]*>通过<\/button>/);
  });

  it('样例 5 页全渲染：每个 variant: primary 动作渲染为实心主色 Button default', () => {
    const base: RenderContext = { permissions: ALL_PERMISSIONS, state: { status: 'PENDING', createdBy: 'u-1' }, currentUserId: 'u-1' };
    let total = 0;
    for (const page of tripWireframe.pages) {
      const actions = page.blocks.flatMap((b) =>
        b.type === 'action-bar' ? b.actions : b.type === 'table' ? (b.rowActions ?? []) : [],
      );
      const expected = actions.filter((a) => a.variant === 'primary').length;
      const out = html(render(page, base, spec));
      const solid = out.match(/<button[^>]*class="[^"]*bg-primary text-primary-foreground/g)?.length ?? 0;
      expect(solid).toBe(expected);
      total += expected;
    }
    expect(total).toBe(4);
  });

  it('approve：openDialog 渲染 DSL trip-approve-dialog，approvalComment 可选（无 *），含内置取消', () => {
    const out = html(render(pageByKey('trip-detail'), { ...detailCtx, openDialog: 'approve' }, spec));
    expect(out).toContain('role="dialog"');
    expect(out).toContain('通过出差申请');
    expect(out).toContain('审批意见');
    expect(out).not.toContain('审批意见 *');
    expect(out).toContain('取消');
  });

  it('reject：commentRequired → approvalComment 必填（审批意见 *）；approve 弹窗不串味', () => {
    const out = html(render(pageByKey('trip-detail'), { ...detailCtx, openDialog: 'reject' }, spec));
    expect(out).toContain('role="dialog"');
    expect(out).toContain('驳回出差申请');
    expect(out).toContain('审批意见 *');
    const approve = html(render(pageByKey('trip-detail'), { ...detailCtx, openDialog: 'approve' }, spec));
    expect(approve).not.toContain('审批意见 *');
  });

  it('cancel：openDialog 渲染撤回确认弹窗（DSL 提交 + 内置取消）', () => {
    const out = html(render(pageByKey('trip-detail'), { ...detailCtx, openDialog: 'cancel' }, spec));
    expect(out).toContain('撤回出差申请');
    expect(out).toContain('确认撤回');
    expect(out).toContain('取消');
  });

  it('无匹配弹窗时不渲染 dialog；findActionDialog 按 action 名匹配', () => {
    expect(findActionDialog(dialogs, 'approve')?.key).toBe('trip-approve-dialog');
    expect(findActionDialog(dialogs, 'reject')?.key).toBe('trip-reject-dialog');
    expect(findActionDialog(dialogs, 'nope')).toBeUndefined();
    const out = html(render(pageByKey('trip-detail'), { ...detailCtx, openDialog: 'nope' }, spec));
    expect(out).not.toContain('role="dialog"');
  });

  it('不使用 window.confirm（源码断言，confirm: true 只走 DSL action-dialog）', () => {
    const src = readFileSync(new URL('./PageRenderer.tsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/window\.confirm\s*\(/);
  });
});
