'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Check, Download, FileSpreadsheet } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  autoMapColumns, decodeText, missingRequired, parseCsv, readXlsxTable, toCsv, xlsxMessageKey,
  type ImportField, type ImportMapping, type IoColumn, type XlsxImportTable,
} from '@/core/io';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';
import { importBatch, importWhole, previewImport, type BatchError, type PreviewRow } from '../_lib/actions';

// Small batches: each request stays short, and the progress counter moves instead of sitting at 0 for a minute.
const BATCH_ROWS = 25;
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

  const [dragging, setDragging] = useState(false);
  const [checking, setChecking] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  // Preview identifies each row by its first required field (the title or name), not the first field in the list.
  const idField = Math.max(0, fields.findIndex((f) => f.required));
  // A new step starts at the top, not at the scroll position of the step before it.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [stage]);
  const stepIndex = stage === 'pick' ? 0 : stage === 'map' ? 1 : stage === 'preview' ? 2 : 3;
  const steps = (['step_file', 'step_map', 'step_preview', 'step_done'] as const).map((k) => t(k).replace(/^\d+\.\s*/, ''));

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    void onFile(e.dataTransfer.files?.[0]);
  }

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
    setChecking(true);
    try {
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
    } catch {
      setError(t('failed'));
    } finally {
      setChecking(false);
    }
  }

  async function onConfirm() {
    setError(null);
    setStage('running');
    const total = rows.length;
    const acc: Totals = { created: 0, skipped: 0, errors: [] };
    setProgress({ done: 0, total });
    try {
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
    } catch {
      // A dropped connection or a server error must not leave the wizard on "Importing…" forever.
      // Rows from the batches that already finished are saved, so show what was done.
      setError(t('interrupted', { created: acc.created }));
      setTotals(acc);
      setStage('done');
    }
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

      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm" aria-label="steps">
        {steps.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                'flex size-7 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                i < stepIndex && 'bg-accent text-accent-foreground',
                i === stepIndex && 'bg-accent text-accent-foreground ring-4 ring-accent/20',
                i > stepIndex && 'bg-default text-muted',
              )}
              aria-current={i === stepIndex ? 'step' : undefined}
            >
              {i < stepIndex ? <Check aria-hidden="true" className="size-4" /> : i + 1}
            </span>
            <span className={cn(i === stepIndex ? 'font-medium' : 'text-muted')}>{label}</span>
            {i < steps.length - 1 ? <span aria-hidden="true" className="mx-1 hidden h-px w-6 bg-separator sm:block" /> : null}
          </li>
        ))}
      </ol>

      {stage === 'pick' && (
        <div className="flex flex-col gap-5">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed p-8 text-center transition-colors sm:p-12',
              dragging ? 'border-accent bg-accent/5' : 'border-separator bg-surface hover:border-accent/60',
            )}
          >
            <span className="flex size-14 items-center justify-center rounded-2xl bg-default text-accent">
              <FileSpreadsheet aria-hidden="true" className="size-7" />
            </span>
            <span className="text-lg font-semibold">{dragging ? t('dragging') : t('drop_title')}</span>
            <span className="text-sm text-muted">{t('drop_or')}</span>
            <span className={cn(buttonVariants(), 'min-h-11')}>{t('choose')}</span>
            <span className="text-xs text-muted">{t('drop_hint', { max: MAX_ROWS.toLocaleString(locale) })}</span>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => onFile(e.target.files?.[0])}
              className="sr-only"
              aria-label={t('pick')}
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-secondary p-4">
            <p className="text-sm text-muted">{t('template_hint')}</p>
            <a href={templateHref} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'min-h-11 gap-2')} download>
              <Download aria-hidden="true" className="size-4" />
              {t('template')}
            </a>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t('expected')}</p>
            <ul className="flex flex-wrap gap-2">
              {fields.map((f) => (
                <li
                  key={f.key}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs',
                    f.required ? 'bg-accent/10 font-medium text-accent' : 'bg-default text-muted',
                  )}
                >
                  {f.label}
                  {f.required ? ` · ${t('required_tag')}` : ''}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {stage === 'map' && (
        <div className="flex flex-col gap-4 rounded-3xl border border-separator bg-surface p-5">
          <p className="text-sm text-muted">
            {t('rows_count', { count: rows.length })}
            {workbook === null ? (
              <> · {t('detected_separator', { sep: separator === '\t' ? 'TAB' : separator })}</>
            ) : null}
          </p>
          {workbook !== null && workbook.sheets.length > 1 ? (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t('sheet')}</span>
              <select value={workbook.sheet} onChange={(e) => onSheetChange(e.target.value)}>
                {workbook.sheets.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className="flex flex-col gap-1 text-sm">
                <span className="font-medium">
                  {f.label}
                  {f.required ? ' *' : ''}
                </span>
                <select
                  value={mapping[f.key] ?? ''}
                  onChange={(e) =>
                    setMapping((m) => ({ ...m, [f.key]: e.target.value === '' ? null : Number(e.target.value) }))
                  }
                >
                  <option value="">{t('field_ignore')}</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h || `#${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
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
              disabled={missing.length > 0 || checking}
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
          <section className="app-panel flex flex-col gap-4 p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-default/50">
                    <tr>
                      <th className="px-3 py-2 text-start font-medium">{t('line')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('status')}</th>
                      <th className="px-3 py-2 text-start font-medium">{fields[idField]?.label ?? ''}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('errors')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((p) => (
                      <tr key={p.line} className="border-t">
                        <td className="px-3 py-2 tabular-nums">{p.line}</td>
                        <td className="px-3 py-2">
                          <span
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-xs font-medium',
                              p.status === 'ok' && 'bg-tint-success text-tint-success-fg',
                              p.status === 'duplicate' && 'bg-tint-warning text-tint-warning-fg',
                              p.status === 'error' && 'bg-tint-danger text-tint-danger-fg',
                            )}
                          >
                            {p.status === 'ok' ? t('status_ok') : p.status === 'duplicate' ? t('status_duplicate') : t('status_error')}
                          </span>
                        </td>
                        <td className="px-3 py-2">{p.values[idField] ?? ''}</td>
                        <td className="px-3 py-2 text-danger">{p.messages.join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
          </section>
          <div className="flex gap-2">
            <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={() => setStage('map')}>
              {t('previous')}
            </button>
            <button type="button" className={buttonVariants()} onClick={onConfirm}>
              {t('confirm', { count: rows.length })}
            </button>
          </div>
        </div>
      )}

      {stage === 'running' && (
        <div className="flex flex-col gap-3 rounded-3xl border border-separator bg-surface p-6" aria-live="polite">
          <p className="text-sm font-medium">{t('running', { done: progress.done, total: progress.total })}</p>
          <div className="h-2 overflow-hidden rounded-full bg-default" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
          <p className="text-xs text-muted">{t('keep_open')}</p>
        </div>
      )}

      {stage === 'done' && (
        <div className="flex flex-col gap-4">
          <dl className="grid max-w-md grid-cols-3 gap-3 text-sm">
            <div className="rounded-2xl bg-tint-success p-3 text-tint-success-fg">
              <dt>{t('created')}</dt>
              <dd className="text-lg font-semibold tabular-nums">{totals.created}</dd>
            </div>
            <div className="rounded-2xl bg-surface-secondary p-3">
              <dt className="text-muted">{t('skipped')}</dt>
              <dd className="text-lg font-semibold tabular-nums">{totals.skipped}</dd>
            </div>
            <div className={cn('rounded-2xl p-3', totals.errors.length > 0 ? 'bg-tint-danger text-tint-danger-fg' : 'bg-surface-secondary')}>
              <dt className={totals.errors.length > 0 ? '' : 'text-muted'}>{t('errors')}</dt>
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
