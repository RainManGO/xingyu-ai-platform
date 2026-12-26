// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeResponse } from '@xingyu/api-types';
import { AuthProvider } from './auth';
import { Layout, deriveBreadcrumb } from './Layout';

const mounted: Array<{ root: Root; container: HTMLElement }> = [];

function mount(node: React.ReactElement): { container: HTMLElement } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  mounted.push({ root, container });
  return { container };
}

function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function keyDown(el: EventTarget, key: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

const flush = async (ms = 0) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

function stubMatchMedia(initialMatches: boolean) {
  const mql = {
    matches: initialMatches,
    media: '(max-width: 767px)',
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
}

function jsonResponse(data: unknown, status = 200): Response {
  const headers = new Map<string, string>([['content-type', 'application/json']]);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (key: string) => headers.get(key.toLowerCase()) ?? null },
    json: async () => data,
  } as unknown as Response;
}

function meResponse(permissions: string[]): MeResponse {
  return {
    id: 'u1',
    userId: 'u1',
    email: 'zhang@example.com',
    username: 'zhangsan',
    displayName: '张三',
    tenantId: 't1',
    roles: ['developer'],
    permissions,
  };
}

function stubFetch(me: MeResponse): void {
  vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(me)));
}

function renderLayout(path: string, permissions = ['dev.session.read']): { container: HTMLElement } {
  stubFetch(meResponse(permissions));
  return mount(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Layout>
          <div>页面内容</div>
        </Layout>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const navLink = (href: string): HTMLAnchorElement | null =>
  document.querySelector(`[data-slot="sidebar-menu-button"][href="${href}"]`);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  stubMatchMedia(false);
  document.cookie = 'sidebar_state=; max-age=0; path=/';
});

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('Layout 侧边栏', () => {
  it('渲染品牌、两组导航分组与全部路由链接，当前路由 aria-current=page', async () => {
    renderLayout('/admin/audit');
    await flush();

    expect(document.body.textContent).toContain('星宇AI');
    expect(document.body.textContent).toContain('开发工作台');
    const groupLabels = Array.from(document.querySelectorAll('[data-slot="sidebar-group-label"]')).map((el) => el.textContent);
    expect(groupLabels).toEqual(['平台', '管理']);

    const platformGroup = document.querySelector('[data-slot="sidebar-group"]');
    expect(platformGroup?.textContent).not.toContain('模型配置');

    const footer = document.querySelector('[data-slot="sidebar-footer"]');
    expect(footer?.querySelector('a[aria-label="设置"]')?.getAttribute('href')).toBe('/settings');
    expect(footer?.querySelector('[data-slot="sidebar-menu-button"][href="/settings"]')).toBeNull();

    const expectedHrefs = [
      '/', '/apps',
      '/admin/audit', '/admin/files', '/admin/todos', '/admin/sessions',
      '/admin/users', '/admin/roles', '/admin/capabilities',
    ];
    for (const href of expectedHrefs) {
      expect(navLink(href), `link ${href}`).not.toBeNull();
    }

    const active = document.querySelector('[data-slot="sidebar-menu-button"][aria-current="page"]');
    expect(active?.getAttribute('href')).toBe('/admin/audit');
    expect(active?.getAttribute('data-active')).toBe('true');
  });

  it('active 匹配：/ 精确、/apps 含子路由、/settings* 齿轮与 /admin/* 对应项', async () => {
    const cases: Array<[string, string]> = [
      ['/', '/'],
      ['/sessions/s1', '/'],
      ['/review/s1', '/'],
      ['/apps', '/apps'],
      ['/apps/demo', '/apps'],
      ['/settings', '/settings'],
      ['/settings/models', '/settings'],
      ['/settings/system', '/settings'],
      ['/admin/users', '/admin/users'],
    ];
    for (const [path, expectedHref] of cases) {
      for (const { root, container } of mounted.splice(0)) {
        act(() => root.unmount());
        container.remove();
      }
      document.body.innerHTML = '';
      renderLayout(path);
      await flush();
      const active = document.querySelector('a[aria-current="page"]');
      expect(active?.getAttribute('href'), `path ${path}`).toBe(expectedHref);
      expect(active?.getAttribute('data-active'), `path ${path}`).toBe('true');
    }
  });

  it('底部为单行用户信息 + 右侧纯齿轮设置入口（无文字、aria-label/tooltip、active）', async () => {
    renderLayout('/settings/models');
    await flush();
    const footer = document.querySelector('[data-slot="sidebar-footer"]');
    expect(footer?.textContent).toContain('张三');
    expect(footer?.textContent).not.toContain('设置');
    const settingsLink = footer?.querySelector('a[aria-label="设置"]') as HTMLAnchorElement | null;
    expect(settingsLink).not.toBeNull();
    expect(settingsLink?.getAttribute('href')).toBe('/settings');
    expect(settingsLink?.textContent?.trim()).toBe('');
    expect(settingsLink?.getAttribute('aria-current')).toBe('page');
    expect(settingsLink?.getAttribute('data-active')).toBe('true');
    expect(footer?.querySelector('[data-slot="sidebar-menu-button"][href="/settings"]')).toBeNull();
    expect(footer?.querySelectorAll('a').length).toBe(1);

    if (settingsLink) act(() => settingsLink.focus());
    await flush();
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('设置');
  });

  it('折叠为图标栏时齿轮仍可访问并显示 tooltip', async () => {
    renderLayout('/settings/system');
    await flush();
    const trigger = document.querySelector('[data-slot="sidebar-trigger"]');
    if (trigger) click(trigger);
    expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state')).toBe('collapsed');
    const settingsLink = document.querySelector('[data-slot="sidebar-footer"] a[aria-label="设置"]') as HTMLAnchorElement | null;
    expect(settingsLink).not.toBeNull();
    expect(settingsLink?.getAttribute('aria-current')).toBe('page');
    if (settingsLink) act(() => settingsLink.focus());
    await flush();
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('设置');
  });

  it('面包屑按路由派生并渲染在顶栏', async () => {
    expect(deriveBreadcrumb('/')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '工作台' },
    ]);
    expect(deriveBreadcrumb('/sessions/s1')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '会话' },
    ]);
    expect(deriveBreadcrumb('/review/s1')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '代码审查' },
    ]);
    expect(deriveBreadcrumb('/apps')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '应用' },
    ]);
    expect(deriveBreadcrumb('/apps/demo')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '应用', href: '/apps' }, { label: 'demo' },
    ]);
    expect(deriveBreadcrumb('/admin/audit')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '管理' }, { label: '审计' },
    ]);
    expect(deriveBreadcrumb('/admin/sessions')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '管理' }, { label: '开发会话' },
    ]);
    expect(deriveBreadcrumb('/settings')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '设置', href: '/settings' }, { label: '个人设置' },
    ]);
    expect(deriveBreadcrumb('/settings/models')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '设置', href: '/settings' }, { label: '模型设置' },
    ]);
    expect(deriveBreadcrumb('/settings/system')).toEqual([
      { label: '开发工作台', href: '/' }, { label: '设置', href: '/settings' }, { label: '系统设置' },
    ]);

    renderLayout('/admin/audit');
    await flush();
    const breadcrumb = document.querySelector('nav[aria-label="breadcrumb"]');
    expect(breadcrumb?.textContent).toContain('开发工作台');
    expect(breadcrumb?.textContent).toContain('管理');
    expect(breadcrumb?.querySelector('[aria-current="page"]')?.textContent).toBe('审计');
  });

  it('分组可折叠/展开（aria-expanded 与链接显隐）', async () => {
    renderLayout('/');
    await flush();
    const platformTrigger = document.querySelector('[data-slot="sidebar-group-label"]');
    expect(platformTrigger?.tagName).toBe('BUTTON');
    expect(platformTrigger?.getAttribute('aria-expanded')).toBe('true');
    expect(navLink('/apps')).not.toBeNull();
    if (platformTrigger) click(platformTrigger);
    expect(platformTrigger?.getAttribute('aria-expanded')).toBe('false');
    expect(navLink('/apps')).toBeNull();
    if (platformTrigger) click(platformTrigger);
    expect(platformTrigger?.getAttribute('aria-expanded')).toBe('true');
    expect(navLink('/apps')).not.toBeNull();
  });

  it('侧栏折叠切换与 cookie 持久化', async () => {
    renderLayout('/');
    await flush();
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    expect(sidebar?.getAttribute('data-state')).toBe('expanded');
    const trigger = document.querySelector('[data-slot="sidebar-trigger"]');
    if (trigger) click(trigger);
    expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state')).toBe('collapsed');
    expect(document.cookie).toContain('sidebar_state=false');
  });

  it('铃铛固定显示，进入门户仅在有业务权限时显示', async () => {
    renderLayout('/');
    await flush();
    const bell = document.querySelector('a[aria-label="待办通知"]');
    expect(bell?.getAttribute('href')).toBe('/admin/todos');
    expect(bell?.textContent).toContain('0');
    expect(Array.from(document.querySelectorAll('button')).some((b) => b.textContent?.includes('进入门户'))).toBe(false);

    for (const { root, container } of mounted.splice(0)) {
      act(() => root.unmount());
      container.remove();
    }
    document.body.innerHTML = '';
    renderLayout('/', ['dev.session.read', 'portal.request.read']);
    await flush();
    expect(Array.from(document.querySelectorAll('button')).some((b) => b.textContent?.includes('进入门户'))).toBe(true);
  });

  it('显示当前用户信息与底部设置入口；侧栏不再提供退出登录', async () => {
    renderLayout('/');
    await flush();
    expect(document.body.textContent).toContain('张三');
    expect(document.body.textContent).toContain('zhangsan');
    expect(document.body.textContent).toContain('zhang@example.com');
    const footer = document.querySelector('[data-slot="sidebar-footer"]');
    expect(footer?.querySelector('a[aria-label="设置"]')?.getAttribute('href')).toBe('/settings');
    expect(footer?.querySelector('[data-slot="sidebar-menu-button"][href="/settings"]')).toBeNull();
    expect(footer?.textContent).not.toContain('退出登录');
    expect(document.body.textContent).not.toContain('退出登录');
    expect(Array.from(document.querySelectorAll('button')).some((b) => b.textContent?.includes('退出登录'))).toBe(false);
  });

  it('移动端渲染 Sheet 抽屉并可关闭', async () => {
    stubMatchMedia(true);
    renderLayout('/');
    await flush();
    expect(document.querySelector('[data-slot="sidebar-container"]')).toBeNull();
    const trigger = document.querySelector('[data-slot="sidebar-trigger"]');
    if (trigger) click(trigger);
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('导航菜单');
    expect(dialog?.textContent).toContain('工作台');
    expect(dialog?.querySelector('a[aria-label="设置"]')?.getAttribute('href')).toBe('/settings');

    const close = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('关闭'));
    if (close) click(close);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    if (trigger) click(trigger);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    keyDown(document, 'Escape');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
