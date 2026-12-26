// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeResponse } from '@xingyu/api-types';
import { AuthProvider } from '../auth';
import App from '../App';
import { apiFetch, logout } from '../api/client';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return { ...actual, apiFetch: vi.fn(), logout: vi.fn() };
});

const baseMe: MeResponse = {
  id: 'u1',
  userId: 'u1',
  email: 'zhang@example.com',
  username: 'zhangsan',
  displayName: '张三',
  tenantId: 't1',
  roles: ['developer', 'platform_admin'],
  permissions: ['dev.session.read', 'platform.model.manage'],
};

let currentMe: MeResponse = baseMe;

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

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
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

function unmountAll(): void {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = '';
}

function renderApp(path: string) {
  return mount(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function renderAppReady(path: string): Promise<void> {
  renderApp(path);
  await flush();
  await flush();
}

const settingsNav = (): HTMLElement | null => document.querySelector('nav[aria-label="设置导航"]');
const main = (): HTMLElement | null => document.querySelector('main');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  stubMatchMedia(false);
  document.cookie = 'sidebar_state=; max-age=0; path=/';
  currentMe = baseMe;
  vi.mocked(apiFetch).mockReset();
  vi.mocked(apiFetch).mockImplementation((async (url: string) => {
    if (url === '/api/v1/me') return currentMe;
    if (String(url).startsWith('/api/v1/admin/model-configs')) return { items: [], nextCursor: null };
    return {};
  }) as never);
  vi.mocked(logout).mockReset();
  vi.mocked(logout).mockResolvedValue(undefined);
});

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

describe('设置页导航与子路由', () => {
  it('/settings 默认展示个人设置与真实账号信息，退出登录调用 logout() 且防重复点击', async () => {
    await renderAppReady('/settings');

    const nav = settingsNav();
    expect(nav).not.toBeNull();
    const links = Array.from(nav?.querySelectorAll('a') ?? []);
    expect(links.map((a) => a.textContent)).toEqual(['个人设置', '模型设置', '系统设置']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/settings', '/settings/models', '/settings/system']);
    expect(nav?.querySelector('a[aria-current="page"]')?.textContent).toBe('个人设置');

    const content = main();
    expect(content?.textContent).toContain('个人设置');
    expect(content?.textContent).toContain('张三');
    expect(content?.textContent).toContain('zhangsan');
    expect(content?.textContent).toContain('zhang@example.com');
    expect(content?.textContent).toContain('u1');
    expect(content?.textContent).toContain('t1');
    expect(content?.textContent).toContain('developer');
    expect(content?.textContent).toContain('platform_admin');

    const logoutBtn = Array.from(content?.querySelectorAll('button') ?? []).find((b) => b.textContent?.includes('退出登录'));
    expect(logoutBtn).toBeTruthy();
    click(logoutBtn as HTMLButtonElement);
    await flush();
    click(logoutBtn as HTMLButtonElement);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('/settings/models 展示现有模型配置页；无 platform.model.manage 时显示 NoAccess', async () => {
    await renderAppReady('/settings/models');

    expect(settingsNav()?.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe('/settings/models');
    expect(main()?.textContent).toContain('模型设置');
    expect(main()?.textContent).toContain('添加模型');

    unmountAll();
    currentMe = { ...baseMe, permissions: ['dev.session.read'] };
    await renderAppReady('/settings/models');
    expect(settingsNav()?.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe('/settings/models');
    expect(main()?.textContent).toContain('无权限查看');
    expect(main()?.textContent).toContain('platform.model.manage');
  });

  it('/settings/system 展示租户/角色/权限数与七个管理入口快捷链接', async () => {
    await renderAppReady('/settings/system');

    expect(settingsNav()?.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe('/settings/system');
    const content = main();
    expect(content?.textContent).toContain('星宇AI 开发平台');
    expect(content?.textContent).toContain('t1');
    expect(content?.textContent).toContain('developer');
    expect(content?.textContent).toContain('platform_admin');
    expect(content?.textContent).toContain('2 项');
    expect(content?.textContent).toContain('开发工作台');

    for (const href of [
      '/admin/audit', '/admin/files', '/admin/todos', '/admin/sessions',
      '/admin/users', '/admin/roles', '/admin/capabilities',
    ]) {
      expect(content?.querySelector(`a[href="${href}"]`), `quick link ${href}`).not.toBeNull();
    }
  });

  it('WorkBuddy 分组仅包含真实设置项，搜索实时过滤且无结果展示空态', async () => {
    await renderAppReady('/settings');
    const nav = settingsNav();
    expect(nav?.textContent).toContain('设置');
    expect(nav?.textContent).toContain('功能');
    expect(nav?.textContent).toContain('系统');
    for (const fake of ['套餐', '积分', '外观', '快捷键', '记忆', '浏览器', '智能体', '助手']) {
      expect(nav?.textContent).not.toContain(fake);
    }
    const search = nav?.querySelector('input[aria-label="搜索设置项"]') as HTMLInputElement | null;
    expect(search).not.toBeNull();
    expect(search?.getAttribute('placeholder')).toBe('搜索设置项');

    setInputValue(search as HTMLInputElement, '模型');
    expect(Array.from(nav?.querySelectorAll('a') ?? []).map((a) => a.textContent)).toEqual(['模型设置']);
    expect(nav?.textContent).toContain('功能');
    expect(nav?.textContent).not.toContain('个人设置');
    expect(nav?.textContent).not.toContain('系统设置');

    setInputValue(search as HTMLInputElement, '不存在的设置');
    expect(Array.from(nav?.querySelectorAll('a') ?? []).length).toBe(0);
    expect(nav?.textContent).toContain('未找到设置项');

    setInputValue(search as HTMLInputElement, '');
    expect(Array.from(nav?.querySelectorAll('a') ?? []).length).toBe(3);
  });

  it('三个设置路由均高亮对应导航项并仅有一个 aria-current=page', async () => {
    const cases: Array<[string, string]> = [
      ['/settings', '个人设置'],
      ['/settings/models', '模型设置'],
      ['/settings/system', '系统设置'],
    ];
    for (const [path, label] of cases) {
      unmountAll();
      await renderAppReady(path);
      const nav = settingsNav();
      const current = Array.from(nav?.querySelectorAll('a[aria-current="page"]') ?? []);
      expect(current.length, path).toBe(1);
      expect(current[0].textContent, path).toBe(label);
      expect(current[0].getAttribute('href'), path).toBe(path);
    }
  });

  it('移动端/键盘基本结构：横向可滚动导航、焦点环、真实链接与按钮', async () => {
    await renderAppReady('/settings');
    const nav = settingsNav();
    const list = nav?.querySelector('ul');
    expect(list?.className).toContain('overflow-x-auto');
    expect(list?.className).toContain('md:flex-col');
    expect(nav?.className).toContain('md:w-60');
    expect(nav?.querySelector('input[aria-label="搜索设置项"]')).not.toBeNull();
    expect(nav?.querySelectorAll('li').length).toBe(3);
    for (const link of Array.from(nav?.querySelectorAll('a') ?? [])) {
      expect(link.className).toContain('focus-visible:ring-2');
      expect(link.getAttribute('href')).toBeTruthy();
    }
    const logoutBtn = Array.from(main()?.querySelectorAll('button') ?? []).find((b) => b.textContent?.includes('退出登录'));
    expect(logoutBtn?.tagName).toBe('BUTTON');
  });
});
