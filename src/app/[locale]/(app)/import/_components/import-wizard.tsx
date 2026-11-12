'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  autoMapColumns, decodeText, missingRequired, parseCsv, readXlsxTable, toCsv, xlsxMessageKey,
  type ImportField, type ImportMapping, type IoColumn, type XlsxImportTable,
} from '@/core/io';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';
import { importBatch, importWhole, previewImport, type BatchError, type PreviewRow } from '../_lib/actions';
import { Card } from '@/ui/primitives/card';
import { Field } from '@/ui/primitives/field';
import { Input } from '@/ui/primitives/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

const BATCH_ROWS = 200;
const MAX_ROWS = 10000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_XLSX_MB = 60;
const MAX_XLSX_BYTES = MAX_XLSX_MB * 1024 * 1024;
// Header row plus one overflow row: the reader stops there, and the table check below reports too_many.
const XLSX_READ_ROWS = MAX_ROWS + 2;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function isXlsxFile(file: File): boolean {
  return /\.xlsx$/i.test(file.name) || file.type === XLSX_MIME;
}

type Stage = 'pick' | 'map' | 'preview' | 'running' | 'done';

interface Props {
  entityName: string;
  fields: ImportField[];
  duplicateRule: string;
  backHref: string;
  /** Whole-file targets are written in one request, see importWhole. */
  wholeFile: boolean;
  templateHref: string;
}

interface Totals {
  created: number;
  skipped: number;
  errors: BatchError[];
}

export function ImportWizard({ entityName, fields, duplicateRule, backHref, wholeFile, templateHref }: Props) {
  const t = useTranslations('io.import');
  const locale = useLocale();
  const ioLocale = locale === 'ar' || locale === 'en' ? locale : 'fr';
  const [stage, setStage] = useState<Stage>('pick');
  const [error, setError] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [separator, setSeparator] = useState<string>(',');
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [totals, setTotals] = useState<Totals>({ created: 0, skipped: 0, errors: [] });
  // Excel only: the workbook bytes (kept to re-read another sheet) and the sheet list.
  const xlsxBytes = useRef<Uint8Array | null>(null);
  const [workbook, setWorkbook] = useState<{ sheets: string[]; sheet: string } | null>(null);

  const reset = () => {
    setStage('pick');
    setError(null);
    setHeaders([]);
    setRows([]);
    setMapping({});
    setPreview([]);
    setTotals({ created: 0, skipped: 0, errors: [] });
    xlsxBytes.current = null;
    setWorkbook(null);
  };

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    xlsxBytes.current = null;
    setWorkbook(null);
    if (isXlsxFile(file)) {
      await onXlsx(file);
      return;
    }
    if (/\.xls$/i.test(file.name)) {
      setError(t('xls_unsupported'));
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(t('too_many', { max: MAX_ROWS }));
      return;
    }
    const text = decodeText(new Uint8Array(await file.arrayBuffer()));
    const parsed = parseCsv(text);
    if (parsed.records.length < 2) {
      setError(t('parse_error'));
      return;
    }
    const dataRows = parsed.records.slice(1);
    if (dataRows.length > MAX_ROWS) {
      setError(t('too_many', { max: MAX_ROWS }));
      return;
    }
    const head = parsed.records[0] ?? [];
    setSeparator(parsed.separator);
    setHeaders(head);
    setRows(dataRows);
    setMapping(autoMapColumns(head, fields));
    setStage('map');
  }

  /** Reads one sheet of the workbook. On success the table and mapping are replaced; on failure the message is shown. */
  async function loadXlsx(bytes: Uint8Array, sheet?: string): Promise<void> {
    setError(null);
    let table: XlsxImportTable;
    try {
      table = await readXlsxTable(bytes, { sheet, maxRows: XLSX_READ_ROWS });
    } catch (e) {
      setError(t(xlsxMessageKey(e)));
      return;
    }
    if (table.rows.length > MAX_ROWS) {
      setError(t('too_many', { max: MAX_ROWS }));
      return;
    }
    if (table.rows.length === 0) {
      setError(t('parse_error'));
      return;
    }
    xlsxBytes.current = bytes;
    setWorkbook({ sheets: table.sheets, sheet: table.sheet });
    setSeparator(',');
    setHeaders(table.headers);
    setRows(table.rows);
    setMapping(autoMapColumns(table.headers, fields));
    setStage('map');
  }

  async function onXlsx(file: File) {
    if (file.size > MAX_XLSX_BYTES) {
      setError(t('file_too_large', { max: MAX_XLSX_MB }));
      return;
    }
    await loadXlsx(new Uint8Array(await file.arrayBuffer()));
  }

  async function onSheetChange(name: string) {
    const bytes = xlsxBytes.current;
    if (bytes) await loadXlsx(bytes, name);
  }

  const missing = missingRequired(mapping, fields);

  async function onPreview() {
    setError(null);
    const result = await previewImport({
      entity: entityName,
      mapping,
      rows: rows.slice(0, 20),
      total: rows.length,
      locale: ioLocale,
    });
    if (!result.ok) {
      setError(t(result.messageKey));
      return;
    }
    setPreview(result.value.rows);
    setStage('preview');
  }

  async function onConfirm() {
    setError(null);
    setStage('running');
    const total = rows.length;
    const acc: Totals = { created: 0, skipped: 0, errors: [] };
    setProgress({ done: 0, total });
    if (wholeFile) {
      const result = await importWhole({ entity: entityName, mapping, rows, locale: ioLocale });
      if (!result.ok) {
        setError(t(result.messageKey, result.params ?? {}));
        setTotals(acc);
        setStage('preview');
        return;
      }
      acc.created = result.value.created;
      acc.errors = result.value.errors;
      setProgress({ done: total, total });
      setTotals(acc);
      setStage('done');
      return;
    }
    for (let offset = 0; offset < total; offset += BATCH_ROWS) {
      const batch = rows.slice(offset, offset + BATCH_ROWS);
      const result = await importBatch({ entity: entityName, mapping, rows: batch, offset, locale: ioLocale });
      if (!result.ok) {
        setError(t(result.messageKey, result.params ?? {}));
        setTotals(acc);
        setStage('done');
        return;
      }
      acc.created += result.value.created;
      acc.skipped += result.value.skipped;
      acc.errors.push(...result.value.errors);
      setProgress({ done: Math.min(offset + BATCH_ROWS, total), total });
    }
    setTotals(acc);
    setStage('done');
  }

  function downloadErrors() {
    const columns: IoColumn[] = [
      ...headers.map((h, i) => ({ key: `c${i}`, header: h || `#${i + 1}` })),
      { key: 'error', header: t('error_column') },
    ];
    const data = totals.errors.map((e) => {
      const record = rows[e.index] ?? [];
      const row: Record<string, string> = { error: e.messages.join('; ') };
      headers.forEach((_, i) => {
        row[`c${i}`] = record[i] ?? '';
      });
      return row;
    });
    const bytes = toCsv(data, columns, { separator: separator === ';' ? ';' : ',' });
    const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `import-${entityName}-errors.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const mappedLabel = (key: string) => fields.find((f) => f.key === key)?.label ?? key;

  return (
    <section className="flex flex-col gap-6">
      {error ? (
        <p role="alert" className="rounded-2xl bg-tint-danger p-3 text-sm text-tint-danger-fg">
          {error}
        </p>
      ) : null}

      {stage === 'pick' && (
        <div className="flex flex-col gap-3">
          <Field label={t('pick')}>
            <Input
              type="file"
              accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </Field>
          <a href={templateHref} className={cn(buttonVariants({ variant: 'ghost' }), 'w-fit')} download>
            {t('template')}
          </a>
        </div>
      )}

      {stage === 'map' && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            {t('rows_count', { count: rows.length })}
            {workbook === null ? (
              <> · {t('detected_separator', { sep: separator === '\t' ? 'TAB' : separator })}</>
            ) : null}
          </p>
          {workbook !== null && workbook.sheets.length > 1 ? (
            <Select label={t('sheet')} value={workbook.sheet} onValueChange={onSheetChange}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {workbook.sheets.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <Select
                key={f.key}
                label={
                  <>
                    {f.label}
                    {f.required ? ' *' : ''}
                  </>
                }
                placeholder={t('field_ignore')}
                value={mapping[f.key] === null || mapping[f.key] === undefined ? '' : String(mapping[f.key])}
                onValueChange={(v) => setMapping((m) => ({ ...m, [f.key]: v === '' ? null : Number(v) }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">{t('field_ignore')}</SelectItem>
                  {headers.map((h, i) => (
                    <SelectItem key={i} value={String(i)}>
                      {h || `#${i + 1}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
          </div>
          {missing.length > 0 ? (
            <p className="text-sm text-danger">
              {t('required_missing', { fields: missing.map(mappedLabel).join(', ') })}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={reset}>
              {t('restart')}
            </button>
            <button
              type="button"
              className={buttonVariants()}
              disabled={missing.length > 0}
              onClick={onPreview}
            >
              {t('preview_btn')}
            </button>
          </div>
        </div>
      )}

      {stage === 'preview' && (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium">{t('preview')}</p>
          <p className="text-sm text-muted">{duplicateRule}</p>
          <Card className="gap-4 p-5">
              <div className="overflow-x-auto">
                <Table aria-label={t('preview')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead isRowHeader>{t('line')}</TableHead>
                      <TableHead>{t('status_ok')}</TableHead>
                      <TableHead>{fields[0]?.label ?? ''}</TableHead>
                      <TableHead>{t('errors')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.map((p) => (
                      <TableRow key={p.line}>
                        <TableCell>{p.line}</TableCell>
                        <TableCell className={cn(p.status === 'error' && 'text-danger')}>
                          {p.status === 'ok' ? t('status_ok') : p.status === 'duplicate' ? t('status_duplicate') : t('status_error')}
                        </TableCell>
                        <TableCell>{p.values[0] ?? ''}</TableCell>
                        <TableCell className="text-danger">{p.messages.join(' · ')}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
          </Card>
          <div className="flex gap-2">
            <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={() => setStage('map')}>
              {t('back')}
            </button>
            <button type="button" className={buttonVariants()} onClick={onConfirm}>
              {t('confirm', { count: rows.length })}
            </button>
          </div>
        </div>
      )}

      {stage === 'running' && (
        <p className="text-sm" aria-live="polite">
          {t('running', { done: progress.done, total: progress.total })}
        </p>
      )}

      {stage === 'done' && (
        <div className="flex flex-col gap-4">
          <dl className="grid max-w-md grid-cols-3 gap-3 text-sm">
            <div className="rounded-2xl bg-surface-secondary p-3">
              <dt className="text-muted">{t('created')}</dt>
              <dd className="text-lg font-semibold tabular-nums">{totals.created}</dd>
            </div>
            <div className="rounded-2xl bg-surface-secondary p-3">
              <dt className="text-muted">{t('skipped')}</dt>
              <dd className="text-lg font-semibold tabular-nums">{totals.skipped}</dd>
            </div>
            <div className="rounded-2xl bg-surface-secondary p-3">
              <dt className="text-muted">{t('errors')}</dt>
              <dd className="text-lg font-semibold tabular-nums">{totals.errors.length}</dd>
            </div>
          </dl>
          <p className="text-sm text-muted">{duplicateRule}</p>
          <div className="flex flex-wrap gap-2">
            {totals.errors.length > 0 ? (
              <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={downloadErrors}>
                {t('download_errors')}
              </button>
            ) : null}
            <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={reset}>
              {t('restart')}
            </button>
            <a href={backHref} className={buttonVariants()}>
              {t('back')}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
