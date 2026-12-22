// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ERROR_MESSAGES } from '../api/client';
import { PortalHome, executeErrorOf, routeErrorOf, validateComment } from './PortalHome';

describe('PortalHome 路由失败文案', () => {
  it('429 走 warning 且文案为「操作太快，请稍后再试」', () => {
    expect(routeErrorOf(new ApiError('rate_limited', 'raw', undefined, undefined, 429))).toEqual({
      text: '操作太快，请稍后再试',
      tone: 'warning',
    });
  });

  it('其余失败 danger 且只用通用文案，不暴露后端 message', () => {
    expect(routeErrorOf(new ApiError('internal_error', 'stack trace detail'))).toEqual({
      text: '服务暂不可用，请稍后重试',
      tone: 'danger',
    });
    expect(routeErrorOf(new Error('boom'))).toEqual({ text: '服务暂不可用，请稍后重试', tone: 'danger' });
  });
});

describe('ConfirmDialog 审批意见校验（execute body 不误放字段）', () => {
  it('reject 必填：空 / 空白意见拦截，普通意见放行', () => {
    expect(validateComment('', true)).toBe('请填写审批意见');
    expect(validateComment('   ', true)).toBe('请填写审批意见');
    expect(validateComment('不同意', true)).toBeNull();
  });

  it('approve 可选：空意见放行', () => {
    expect(validateComment('', false)).toBeNull();
  });

  it('超 500 字拦截（trim 后计算），边界 500 放行', () => {
    expect(validateComment('x'.repeat(501), false)).toBe('审批意见最多 500 字');
    expect(validateComment('x'.repeat(500), false)).toBeNull();
  });
});

describe('execute 失败文案：409 / 429 / 其它', () => {
  it('409 conflict → 已被审批，可重试不关弹窗', () => {
    expect(executeErrorOf(new ApiError('conflict', 'raw', undefined, undefined, 409))).toBe('已被审批，请刷新后查看最新状态');
  });

  it('429 rate_limited → 对应文案，按钮不长时间锁死', () => {
    expect(executeErrorOf(new ApiError('rate_limited', 'raw', undefined, undefined, 429))).toBe(ERROR_MESSAGES.rate_limited);
  });

  it('其它 ApiError 用其 message，非 ApiError 用通用核对提示', () => {
    expect(executeErrorOf(new ApiError('invalid_transition', '状态不允许'))).toBe('状态不允许');
    expect(executeErrorOf(new Error('boom'))).toBe('执行结果未确认，请到出差申请详情核对后再试');
  });
});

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

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function openConfirmFromExample(): Promise<HTMLInputElement> {
  mount(React.createElement(PortalHome));
  const input = document.querySelector('input[aria-label="描述你想做的事"]') as HTMLInputElement;
  expect(input).not.toBeNull();
  act(() => input.focus());
  await flush();
  const example = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === '通过一下这张出差申请');
  expect(example).toBeTruthy();
  click(example as HTMLButtonElement);
  await flush(10);
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain('确认执行');
  return input;
}

describe('confirm_action 弹窗关闭后焦点归还搜索输入框', () => {
  it('点击取消卸载弹窗后焦点回到搜索输入框', async () => {
    const input = await openConfirmFromExample();
    const dialog = document.querySelector('[role="dialog"]');
    const textarea = dialog?.querySelector('textarea') as HTMLTextAreaElement | null;
    act(() => textarea?.focus());
    const cancel = Array.from(dialog?.querySelectorAll('button') ?? []).find((b) => b.textContent?.includes('取消'));
    expect(cancel).toBeTruthy();
    click(cancel as HTMLButtonElement);
    await flush(10);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('Esc 关闭弹窗后焦点回到搜索输入框（不被全局 Esc blur）', async () => {
    const input = await openConfirmFromExample();
    const dialog = document.querySelector('[role="dialog"]');
    const textarea = dialog?.querySelector('textarea') as HTMLTextAreaElement | null;
    act(() => textarea?.focus());
    expect(document.activeElement).toBe(textarea);

    keyDown(textarea as HTMLTextAreaElement, 'Escape');
    await flush(10);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('无弹窗时 Esc 仍关闭命令框并 blur 搜索输入框（既有行为不变）', async () => {
    mount(React.createElement(PortalHome));
    const input = document.querySelector('input[aria-label="描述你想做的事"]') as HTMLInputElement;
    act(() => input.focus());
    await flush();
    expect(document.body.textContent).toContain('Enter 发送 · Esc 关闭');
    keyDown(input, 'Escape');
    await flush();
    expect(document.activeElement).not.toBe(input);
    expect(document.body.textContent).not.toContain('Enter 发送 · Esc 关闭');
  });
});
