'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Table } from '@heroui/react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/ui/lib/cn';

export interface DataTableColumn {
  id: string;
  label: string;
  /** Server-built URL that sorts by this column (toggles direction when it is already active). */
  sortHref: string;
  active: boolean;
  dir: 'asc' | 'desc';
}

export interface DataTableRow {
  id: string;
  /** When set the whole row is a link (React Aria client navigation; ctrl/middle-click open a new tab). */
  href?: string;
  /** Cells already formatted on the server. */
  cells: Record<string, ReactNode>;
}

interface DataTableProps {
  columns: DataTableColumn[];
  rows: DataTableRow[];
  /** Accessible name of the table (the entity label). */
  label: string;
  /** Header name of the trailing chevron column. Shown (sr-only) only when rows are links. */
  openLabel?: string;
}

/** Desktop list table on HeroUI's Table. Sorting is driven by the URL: a header press navigates to the server-built href, rows are never sorted here. */
export function DataTable({ columns, rows, label, openLabel }: DataTableProps) {
  const router = useRouter();
  const active = columns.find((c) => c.active);
  const hasLinks = rows.some((r) => r.href);
  const hrefByColumn = new Map(columns.map((c) => [c.id, c.sortHref]));

  return (
    <Table.Root variant="secondary" className="px-2 pb-2">
      <Table.ScrollContainer>
        <Table.Content
          aria-label={label}
          sortDescriptor={{ column: active?.id ?? '', direction: active?.dir === 'desc' ? 'descending' : 'ascending' }}
          onSortChange={(descriptor) => {
            const href = hrefByColumn.get(String(descriptor.column));
            if (href) router.push(href);
          }}
        >
          {/* Columns carry suppressHydrationWarning: React Aria omits aria-sort on Android clients (it uses aria-describedby there) while the server always renders it. */}
          <Table.Header>
            <Table.Collection items={columns}>
              {(column) => (
                <Table.Column id={column.id} allowsSorting suppressHydrationWarning isRowHeader={column.id === columns[0]?.id} className="whitespace-nowrap">
                  {({ sortDirection }) => <Table.SortableColumnHeader sortDirection={sortDirection}>{column.label}</Table.SortableColumnHeader>}
                </Table.Column>
              )}
            </Table.Collection>
            {hasLinks ? (
              <Table.Column id="__open" className="w-10">
                <span className="sr-only">{openLabel}</span>
              </Table.Column>
            ) : null}
          </Table.Header>
          <Table.Body items={rows}>
            {(row) => (
              <Table.Row id={row.id} href={row.href} className={cn('group', row.href && 'cursor-pointer')}>
                {columns.map((column, i) => (
                  <Table.Cell key={column.id} className={cn('max-w-72 truncate tabular-nums', i === 0 && 'font-medium')}>
                    {row.cells[column.id]}
                  </Table.Cell>
                ))}
                {hasLinks ? (
                  <Table.Cell className="w-10 text-end">
                    {row.href ? (
                      <ChevronRight aria-hidden="true" className="inline size-4 text-muted opacity-0 transition-opacity group-hover:opacity-100 rtl:-scale-x-100" />
                    ) : null}
                  </Table.Cell>
                ) : null}
              </Table.Row>
            )}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table.Root>
  );
}
