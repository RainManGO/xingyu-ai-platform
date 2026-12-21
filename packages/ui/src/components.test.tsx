import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EmptyState, NoAccess, Table } from './components';

const html = (node: ReactElement): string => renderToStaticMarkup(node);

describe('A1 星群线稿（空态 / 无权限）', () => {
  it('EmptyState 首次 48px、筛选无结果 32px，单色 aria-hidden 无动画', () => {
    const first = html(<EmptyState title="还没有会话" description="点新建开始" />);
    const filtered = html(<EmptyState title="没有匹配的记录" description="换个筛选条件试试" compact />);
    expect(first).toContain('width:48px');
    expect(filtered).toContain('width:32px');
    expect(first).toContain('还没有会话');
    expect(filtered).toContain('没有匹配的记录');
    expect(first).toContain('aria-hidden="true"');
    expect(first).toContain('text-muted-foreground');
    expect(first).not.toContain('animate-');
  });

  it('NoAccess 用 64px 星群，保留标题/描述/返回按钮，不 404', () => {
    const out = html(<NoAccess title="无访问权限" backHref="/portal/" backLabel="返回门户" />);
    expect(out).toContain('width:64px');
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('无访问权限');
    expect(out).toContain('返回门户');
    expect(out).not.toContain('404');
  });
});

describe('Table 金额列右对齐', () => {
  it('align=right 作用于表头、骨架行和数据行', () => {
    const out = html(
      <Table
        columns={[
          { key: 'name', header: '事由' },
          { key: 'amount', header: '预计费用', align: 'right' },
        ]}
        rows={[{ name: '北京出差', amount: '1,234.50' }]}
      />,
    );
    const rightCells = out.match(/class="[^"]*text-right[^"]*"/g) ?? [];
    expect(rightCells.length).toBeGreaterThanOrEqual(2); // 表头 + 数据行

    const skeleton = html(
      <Table
        columns={[{ key: 'amount', header: '预计费用', align: 'right' }]}
        rows={[]}
        loading
      />,
    );
    expect(skeleton).toContain('text-right');
  });
});
