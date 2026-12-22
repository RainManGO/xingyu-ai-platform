// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Badge } from './badge';
import { Button, buttonVariants } from './button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './alert-dialog';
import { Switch } from './switch';
import { Checkbox } from './checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Table as UiTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';
import { Alert as UiAlert } from './alert';
import { Alert, Badge as CompatBadge, Table as CompatTable } from '../../components';
import { render as renderWireframe, type WireframePage } from '../../PageRenderer';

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

function buttonByText(text: string): HTMLButtonElement {
  const el = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(text));
  if (!el) throw new Error(`button not found: ${text}`);
  return el;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('Button', () => {
  it('默认渲染为 button type=button，variants 映射到 shadcn token', () => {
    const out = html(<Button>保存</Button>);
    expect(out).toContain('<button');
    expect(out).toContain('type="button"');
    expect(out).toContain('bg-primary text-primary-foreground');
    expect(out).toContain('h-9 px-4 py-2');

    const cases: Array<[Parameters<typeof buttonVariants>[0], string]> = [
      [{ variant: 'primary' }, 'bg-primary text-primary-foreground'],
      [{ variant: 'secondary' }, 'bg-secondary text-secondary-foreground'],
      [{ variant: 'destructive' }, 'bg-destructive text-destructive-foreground'],
      [{ variant: 'danger' }, 'bg-destructive text-destructive-foreground'],
      [{ variant: 'outline' }, 'border border-input bg-background'],
      [{ variant: 'ghost' }, 'hover:bg-accent hover:text-accent-foreground'],
      [{ variant: 'link' }, 'underline-offset-4 hover:underline'],
      [{ size: 'sm' }, 'h-8'],
      [{ size: 'lg' }, 'h-10'],
      [{ size: 'icon' }, 'w-9'],
    ];
    for (const [props, expected] of cases) {
      expect(buttonVariants(props)).toContain(expected);
    }
  });

  it('disabled 透传', () => {
    const { container } = mount(<Button disabled>禁用</Button>);
    expect((container.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('asChild 用 Slot 渲染子元素', () => {
    const { container } = mount(
      <Button asChild variant="outline">
        <a href="/next">下一步</a>
      </Button>,
    );
    expect(container.querySelector('button')).toBeNull();
    const a = container.querySelector('a');
    expect(a?.getAttribute('href')).toBe('/next');
    expect(a?.textContent).toBe('下一步');
    expect(a?.className).toContain('border');
  });
});

describe('Dialog', () => {
  it('受控 open 渲染内容，标题/描述可访问，关闭按钮触发 onOpenChange(false)', () => {
    const onOpenChange = vi.fn();
    mount(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>编辑会话</DialogTitle>
            <DialogDescription>修改后立即保存</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('编辑会话');
    const labelledBy = dialog?.getAttribute('aria-labelledby');
    expect(labelledBy && document.getElementById(labelledBy)?.textContent).toBe('编辑会话');
    const describedBy = dialog?.getAttribute('aria-describedby');
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe('修改后立即保存');

    click(buttonByText('关闭'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('Esc 触发 onOpenChange(false)', () => {
    const onOpenChange = vi.fn();
    mount(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>提示</DialogTitle>
            <DialogDescription>按 Esc 关闭</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    keyDown(document, 'Escape');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('非受控：defaultOpen 渲染，DialogTrigger 点击打开', () => {
    mount(
      <Dialog>
        <DialogTrigger>打开弹窗</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>非受控标题</DialogTitle>
            <DialogDescription>非受控描述</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    click(buttonByText('打开弹窗'));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('非受控标题');
  });
});

describe('AlertDialog', () => {
  it('open 时 role=alertdialog，Cancel/Action 回调正确', () => {
    const onOpenChange = vi.fn();
    const onCancel = vi.fn();
    const onAction = vi.fn();
    mount(
      <AlertDialog open onOpenChange={onOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除模型配置</AlertDialogTitle>
            <AlertDialogDescription>删除后不可恢复</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={onCancel}>取消</AlertDialogCancel>
            <AlertDialogAction onClick={onAction}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    click(buttonByText('取消'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    click(buttonByText('确认删除'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

describe('Switch / Checkbox', () => {
  it('Switch 点击切换 aria-checked 并回调 onCheckedChange', () => {
    const onCheckedChange = vi.fn();
    mount(<Switch aria-label="启用" onCheckedChange={onCheckedChange} />);
    const sw = document.querySelector('[role="switch"]');
    expect(sw?.getAttribute('aria-checked')).toBe('false');
    if (sw) click(sw);
    expect(sw?.getAttribute('aria-checked')).toBe('true');
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('Checkbox 点击切换 aria-checked 并回调 onCheckedChange', () => {
    const onCheckedChange = vi.fn();
    mount(<Checkbox aria-label="同意" onCheckedChange={onCheckedChange} />);
    const cb = document.querySelector('[role="checkbox"]');
    expect(cb?.getAttribute('aria-checked')).toBe('false');
    if (cb) click(cb);
    expect(cb?.getAttribute('aria-checked')).toBe('true');
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
});

describe('Select', () => {
  it('Trigger 可访问并展示当前值，打开后可列出并选择选项', () => {
    const onValueChange = vi.fn();
    mount(
      <Select defaultValue="a" onValueChange={onValueChange}>
        <SelectTrigger aria-label="选择模型">
          <SelectValue placeholder="请选择" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">选项A</SelectItem>
          <SelectItem value="b">选项B</SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = document.querySelector('[role="combobox"]') as HTMLElement | null;
    expect(trigger).not.toBeNull();
    expect(trigger?.getAttribute('aria-label')).toBe('选择模型');
    expect(trigger?.textContent).toContain('选项A');

    if (trigger) keyDown(trigger, 'Enter');
    const options = Array.from(document.querySelectorAll('[role="option"]'));
    expect(options.map((o) => o.textContent)).toEqual(['选项A', '选项B']);

    const optionB = options.find((o) => (o.textContent ?? '').includes('选项B'));
    expect(optionB).toBeTruthy();
    if (optionB) click(optionB);
    expect(onValueChange).toHaveBeenCalledWith('b');
  });
});

describe('Table 原语与兼容数据表', () => {
  it('Table 原语渲染 table/thead/tbody/tr/th/td 语义', () => {
    const out = html(
      <UiTable>
        <TableHeader>
          <TableRow>
            <TableHead>名称</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>值</TableCell>
          </TableRow>
        </TableBody>
      </UiTable>,
    );
    expect(out).toContain('<table');
    expect(out).toContain('<thead');
    expect(out).toContain('<tbody');
    expect(out).toContain('<tr');
    expect(out).toContain('<th');
    expect(out).toContain('<td');
    expect(out).toContain('名称');
    expect(out).toContain('值');
  });

  it('兼容 Table<T> 渲染列、render 回调、fallback 与空态', () => {
    const out = html(
      <CompatTable
        columns={[
          { key: 'name', header: '事由' },
          { key: 'amount', header: '预计费用', align: 'right', render: (row: { amount?: string }) => `¥${row.amount ?? 0}` },
        ]}
        rows={[{ name: '北京出差' }]}
      />,
    );
    expect(out).toContain('事由');
    expect(out).toContain('北京出差');
    expect(out).toContain('¥0');
    expect(out).toContain('text-right');

    const empty = html(<CompatTable columns={[{ key: 'name', header: '事由' }]} rows={[]} />);
    expect(empty).toContain('暂无数据');

    const loading = html(<CompatTable columns={[{ key: 'name', header: '事由' }]} rows={[]} loading />);
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain('animate-pulse');
  });
});

describe('Badge / Alert 兼容映射', () => {
  it('Badge tone 映射到 shadcn tone variant，variant 映射到标准 variant', () => {
    expect(html(<CompatBadge tone="neutral">中性</CompatBadge>)).toContain('bg-secondary text-secondary-foreground');
    expect(html(<CompatBadge tone="info">信息</CompatBadge>)).toContain('bg-sky-100');
    expect(html(<CompatBadge tone="warning">警告</CompatBadge>)).toContain('bg-amber-100');
    expect(html(<CompatBadge tone="success">成功</CompatBadge>)).toContain('bg-emerald-100');
    expect(html(<CompatBadge tone="danger">危险</CompatBadge>)).toContain('bg-destructive/15');
    expect(html(<Badge variant="outline">描边</Badge>)).toContain('text-foreground');
    expect(html(<Badge variant="destructive">删除</Badge>)).toContain('bg-destructive text-destructive-foreground');
  });

  it('Alert tone/title/children 映射并保留 role 语义', () => {
    const danger = html(
      <Alert tone="danger" title="加载失败">
        请稍后重试
      </Alert>,
    );
    expect(danger).toContain('role="status"');
    expect(danger).toContain('bg-destructive/10');
    expect(danger).toContain('加载失败');
    expect(danger).toContain('请稍后重试');
    expect(danger).toContain('<h5');

    const info = html(<Alert tone="info">提示</Alert>);
    expect(info).toContain('bg-sky-50');
    expect(info).toContain('role="status"');

    const primitive = html(<UiAlert>默认</UiAlert>);
    expect(primitive).toContain('role="alert"');
  });
});

describe('PageRenderer action-dialog 使用 Dialog', () => {
  it('openDialog 渲染 Dialog，关闭按钮触发 onCloseDialog', () => {
    const onCloseDialog = vi.fn();
    const dialogPage: WireframePage = {
      key: 'confirm-dialog',
      type: 'action-dialog',
      title: '确认操作',
      blocks: [
        { type: 'fields', fields: [{ field: 'note', label: '说明' }] },
        { type: 'action-bar', actions: [{ action: 'confirm', label: '确认' }] },
      ],
    };
    const page: WireframePage = {
      key: 'detail',
      type: 'detail',
      title: '详情',
      blocks: [],
    };
    mount(
      <>
        {renderWireframe(page, {
          permissions: [],
          actions: {},
          dialogs: [dialogPage],
          openDialog: 'confirm',
          onCloseDialog,
        })}
      </>,
    );
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('确认操作');
    const labelledBy = dialog?.getAttribute('aria-labelledby');
    expect(labelledBy && document.getElementById(labelledBy)?.textContent).toBe('确认操作');

    click(buttonByText('关闭'));
    expect(onCloseDialog).toHaveBeenCalledTimes(1);
  });
});
