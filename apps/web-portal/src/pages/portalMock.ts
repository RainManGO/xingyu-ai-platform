import type { ConfirmExecuteRequest, PortalMenuItem, PortalRouteResult } from '@xingyu/api-types';

/**
 * MOCK 演示实现：后端 /api/v1/portal/route 与 /api/v1/portal/actions/execute 未就绪时，
 * 按 query 本地映射示例话语到五态用于 UI 演示。真实接口就绪后以 VITE_PORTAL_MOCK=false
 * 或在门户首页点「切换到真实接口」即改走真实 API。
 */
export const PORTAL_MOCK_DEFAULT = import.meta.env.VITE_PORTAL_MOCK !== 'false';

export const MOCK_MENU: PortalMenuItem[] = [
  { key: 'trip.request.list', name: '我的出差申请', type: 'page', route: '/app/trip-request/trips' },
  { key: 'trip.request.approve.list', name: '待我审批', type: 'page', route: '/app/trip-request/trips/pending' },
  { key: 'portal.notifications', name: '通知', type: 'page', route: '/portal/notifications' },
  { key: 'portal.todos', name: '待办', type: 'page', route: '/portal/todos' },
];

export const MOCK_EXAMPLES = ['我想看我的出差申请', '待我审批的出差申请', '通过一下这张出差申请'];

function mockConfirmationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `mock-${Date.now().toString(16)}`;
}

/** MOCK：按示例话语映射五态（真实路由由后端 portal 模块按权限与词法/LLM 决定）。 */
export function mockPortalRoute(query: string): PortalRouteResult {
  const q = query.trim();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  if (q.includes('不可用') || q.includes('维护')) {
    // MOCK：目标应用不可达的演示入口。
    return { type: 'navigate', route: '/app/trip-unavailable/trips', capability: { key: 'trip.request.list', name: '我的出差申请' } };
  }
  if (q.includes('降级')) {
    return { type: 'fallback', degraded: true, menu: MOCK_MENU };
  }
  if (q.includes('我的单')) {
    return {
      type: 'clarify',
      options: [{ label: '我提交的' }, { label: '待我审批的' }],
      missingParams: [],
    };
  }
  if (q.includes('我提交的') || (q.includes('出差') && (q.includes('我的') || q.includes('我想看') || q.includes('看一下')) && !q.includes('审批'))) {
    return { type: 'navigate', route: '/app/trip-request/trips', capability: { key: 'trip.request.list', name: '我的出差申请' } };
  }
  if (q.includes('待我审批')) {
    return { type: 'navigate', route: '/app/trip-request/trips/pending', capability: { key: 'trip.request.approve.list', name: '待我审批' } };
  }
  if (q.includes('驳回') && q.includes('出差')) {
    return {
      type: 'confirm_action',
      confirmation: {
        confirmationId: mockConfirmationId(),
        capabilityKey: 'trip.request.reject',
        capabilityName: '驳回出差申请',
        params: { id: 'demo-trip-001', approvalComment: '' },
        summary: '驳回出差申请「北京客户拜访」（申请人：张三）',
        commentRequired: true,
        expiresAt,
      },
    };
  }
  if (q.includes('通过') && q.includes('出差')) {
    return {
      type: 'confirm_action',
      confirmation: {
        confirmationId: mockConfirmationId(),
        capabilityKey: 'trip.request.approve',
        capabilityName: '通过出差申请',
        params: { id: 'demo-trip-001', approvalComment: '' },
        summary: '通过出差申请「北京客户拜访」（申请人：张三）',
        commentRequired: false,
        expiresAt,
      },
    };
  }
  if (q.includes('权限') || q.includes('管理员') || q.includes('删除')) {
    return { type: 'denied', message: '你没有权限使用该功能，可从下方菜单进入你有权的功能' };
  }
  return { type: 'fallback', menu: MOCK_MENU };
}

/** MOCK：模拟 confirm_action 执行成功（失败分支在真实模式下由 API 返回）。 */
export async function mockPortalExecute(req: ConfirmExecuteRequest): Promise<void> {
  void req;
  await Promise.resolve();
}

/** MOCK：应用页壳只读演示用最小线框（真实页面由业务应用/网关提供）。 */
export const MOCK_APP_ROWS = [
  {
    title: '北京客户拜访',
    destination: '北京',
    startDate: '2026-03-01',
    endDate: '2026-03-03',
    estimatedCost: 1234.5,
    status: 'PENDING',
  },
];
