import type { ReactNode } from 'react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import type { EntityDef, FieldDef, ListQuery, ListResult, Row } from '@/core/entities/types';
import { toSearchParams } from '@/core/entities/list-query';
import { SearchBar } from './search-bar';
import { Pagination } from './pagination';
import { isStatusField, toneForStatus } from '@/ui/blocks/status';
import { StatusChip, TintIcon } from '@/ui/blocks/tint';
import { Inbox } from 'lucide-react';
import { formatCell } from './format';
import { isExportableEntity } from './io-columns';
import { Card } from '@/ui/primitives/card';
import { DataTable } from './data-table';
import { ExportMenu as ExportMenuClient } from './export-menu';

interface DataListProps {
  entity: EntityDef;
  result: ListResult;
  query: ListQuery;
  basePath: string;
  rowHref?: (r: Row) => string;
  actions?: ReactNode;
  /** Accessible name of the table. Defaults to the record-title field's label. */
  label?: string;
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

export async function DataList({ entity, result, query, basePath, rowHref, actions, label }: DataListProps) {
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
    <Card className="gap-0 py-0">
      {/* Toolbar: search and filter chips, then the page's actions. Its controls are compact on desktop. */}
      <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between md:px-4">
        <SearchBar entity={entity} query={query} />
        {actions || exportable ? (
          <div className="flex flex-wrap items-center gap-2 md:[&_a]:min-h-9 md:[&_button]:min-h-9">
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
          {/* Desktop: HeroUI table, sorted by the URL */}
          <div className="hidden md:block">
            <DataTable
              label={label ?? (labelField ? t(labelField.label) : entity.name)}
              openLabel={rowHref ? t('views.open') : undefined}
              columns={listFields.map((field) => ({
                id: field.name,
                label: t(field.label),
                sortHref: sortHref(basePath, query, field.name),
                active: query.sort === field.name,
                dir: query.dir === 'desc' ? 'desc' : 'asc',
              }))}
              rows={result.rows.map((row) => ({
                id: String(row.id),
                href: rowHref?.(row),
                cells: Object.fromEntries(listFields.map((field) => [field.name, cell(field, row)])),
              }))}
            />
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
    </Card>
  );
}

/** Export dropdown. Plain download links. Keeps the current filters, search and sort. */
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
  return <ExportMenuClient label={t('button')} items={items} />;
}
