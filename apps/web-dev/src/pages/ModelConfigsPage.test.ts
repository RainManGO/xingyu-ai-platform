// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelConfig, ModelConfigInput } from '@xingyu/api-types';
import { ModelConfigsPage, displayKey, formErrorOf, normalizeBaseUrl, validateInput } from './ModelConfigsPage';
import { ApiError, apiFetch } from '../api/client';

vi.mock('../auth', () => {
  const permissions = ['platform.model.manage'];
  return { useAuth: () => ({ me: null, permissions, loading: false, reload: () => {} }) };
});
vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return { ...actual, apiFetch: vi.fn() };
});

const valid = { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4' };

const base: ModelConfig = {
  id: '1', name: 'x', baseUrl: 'https://x', model: 'm',
  hasApiKey: false, apiKeyLast4: null, timeoutMs: 30000,
  isDefault: false, enabled: true, createdBy: 'u', updatedBy: 'u',
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};

describe('模型配置 API Key 掩码（不展示明文）', () => {
  it('hasApiKey + apiKeyLast4 → 圆点掩码，无 key → 未设置', () => {
    expect(displayKey({ ...base, hasApiKey: true, apiKeyLast4: 'abcd' })).toBe('••••••••abcd');
    expect(displayKey({ ...base, hasApiKey: true, apiKeyLast4: null })).toBe('••••••••');
    expect(displayKey(base)).toBe('未设置');
  });

  it('展示不含任何明文 key 字段', () => {
    expect(JSON.stringify(displayKey({ ...base, hasApiKey: true, apiKeyLast4: 'wxyz' }))).not.toContain('secret');
  });
});

describe('模型配置表单校验（与服务端 strict 边界一致）', () => {
  it('name 1–100、model 1–200、baseUrl http(s) ≤500', () => {
    expect(validateInput({ ...valid, name: '' }, false)).toContain('名称');
    expect(validateInput({ ...valid, name: 'x'.repeat(101) }, false)).toContain('名称');
    expect(validateInput({ ...valid, model: '' }, false)).toContain('模型标识');
    expect(validateInput({ ...valid, model: 'x'.repeat(201) }, false)).toContain('模型标识');
    expect(validateInput({ ...valid, baseUrl: 'ftp://x' }, false)).toContain('Base URL');
    expect(validateInput({ ...valid, baseUrl: 'https://x' + 'a'.repeat(500) }, false)).toContain('Base URL');
    expect(validateInput(valid, false)).toBeNull();
  });

  it('apiKey 可省略；出现则 trim 后 1–500，空串由前端省略不发送', () => {
    expect(validateInput({ ...valid, apiKey: '' }, false)).toBeNull(); // 省略 = 无鉴权
    expect(validateInput({ ...valid, apiKey: 'x'.repeat(501) }, false)).toContain('API Key');
    expect(validateInput({ ...valid, apiKey: '   ' }, false)).toContain('API Key'); // 出现但 trim 后为空 → 前端拦
  });

  it('timeoutMs 1000–60000，默认 30000', () => {
    expect(validateInput({ ...valid, timeoutMs: 999 }, false)).toContain('超时');
    expect(validateInput({ ...valid, timeoutMs: 60001 }, false)).toContain('超时');
    expect(validateInput({ ...valid, timeoutMs: 1000 }, false)).toBeNull();
    expect(validateInput({ ...valid, timeoutMs: 60000 }, false)).toBeNull();
    expect(validateInput({ ...valid, timeoutMs: 30000 }, false)).toBeNull();
  });

  it('编辑时 apiKey 留空 = 不修改，放行', () => {
    expect(validateInput({ ...valid, apiKey: '' }, true)).toBeNull();
  });

  it('baseUrl 去尾部斜杠', () => {
    expect(normalizeBaseUrl('https://x/v1/')).toBe('https://x/v1');
    expect(normalizeBaseUrl('https://x/v1///')).toBe('https://x/v1');
    expect(normalizeBaseUrl(' https://x/v1 ')).toBe('https://x/v1');
  });
});

describe('写请求错误映射', () => {
  it('422 errors[] 逐字段展示', () => {
    const err = new ApiError('validation_failed', 'raw', undefined, [
      { field: 'baseUrl', code: 'format', message: '格式错误' },
      { field: 'timeoutMs', code: 'range', message: '超出范围' },
    ], 422);
    expect(formErrorOf(err)).toContain('baseUrl: 格式错误');
    expect(formErrorOf(err)).toContain('timeoutMs: 超出范围');
  });

  it('409 名称冲突 / 404 / 503 保留中文 detail', () => {
    expect(formErrorOf(new ApiError('conflict', 'raw', undefined, undefined, 409))).toContain('名称已存在');
    expect(formErrorOf(new ApiError('not_found', 'raw', undefined, undefined, 404))).toContain('不存在');
    const e503 = new ApiError('model_unavailable', '缺少 MODEL_CONFIG_SECRET', undefined, undefined, 503);
    expect(formErrorOf(e503)).toContain('MODEL_CONFIG_SECRET');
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
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  vi.mocked(apiFetch).mockReset();
});

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('删除确认弹窗关闭后焦点归还触发的行删除按钮', () => {
  async function openDeleteDialog(): Promise<HTMLButtonElement> {
    vi.mocked(apiFetch).mockResolvedValue({ items: [base], nextCursor: null } as never);
    mount(React.createElement(ModelConfigsPage));
    await flush();
    await flush();
    const deleteBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === '删除');
    expect(deleteBtn).toBeTruthy();
    click(deleteBtn as HTMLButtonElement);
    await flush();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    return deleteBtn as HTMLButtonElement;
  }

  it('取消关闭后焦点回到该行删除按钮', async () => {
    const deleteBtn = await openDeleteDialog();
    const dialog = document.querySelector('[role="alertdialog"]');
    const cancel = Array.from(dialog?.querySelectorAll('button') ?? []).find((b) => b.textContent?.includes('取消'));
    expect(cancel).toBeTruthy();
    click(cancel as HTMLButtonElement);
    await flush();
    await flush();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement).toBe(deleteBtn);
  });

  it('Esc 关闭后焦点回到该行删除按钮', async () => {
    const deleteBtn = await openDeleteDialog();
    keyDown(document.activeElement ?? document.body, 'Escape');
    await flush();
    await flush();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement).toBe(deleteBtn);
  });
});


function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
}

function mockModelApi(initial: ModelConfig[] = []) {
  let items = [...initial];
  vi.mocked(apiFetch).mockImplementation((async (url: string, init?: RequestInit) => {
    if (url === '/api/v1/admin/model-configs') {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as ModelConfigInput;
        items = [{ ...base, id: 'new', name: body.name, baseUrl: body.baseUrl, model: body.model }, ...items];
        return {};
      }
      return { items, nextCursor: null };
    }
    return {};
  }) as unknown as typeof apiFetch);
}

async function renderModelPage(initial: ModelConfig[] = []): Promise<void> {
  mockModelApi(initial);
  mount(React.createElement(ModelConfigsPage));
  await flush();
  await flush();
}

async function openAddDialog(): Promise<HTMLButtonElement> {
  await renderModelPage();
  const add = findButton('添加模型');
  expect(add).toBeTruthy();
  click(add as HTMLButtonElement);
  await flush();
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  return add as HTMLButtonElement;
}

async function openEditDialog(): Promise<HTMLButtonElement> {
  await renderModelPage([base]);
  const edit = findButton('编辑');
  expect(edit).toBeTruthy();
  click(edit as HTMLButtonElement);
  await flush();
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain('编辑模型：x');
  return edit as HTMLButtonElement;
}

describe('新增/编辑模型弹窗（Dialog）', () => {
  it('点击「添加模型」以 Dialog 展示表单；编辑复用同一 Dialog 并回填', async () => {
    await openAddDialog();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('添加模型');
    expect(dialog?.querySelector('form')).not.toBeNull();
    click(findButton('取消') as HTMLButtonElement);
    await flush();
    await flush();
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    unmountAllForTest();
    const edit = await openEditDialog();
    const editDialog = document.querySelector('[role="dialog"]');
    expect(editDialog?.textContent).toContain('编辑模型：x');
    expect((editDialog?.querySelector('#model-config-name') as HTMLInputElement).value).toBe('x');
    click(findButton('取消') as HTMLButtonElement);
    await flush();
    await flush();
    expect(document.activeElement).toBe(edit);
  });

  it('取消 / Esc / 关闭按钮关闭后焦点归还「添加模型」触发按钮', async () => {
    const add = await openAddDialog();
    click(findButton('取消') as HTMLButtonElement);
    await flush();
    await flush();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(add);

    click(add);
    await flush();
    keyDown(document.activeElement ?? document.body, 'Escape');
    await flush();
    await flush();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(add);

    click(add);
    await flush();
    const closeBtn = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) => b.textContent?.trim() === '关闭') as HTMLButtonElement | undefined;
    expect(closeBtn).toBeTruthy();
    click(closeBtn as HTMLButtonElement);
    await flush();
    await flush();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(add);
  });

  it('必填项红色星号 + aria-required；校验失败显示 aria-invalid、红色边框与红色错误文案', async () => {
    await openAddDialog();
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    for (const id of ['model-config-name', 'model-config-model', 'model-config-base-url']) {
      expect((dialog.querySelector(`#${id}`) as HTMLInputElement).getAttribute('aria-required'), id).toBe('true');
    }
    const nameLabel = Array.from(dialog.querySelectorAll('label')).find((l) => l.textContent?.includes('名称'));
    const star = nameLabel?.querySelector('span[aria-hidden="true"]');
    expect(star?.textContent).toBe('*');
    expect(star?.className).toContain('text-destructive');

    click(findButton('保存') as HTMLButtonElement);
    await flush();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    for (const [id, message] of [
      ['model-config-name', '名称须为 1–100 个字符'],
      ['model-config-model', '模型标识须为 1–200 个字符'],
      ['model-config-base-url', 'Base URL 须以 http:// 或 https:// 开头且不超过 500 字符'],
    ] as const) {
      const input = dialog.querySelector(`#${id}`) as HTMLInputElement;
      expect(input.getAttribute('aria-invalid'), id).toBe('true');
      expect(input.className, id).toContain('border-destructive');
      const error = dialog.querySelector(`#${id}-error`);
      expect(error?.textContent, id).toContain(message);
      expect(error?.className, id).toContain('text-destructive');
    }
  });

  it('服务端 422 errors[] 映射到对应字段并显示红色错误', async () => {
    await openAddDialog();
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    setInputValue(dialog.querySelector('#model-config-name') as HTMLInputElement, '有效名称');
    setInputValue(dialog.querySelector('#model-config-model') as HTMLInputElement, 'gpt-4');
    setInputValue(dialog.querySelector('#model-config-base-url') as HTMLInputElement, 'https://api.example.com/v1');
    vi.mocked(apiFetch).mockImplementation((async (url: string, init?: RequestInit) => {
      if (url === '/api/v1/admin/model-configs' && init?.method === 'POST') {
        throw new ApiError('validation_failed', 'raw', undefined, [
          { field: 'baseUrl', code: 'format', message: '服务端校验：格式错误' },
        ], 422);
      }
      return { items: [], nextCursor: null };
    }) as unknown as typeof apiFetch);

    click(findButton('保存') as HTMLButtonElement);
    await flush();
    await flush();
    const baseUrlInput = dialog.querySelector('#model-config-base-url') as HTMLInputElement;
    expect(baseUrlInput.getAttribute('aria-invalid')).toBe('true');
    expect(baseUrlInput.className).toContain('border-destructive');
    expect(dialog.querySelector('#model-config-base-url-error')?.textContent).toContain('服务端校验：格式错误');
    expect(dialog.querySelector('#model-config-name')?.getAttribute('aria-invalid')).toBeNull();
  });

  it('保存成功关闭弹窗并刷新列表；提交中禁用防重复', async () => {
    let resolvePost!: () => void;
    const postPromise = new Promise<void>((resolve) => { resolvePost = resolve; });
    let items: ModelConfig[] = [];
    let postCount = 0;
    vi.mocked(apiFetch).mockImplementation((async (url: string, init?: RequestInit) => {
      if (url === '/api/v1/admin/model-configs') {
        if (init?.method === 'POST') {
          postCount += 1;
          await postPromise;
          const body = JSON.parse(String(init.body)) as ModelConfigInput;
          items = [{ ...base, id: 'new', name: body.name, baseUrl: body.baseUrl, model: body.model }, ...items];
          return {};
        }
        return { items, nextCursor: null };
      }
      return {};
    }) as unknown as typeof apiFetch);
    mount(React.createElement(ModelConfigsPage));
    await flush();
    await flush();
    click(findButton('添加模型') as HTMLButtonElement);
    await flush();
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    setInputValue(dialog.querySelector('#model-config-name') as HTMLInputElement, 'DeepSeek');
    setInputValue(dialog.querySelector('#model-config-model') as HTMLInputElement, 'deepseek-chat');
    setInputValue(dialog.querySelector('#model-config-base-url') as HTMLInputElement, 'https://api.deepseek.com/v1/');

    const saveBtn = findButton('保存') as HTMLButtonElement;
    click(saveBtn);
    await flush();
    const savingBtn = findButton('保存中…') as HTMLButtonElement;
    expect(savingBtn?.disabled).toBe(true);
    click(savingBtn);
    await flush();
    expect(postCount).toBe(1);

    resolvePost();
    await flush();
    await flush();
    await flush();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const calls = vi.mocked(apiFetch).mock.calls;
    const postCall = calls.find(([, init]) => init?.method === 'POST');
    const body = JSON.parse(String(postCall?.[1]?.body)) as ModelConfigInput;
    expect(body.name).toBe('DeepSeek');
    expect(body.baseUrl).toBe('https://api.deepseek.com/v1');
    expect(body).not.toHaveProperty('apiKey');
    expect(document.body.textContent).toContain('DeepSeek');
  });
});

function unmountAllForTest(): void {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = '';
}
