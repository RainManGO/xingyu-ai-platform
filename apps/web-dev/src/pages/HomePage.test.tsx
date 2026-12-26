// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DevSession, MeResponse } from '@xingyu/api-types';
import { AuthProvider } from '../auth';
import { HomePage } from './HomePage';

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

function jsonResponse(data: unknown, status = 200): Response {
  const headers = new Map<string, string>([['content-type', 'application/json']]);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (key: string) => headers.get(key.toLowerCase()) ?? null },
    json: async () => data,
  } as unknown as Response;
}

const me: MeResponse = {
  id: 'u1',
  userId: 'u1',
  email: 'zhang@example.com',
  username: 'zhangsan',
  displayName: '张三',
  tenantId: 't1',
  roles: ['developer'],
  permissions: ['dev.session.read', 'dev.request.create'],
};

function session(id: string, title: string | null, state = 'DRAFT'): DevSession {
  return {
    id,
    title,
    state,
    createdBy: 'u1',
    specId: null,
    planId: null,
    codeVersionId: null,
    testRunId: null,
    deploymentId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T03:04:05.000Z',
  };
}

function stubFetch(
  sessionsHandler: (init?: RequestInit) => Promise<Response> | Response,
  meData: MeResponse = me,
): Array<{ url: string; method: string; body?: string }> {
  const requests: Array<{ url: string; method: string; body?: string }> = [];
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    requests.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
    if (url === '/api/v1/me') return Promise.resolve(jsonResponse(meData));
    return Promise.resolve(sessionsHandler(init));
  }));
  return requests;
}

function renderHome(): { container: HTMLElement } {
  return mount(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/sessions/:id" element={<div data-testid="session-detail">会话详情</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

function buttonByText(text: string): HTMLButtonElement {
  const el = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(text));
  if (!el) throw new Error(`button not found: ${text}`);
  return el;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('HomePage', () => {
  it('加载态渲染 3 列卡片骨架 + 下方大块骨架，加载后渲染会话卡片与快捷入口', async () => {
    let resolveSessions!: (res: Response) => void;
    const sessionsPromise = new Promise<Response>((resolve) => { resolveSessions = resolve; });
    stubFetch(() => sessionsPromise);

    const { container } = renderHome();
    await flush();
    await flush();

    expect(buttonByText('新建会话')).toBeTruthy();
    const loading = container.querySelector('[aria-busy="true"]');
    expect(loading).not.toBeNull();
    expect(loading?.querySelectorAll('.animate-pulse').length).toBeGreaterThanOrEqual(10);
    expect(loading?.querySelector('.md\\:grid-cols-3')).not.toBeNull();
    expect(loading?.querySelector('.h-48')).not.toBeNull();

    resolveSessions(jsonResponse({ items: [session('s1', '北京出差')], nextCursor: null }));
    await flush();
    await flush();

    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(container.textContent).toContain('北京出差');
    expect(container.textContent).toContain('DRAFT');
    expect(container.textContent).toContain('更新于');
    const sessionLinks = Array.from(container.querySelectorAll('a[href="/sessions/s1"]'));
    expect(sessionLinks.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('a[href="/apps"]')).not.toBeNull();
    expect(container.querySelector('a[href="/settings/models"]')).not.toBeNull();
    expect(container.querySelector('a[href="/admin/audit"]')).not.toBeNull();
  });

  it('空列表渲染 EmptyState；无 dev.request.create 权限时不显示新建会话', async () => {
    stubFetch(() => jsonResponse({ items: [], nextCursor: null }), { ...me, permissions: ['dev.session.read'] });
    const { container } = renderHome();
    await flush();
    await flush();
    expect(container.textContent).toContain('暂无开发会话');
    expect(Array.from(container.querySelectorAll('button')).some((b) => b.textContent?.includes('新建会话'))).toBe(false);
  });

  it('新建会话：可填标题、创建中防重复、POST 后跳转 /sessions/:id', async () => {
    let resolveCreate!: (res: Response) => void;
    const createPromise = new Promise<Response>((resolve) => { resolveCreate = resolve; });
    const requests = stubFetch((init) => {
      if ((init?.method ?? 'GET').toUpperCase() === 'POST') return createPromise;
      return jsonResponse({ items: [], nextCursor: null });
    });

    const { container } = renderHome();
    await flush();
    await flush();
    click(buttonByText('新建会话'));
    const input = container.querySelector('input') as HTMLInputElement;
    expect(input).not.toBeNull();
    setInputValue(input, '新需求');

    click(buttonByText('创建并进入'));
    const submitting = buttonByText('创建中…');
    expect(submitting.disabled).toBe(true);

    const post = requests.find((r) => r.method === 'POST');
    expect(post?.url).toBe('/api/v1/dev/sessions');
    expect(post?.body).toBe(JSON.stringify({ title: '新需求' }));

    resolveCreate(jsonResponse(session('new1', '新需求')));
    await flush();
    await flush();
    expect(container.querySelector('[data-testid="session-detail"]')?.textContent).toBe('会话详情');
  });

  it('新建会话失败时显示错误 Alert 并恢复按钮态', async () => {
    stubFetch((init) => {
      if ((init?.method ?? 'GET').toUpperCase() === 'POST') {
        return jsonResponse({ code: 'validation_failed', title: 'bad', detail: 'bad' }, 422);
      }
      return jsonResponse({ items: [], nextCursor: null });
    });
    const { container } = renderHome();
    await flush();
    await flush();
    click(buttonByText('新建会话'));
    click(buttonByText('创建并进入'));
    await flush();
    await flush();
    const alert = container.querySelector('[role="status"]');
    expect(alert?.textContent).toContain('提交的内容不符合要求，请检查后重试');
    expect(buttonByText('创建并进入').disabled).toBe(false);
    expect(container.querySelector('[data-testid="session-detail"]')).toBeNull();
  });

  it('会话列表加载失败时显示错误 Alert', async () => {
    stubFetch(() => jsonResponse({ code: 'internal_error', title: 'err', detail: 'err' }, 500));
    const { container } = renderHome();
    await flush();
    await flush();
    const alert = container.querySelector('[role="status"]');
    expect(alert?.textContent).toContain('服务异常，请稍后重试');
  });
});
