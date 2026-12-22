// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SidebarProvider,
  Sidebar,
  SidebarTrigger,
  SidebarInset,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from './sidebar';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './collapsible';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from './breadcrumb';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './sheet';
import { useIsMobile } from './use-mobile';

const html = (node: React.ReactElement): string => renderToStaticMarkup(node);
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

function stubMatchMedia(initialMatches: boolean) {
  let current = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql = {
    get matches() { return current; },
    media: '(max-width: 767px)',
    onchange: null,
    addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => { listeners.add(cb); },
    removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => { listeners.delete(cb); },
    addListener: (cb: (event: MediaQueryListEvent) => void) => { listeners.add(cb); },
    removeListener: (cb: (event: MediaQueryListEvent) => void) => { listeners.delete(cb); },
    dispatchEvent: () => true,
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  return {
    listenerCount: () => listeners.size,
    setMatches(next: boolean) {
      current = next;
      act(() => {
        listeners.forEach((cb) => cb({ matches: next, media: mql.media } as MediaQueryListEvent));
      });
    },
    mql,
  };
}

const flush = async (ms = 0) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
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

describe('useIsMobile', () => {
  it('按 matchMedia 返回初始值并监听变化，卸载时清理监听', () => {
    const media = stubMatchMedia(false);
    function Probe() {
      const isMobile = useIsMobile();
      return <span data-testid="probe">{String(isMobile)}</span>;
    }
    const { container } = mount(<Probe />);
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('false');
    expect(media.listenerCount()).toBe(1);
    media.setMatches(true);
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('true');
    act(() => {
      mounted[0].root.unmount();
    });
    mounted.length = 0;
    expect(media.listenerCount()).toBe(0);
  });

  it('无 matchMedia 时安全返回 false', () => {
    vi.stubGlobal('matchMedia', undefined);
    function Probe() {
      return <span data-testid="probe">{String(useIsMobile())}</span>;
    }
    const { container } = mount(<Probe />);
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('false');
  });
});

describe('SidebarProvider / Sidebar', () => {
  it('桌面折叠切换 data-state、写 cookie，并保留 Trigger 可访问名称', () => {
    stubMatchMedia(false);
    mount(
      <SidebarProvider>
        <Sidebar collapsible="icon" variant="inset">
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive tooltip="工作台">
                      <a href="/">工作台</a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <SidebarInset>
          <SidebarTrigger />
          <main>内容</main>
        </SidebarInset>
      </SidebarProvider>,
    );
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    expect(sidebar?.getAttribute('data-state')).toBe('expanded');
    expect(sidebar?.getAttribute('data-variant')).toBe('inset');
    expect(sidebar?.getAttribute('data-collapsible')).toBe('');
    const trigger = document.querySelector('[data-slot="sidebar-trigger"]');
    expect(trigger?.getAttribute('aria-label')).toBeNull();
    expect(trigger?.textContent).toContain('切换侧边栏');
    expect(document.querySelector('[data-slot="sidebar-menu-button"]')?.getAttribute('data-active')).toBe('true');

    if (trigger) click(trigger);
    expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state')).toBe('collapsed');
    expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-collapsible')).toBe('icon');
    expect(document.cookie).toContain('sidebar_state=false');

    if (trigger) click(trigger);
    expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state')).toBe('expanded');
    expect(document.cookie).toContain('sidebar_state=true');
  });

  it('折叠为 icon 模式时 SidebarMenuButton 的 tooltip 可显示', async () => {
    stubMatchMedia(false);
    mount(
      <SidebarProvider defaultOpen={false}>
        <Sidebar collapsible="icon">
          <SidebarContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="工作台提示">
                  <a href="/">工作台</a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
        </Sidebar>
      </SidebarProvider>,
    );
    const link = document.querySelector('[data-slot="sidebar-menu-button"]') as HTMLElement;
    expect(link).not.toBeNull();
    act(() => link.focus());
    await flush(30);
    const tooltip = document.querySelector('[role="tooltip"]');
    expect(tooltip?.textContent).toContain('工作台提示');
  });

  it('移动端渲染为 Sheet 抽屉，可打开并关闭', async () => {
    stubMatchMedia(true);
    mount(
      <SidebarProvider>
        <Sidebar collapsible="icon" variant="inset">
          <SidebarContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <a href="/apps">应用</a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
        </Sidebar>
        <SidebarInset>
          <SidebarTrigger />
          <main>内容</main>
        </SidebarInset>
      </SidebarProvider>,
    );
    expect(document.querySelector('[data-slot="sidebar-container"]')).toBeNull();
    const trigger = document.querySelector('[data-slot="sidebar-trigger"]');
    if (trigger) click(trigger);
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('data-mobile')).toBe('true');
    expect(dialog?.textContent).toContain('导航菜单');
    expect(dialog?.textContent).toContain('应用');

    keyDown(document, 'Escape');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('Ctrl/Cmd+B 切换折叠状态；useSidebar 在 Provider 外报错', () => {
    stubMatchMedia(false);
    let captured: ReturnType<typeof useSidebar> | null = null;
    function Capture() {
      captured = useSidebar();
      return null;
    }
    mount(
      <SidebarProvider>
        <Capture />
        <Sidebar collapsible="icon"><SidebarContent /></Sidebar>
      </SidebarProvider>,
    );
    keyDown(window, 'b');
    expect(captured?.state).toBe('expanded');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(captured?.state).toBe('collapsed');

    function Outside() {
      useSidebar();
      return null;
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => mount(<Outside />)).toThrow('useSidebar must be used within a SidebarProvider.');
    spy.mockRestore();
  });
});

describe('Tooltip', () => {
  it('聚焦触发器后显示 TooltipContent', async () => {
    mount(
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger>触发</TooltipTrigger>
          <TooltipContent>提示内容</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    const trigger = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === '触发');
    expect(trigger).toBeTruthy();
    if (trigger) act(() => trigger.focus());
    await flush(30);
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('提示内容');
  });
});

describe('Collapsible', () => {
  it('Trigger aria-expanded 与内容显隐随点击切换', () => {
    mount(
      <Collapsible>
        <CollapsibleTrigger>分组</CollapsibleTrigger>
        <CollapsibleContent>子项内容</CollapsibleContent>
      </Collapsible>,
    );
    const trigger = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === '分组');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(document.body.textContent).not.toContain('子项内容');
    if (trigger) click(trigger);
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.textContent).toContain('子项内容');
    if (trigger) click(trigger);
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('Breadcrumb', () => {
  it('渲染 nav/ol/li 语义、asChild 链接、分隔符与当前页 aria-current', () => {
    const out = html(
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild><a href="/dev/">开发工作台</a></BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>审计</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>,
    );
    expect(out).toContain('aria-label="breadcrumb"');
    expect(out).toContain('<ol');
    expect(out).toContain('<li');
    expect(out).toContain('href="/dev/"');
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('aria-current="page"');
    expect(out).toContain('审计');
  });
});

describe('Sheet', () => {
  it('打开时渲染 dialog 并使用 SheetTitle/Description 提供可访问名称', () => {
    mount(
      <Sheet open>
        <SheetContent side="left">
          <SheetHeader>
            <SheetTitle>抽屉标题</SheetTitle>
            <SheetDescription>抽屉描述</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>,
    );
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const labelledBy = dialog?.getAttribute('aria-labelledby');
    expect(labelledBy && document.getElementById(labelledBy)?.textContent).toBe('抽屉标题');
    const describedBy = dialog?.getAttribute('aria-describedby');
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe('抽屉描述');
  });
});
