import type { ReactNode } from 'react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import type { EntityDef, FieldDef, ListQuery, ListResult, Row } from '@/core/entities/types';
import { toSearchParams } from '@/core/entities/list-query';
import { cn } from '@/ui/lib/cn';
import { SearchBar } from './search-bar';
import { Pagination } from './pagination';
import { isStatusField, toneForStatus } from '@/ui/blocks/status';
import { StatusChip, TintIcon } from '@/ui/blocks/tint';
import { ArrowDown, ArrowUp, ChevronRight, ChevronsUpDown, Inbox } from 'lucide-react';
import { formatCell } from './format';
import { isExportableEntity } from './io-columns';
import { buttonVariants } from '@/ui/primitives/button';

interface DataListProps {
  entity: EntityDef;
  result: ListResult;
  query: ListQuery;
  basePath: string;
  rowHref?: (r: Row) => string;
  actions?: ReactNode;
}

type Locale = 'fr' | 'ar' | 'en';

function cellValue(field: FieldDef, row: Row): unknown {
  return field.type === 'relation' ? row[`${field.name}Label`] : row[field.name];
}

function sortHref(basePath: string, query: ListQuery, field: string): string {
  const nextDir = query.sort === field && query.dir === 'asc' ? 'desc' : 'asc';
  const qs = toSearchParams({ ...query, page: 1, sort: field, dir: nextDir }).toString();
  return `${basePath}?${qs}`;
}

export async function DataList({ entity, result, query, basePath, rowHref, actions }: DataListProps) {
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;

  const listFields = entity.fields.filter((f) => f.list);
  const labelField = entity.fields.find((f) => f.name === entity.labelField);
  const secondary = listFields.filter((f) => f.name !== entity.labelField).slice(0, 2);
  const isEmpty = result.rows.length === 0;
  const exportable = isExportableEntity(entity.name);

  // Status-like select fields render as a pastel chip; everything else stays plain text.
  const cell = (field: FieldDef, row: Row): ReactNode => {
    const raw = cellValue(field, row);
    const text = formatCell(field, raw, locale);
    if (field.type === 'select' && isStatusField(field.name) && raw) {
      return <StatusChip tint={toneForStatus(String(raw))}>{text}</StatusChip>;
    }
    return text;
  };

  const titleFor = (row: Row) => {
    const value = labelField ? formatCell(labelField, cellValue(labelField, row), locale) : String(row.id);
    return rowHref ? (
      <Link href={rowHref(row)} className="font-medium text-foreground hover:underline">
        {value}
      </Link>
    ) : (
      <span className="font-medium">{value}</span>
    );
  };

  return (
    <section className="app-panel flex flex-col">
      {/* Toolbar: search and filter chips, then the page's actions. Its controls are compact on desktop. */}
      <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between md:px-4">
        <SearchBar entity={entity} query={query} />
        {actions || exportable ? (
          <div className="flex flex-wrap items-center gap-2 md:[&_a]:min-h-9 md:[&_summary]:min-h-9">
            {actions}
            {exportable ? <ExportMenu entityName={entity.name} query={query} locale={locale} /> : null}
          </div>
        ) : null}
      </div>

      {isEmpty ? (
        <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
          <TintIcon icon={Inbox} tint="neutral" className="size-12" />
          <p className="text-sm text-muted">{t('views.empty')}</p>
        </div>
      ) : (
        <>
          {/* Desktop: table with sortable headers */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b">
                  {listFields.map((field) => {
                    const active = query.sort === field.name;
                    const SortIcon = active ? (query.dir === 'desc' ? ArrowDown : ArrowUp) : ChevronsUpDown;
                    return (
                      <th key={field.name} scope="col" className="h-10 px-4 text-start font-medium whitespace-nowrap">
                        <Link
                          href={sortHref(basePath, query, field.name)}
                          aria-sort={active ? (query.dir === 'desc' ? 'descending' : 'ascending') : undefined}
                          className={cn('group inline-flex items-center gap-1 hover:text-foreground', active && 'text-foreground')}
                        >
                          {t(field.label)}
                          <SortIcon aria-hidden="true" className={cn('size-3', !active && 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60')} />
                        </Link>
                      </th>
                    );
                  })}
                  {rowHref ? <th scope="col" className="w-10" /> : null}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.id} className="group border-b last:border-b-0 hover:bg-surface-secondary">
                    {listFields.map((field, i) => (
                      <td key={field.name} className={cn('h-12 max-w-72 truncate px-4 text-start tabular-nums', i === 0 && 'font-medium')}>
                        {i === 0 && rowHref ? (
                          <Link href={rowHref(row)} className="hover:underline">
                            {cell(field, row)}
                          </Link>
                        ) : (
                          cell(field, row)
                        )}
                      </td>
                    ))}
                    {rowHref ? (
                      <td className="w-10 pe-2 text-end">
                        <Link
                          href={rowHref(row)}
                          aria-label={t('views.open')}
                          title={t('views.open')}
                          className="inline-flex size-8 items-center justify-center rounded-lg text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:bg-default hover:text-foreground focus-visible:opacity-100"
                        >
                          <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
                        </Link>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: one stacked row per record */}
          <ul className="flex flex-col divide-y md:hidden">
            {result.rows.map((row) => (
              <li key={row.id} className="px-4 py-3">
                <div className="text-base">{titleFor(row)}</div>
                {secondary.length > 0 && (
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                    {secondary.map((field) => (
                      <div key={field.name} className="contents">
                        <dt className="text-muted">{t(field.label)}</dt>
                        <dd className="text-end tabular-nums">
                          {cell(field, row)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="border-t px-4 py-2.5">
        <Pagination basePath={basePath} query={query} total={result.total} />
      </div>
    </section>
  );
}

/** Export dropdown. Plain links, so it works without client JS. Keeps the current filters, search and sort. */
async function ExportMenu({ entityName, query, locale }: { entityName: string; query: ListQuery; locale: Locale }) {
  const t = await getTranslations('io.export');
  const base = `/${locale}/export/${entityName}`;
  const qs = toSearchParams(query).toString();
  const href = (extra: string) => `${base}?${qs ? `${qs}&` : ''}${extra}`;
  const items = [
    { href: href('format=csv&sep=,'), label: t('csv') },
    { href: href('format=csv&sep=;'), label: t('csv_semicolon') },
    { href: href('format=xlsx'), label: t('xlsx') },
  ];
  return (
    <details className="relative">
      <summary className={cn(buttonVariants({ variant: 'outline' }), 'cursor-pointer list-none')}>{t('button')}</summary>
      <ul className="absolute end-0 z-10 mt-1 min-w-56 rounded-2xl bg-surface p-1.5 shadow-lg">
        {items.map((item) => (
          <li key={item.label}>
            <a href={item.href} className="block rounded-xl px-3 py-2 text-sm hover:bg-default/40">
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
