import { Children, isValidElement, type ComponentProps, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { Table as HeroTable } from '@heroui/react';
import { cn } from '@/ui/lib/cn';

/**
 * Static data table on HeroUI's Table (same look as the sortable DataTable in `@/ui/views/data-table`).
 * Keeps the old shadcn-style composition (Table > TableHeader > TableRow > TableHead, TableBody > TableRow > TableCell)
 * so call sites stay simple. Every table needs an `aria-label`.
 * Tables that need merged cells (colSpan/rowSpan) use the plain `<table>` primitives in `plain-table.tsx` instead.
 */
function Table({ 'aria-label': ariaLabel, className, children }: { 'aria-label': string; className?: string; children: ReactNode }) {
  return (
    <HeroTable variant="secondary" className={cn('px-2 pb-2', className)}>
      <HeroTable.ScrollContainer>
        <HeroTable.Content aria-label={ariaLabel}>{children}</HeroTable.Content>
      </HeroTable.ScrollContainer>
    </HeroTable>
  );
}

/** React Aria headers hold columns directly (no row), so the `<TableRow>` wrapper used at call sites is unwrapped here. */
function TableHeader({ children }: { children: ReactNode }) {
  const columns = Children.toArray(children).flatMap((child) =>
    isValidElement(child) && child.type === TableRow ? Children.toArray((child as ReactElement<{ children?: ReactNode }>).props.children) : [child],
  );
  return <HeroTable.Header>{columns}</HeroTable.Header>;
}

function TableBody({ renderEmptyState, children }: { renderEmptyState?: () => ReactNode; children?: ReactNode }) {
  return <HeroTable.Body renderEmptyState={renderEmptyState}>{children}</HeroTable.Body>;
}

function TableRow({ className, children }: { className?: string; children: ReactNode }) {
  return <HeroTable.Row className={className}>{children}</HeroTable.Row>;
}

function TableHead({ className, isRowHeader, children }: { className?: string; isRowHeader?: boolean; children?: ReactNode }) {
  return (
    <HeroTable.Column isRowHeader={isRowHeader} className={cn('whitespace-nowrap', className)}>
      {children}
    </HeroTable.Column>
  );
}

/** `dir` is applied as CSS direction because React Aria cells do not forward arbitrary DOM attributes. */
function TableCell({ className, dir, children }: { className?: string; dir?: ComponentProps<'td'>['dir']; children?: ReactNode }) {
  const style: CSSProperties | undefined = dir === 'ltr' || dir === 'rtl' ? { direction: dir } : undefined;
  return (
    <HeroTable.Cell className={cn('tabular-nums', className)} style={style}>
      {children}
    </HeroTable.Cell>
  );
}

export { Table, TableHeader, TableBody, TableHead, TableRow, TableCell };
