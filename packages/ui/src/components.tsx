import * as React from 'react';
import { cn } from './cn';
import { Button as UiButton, buttonVariants } from './components/ui/button';
import type { ButtonProps } from './components/ui/button';
import { Card as UiCard, CardHeader as UiCardHeader, CardTitle as UiCardTitle, CardContent as UiCardContent } from './components/ui/card';
import { Badge as UiBadge } from './components/ui/badge';
import { Alert as UiAlert, AlertTitle as UiAlertTitle, AlertDescription as UiAlertDescription } from './components/ui/alert';
import { Skeleton as UiSkeleton } from './components/ui/skeleton';
import { Table as UiTable, TableHeader as UiTableHeader, TableBody as UiTableBody, TableRow as UiTableRow, TableHead as UiTableHead, TableCell as UiTableCell } from './components/ui/table';

/** 兼容层：所有原子组件均来自 shadcn/ui 原语，本文件不含原生表单控件。 */
export { buttonVariants };
export type { ButtonProps };
export const Button = UiButton;
export { UiCard as Card, UiCardHeader as CardHeader, UiCardTitle as CardTitle, UiCardContent as CardContent };

/** 兼容 BadgeProps：tone 语义映射到 shadcn Badge 的 tone 变体；variant 映射到 shadcn 标准变体。 */
export type BadgeTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  variant?: 'default' | 'secondary' | 'destructive' | 'outline';
}
export function Badge({ tone, variant, className, ...props }: BadgeProps) {
  // tone 存在时走 tone 变体；否则走 shadcn 标准 variant。
  return <UiBadge tone={tone} variant={tone ? undefined : variant} className={className} {...props} />;
}

/** 兼容 Alert：tone/title/children → shadcn Alert + AlertTitle + AlertDescription。 */
export type AlertTone = 'info' | 'warning' | 'danger' | 'success';
export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const toneClass: Record<AlertTone, string> = {
    info: 'border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-100',
    warning: 'border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
    danger: '',
    success: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100',
  };
  return (
    <UiAlert
      role="status"
      variant={tone === 'danger' ? 'destructive' : 'default'}
      className={cn(toneClass[tone], className)}
    >
      {title && <UiAlertTitle>{title}</UiAlertTitle>}
      {children && <UiAlertDescription className={title ? 'mt-1' : undefined}>{children}</UiAlertDescription>}
    </UiAlert>
  );
}
export { UiAlertTitle as AlertTitle, UiAlertDescription as AlertDescription };

export const Skeleton = UiSkeleton;

/** A1 星群线稿：单色 currentColor、无动画、纯装饰（状态含义由文本承担）。 */
function A1Star({ size, className }: { size: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" style={{ width: size, height: size }} className={cn('shrink-0', className)} aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <ellipse cx="32" cy="32" rx="24" ry="9" transform="rotate(-24 32 32)" opacity=".5" />
        <path d="M24 23 L27 32 L36 36 L27 40 L24 49 L21 40 L12 36 L21 32 Z" fill="currentColor" stroke="none" />
        <circle cx="49" cy="18" r="2" fill="currentColor" stroke="none" />
        <circle cx="52" cy="43" r="1.5" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render?: (row: T) => React.ReactNode;
}

/** 泛型数据表：底层用 shadcn Table 原语重写，保留 columns/rows/emptyText 等 props。 */
export function Table<T>({
  columns,
  rows,
  emptyText = '暂无数据',
  loading = false,
  loadingRows = 3,
  className,
}: {
  columns: Array<TableColumn<T>>;
  rows: readonly T[];
  emptyText?: string;
  loading?: boolean;
  loadingRows?: number;
  className?: string;
}) {
  return (
    <div className={cn('w-full rounded-md border', className)} aria-busy={loading || undefined}>
      <UiTable className="w-full text-left">
        <UiTableHeader className="bg-muted/50">
          <UiTableRow>
            {columns.map((col) => (
              <UiTableHead key={col.key} scope="col" className={cn('px-3 py-2', col.align === 'right' && 'text-right')}>
                {col.header}
              </UiTableHead>
            ))}
          </UiTableRow>
        </UiTableHeader>
        <UiTableBody>
          {loading ? (
            Array.from({ length: loadingRows }, (_, i) => (
              <UiTableRow key={`skeleton-${i}`}>
                {columns.map((col) => (
                  <UiTableCell key={col.key} className={cn('px-3 py-2', col.align === 'right' && 'text-right')}>
                    <UiSkeleton className="h-4 w-3/4" />
                  </UiTableCell>
                ))}
              </UiTableRow>
            ))
          ) : rows.length === 0 ? (
            <UiTableRow>
              <UiTableCell colSpan={columns.length || 1} className="px-3 py-6 text-center text-muted-foreground">
                {emptyText}
              </UiTableCell>
            </UiTableRow>
          ) : (
            rows.map((row, i) => (
              <UiTableRow key={i}>
                {columns.map((col) => (
                  <UiTableCell key={col.key} className={cn('px-3 py-2', col.align === 'right' && 'text-right')}>
                    {col.render ? col.render(row) : String((row as Record<string, unknown>)[col.key] ?? '—')}
                  </UiTableCell>
                ))}
              </UiTableRow>
            ))
          )}
        </UiTableBody>
      </UiTable>
    </div>
  );
}

/** 首次空态 48px 星群；筛选无结果传 compact 用 32px。 */
export function EmptyState({ title, description, compact = false }: { title: string; description?: string; compact?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-12 text-center">
      <A1Star size={compact ? 32 : 48} className="text-muted-foreground" />
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

export function NoAccess({
  title = '无访问权限',
  description = '当前账号没有访问此页面的权限。',
  backHref,
  backLabel = '返回可用端',
  children,
}: {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <div className="flex flex-col items-center gap-2">
        <A1Star size={64} className="text-muted-foreground" />
        <div>
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      {backHref && (
        <Button variant="outline" onClick={() => location.assign(backHref)}>
          {backLabel}
        </Button>
      )}
      {children}
    </div>
  );
}
