import { describe, expect, it } from 'vitest';
import { MOCK_MENU, mockPortalRoute } from './portalMock';

describe('MOCK 门户五态映射（演示用）', () => {
  it('navigate：我的出差申请 / 待我审批的出差申请', () => {
    const mine = mockPortalRoute('我想看我的出差申请');
    expect(mine.type).toBe('navigate');
    expect(mine.route).toBe('/app/trip-request/trips');
    const pending = mockPortalRoute('待我审批的出差申请');
    expect(pending.type).toBe('navigate');
    expect(pending.route).toBe('/app/trip-request/trips/pending');
  });

  it('confirm_action：通过（意见可选，5 分钟有效期）/ 驳回（意见必填）', () => {
    const approve = mockPortalRoute('通过一下这张出差申请');
    expect(approve.type).toBe('confirm_action');
    expect(approve.confirmation?.capabilityKey).toBe('trip.request.approve');
    expect(approve.confirmation?.commentRequired).toBe(false);
    expect(approve.confirmation?.expiresAt).toBeTruthy();
    const minutes = (new Date(approve.confirmation!.expiresAt!).getTime() - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(4.5);
    expect(minutes).toBeLessThanOrEqual(5.01);

    const reject = mockPortalRoute('驳回这张出差申请');
    expect(reject.type).toBe('confirm_action');
    expect(reject.confirmation?.commentRequired).toBe(true);
  });

  it('clarify：我的单 → 2 个授权选项，点选后可重新路由', () => {
    const clarify = mockPortalRoute('我的单');
    expect(clarify.type).toBe('clarify');
    expect(clarify.options?.length).toBeGreaterThanOrEqual(2);
    expect(clarify.options?.length).toBeLessThanOrEqual(3);
    const first = clarify.options![0].label;
    expect(mockPortalRoute(first).type).toBe('navigate');
  });

  it('denied：通用文案态且不返回任何能力细节', () => {
    const denied = mockPortalRoute('帮我看看管理员权限的申请');
    expect(denied.type).toBe('denied');
    const serialized = JSON.stringify(denied);
    expect(serialized).not.toContain('capability');
    expect(serialized).not.toContain('route');
    expect(serialized).not.toContain('trip.request');
  });

  it('fallback：无匹配 + 菜单兜底；降级时 degraded=true', () => {
    const fallback = mockPortalRoute('今天天气怎么样');
    expect(fallback.type).toBe('fallback');
    expect(fallback.menu?.length).toBe(MOCK_MENU.length);
    expect(fallback.degraded).toBeUndefined();
    expect(mockPortalRoute('模拟降级场景').degraded).toBe(true);
  });

  it('navigate 目标不可达演示（未知应用 → AppShell 维护页）', () => {
    const r = mockPortalRoute('演示应用不可用');
    expect(r.type).toBe('navigate');
    expect(r.route).toBe('/app/trip-unavailable/trips');
  });

  it('契约字段核对：五态以 type 判别，denied 带通用 message、confirm_action 带 confirmation', () => {
    const denied = mockPortalRoute('帮我看看管理员权限的申请');
    expect(denied.type).toBe('denied');
    if (denied.type === 'denied') expect(denied.message).toContain('没有权限');

    const confirm = mockPortalRoute('通过一下这张出差申请');
    expect(confirm.type).toBe('confirm_action');
    if (confirm.type === 'confirm_action') {
      expect(confirm.confirmation.confirmationId).toBeTruthy();
      expect(confirm.confirmation.params).toBeTruthy();
      expect(confirm.confirmation.summary).toBeTruthy();
    }
  });
});
