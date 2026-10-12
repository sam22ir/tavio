import Link from 'next/link';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { canEncodeCode128B, code128Svg } from '@/core/barcode/code128';
import { routing } from '@/i18n/routing';
import { labelRows } from '@/modules/products/service/labels';
import { productOptions } from '@/modules/products/service/products';
import { PrintButton } from './print-button';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LABELS_PER_SHEET = 24; // A4, 3 columns by 8 rows

export default async function ProductLabelsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('products');
  const currentLocale = (await getLocale()) as 'fr' | 'ar' | 'en';
  const raw = (await searchParams).ids;
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const ids = values.flatMap((v) => v.split(',')).filter((v) => UUID_RE.test(v));

  const data = await withPageCtx(async (ctx) => {
    if (ids.length > 0) {
      const rows = await labelRows(ctx, ids, currentLocale);
      return { rows: rows.ok ? rows.value : [], options: [] as { value: string; label: string }[] };
    }
    const opts = await productOptions(ctx);
    return { rows: [], options: opts.ok ? opts.value : [] };
  });

  if (ids.length === 0) {
    return (
      <main className="flex flex-col gap-4 p-4 md:p-6">
        <h1 className="text-xl font-semibold">{t('labels.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('labels.pick')}</p>
        {data.options.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('labels.none')}</p>
        ) : (
          <form method="get" className="flex flex-col gap-3">
            <ul className="flex flex-col gap-2">
              {data.options.map((o) => (
                <li key={o.value}>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" name="ids" value={o.value} className="size-4" />
                    {o.label}
                  </label>
                </li>
              ))}
            </ul>
            <button type="submit" className="min-h-11 self-start rounded-md border px-4 text-sm font-medium hover:bg-muted">
              {t('labels.generate')}
            </button>
          </form>
        )}
      </main>
    );
  }

  const sheets: (typeof data.rows)[] = [];
  for (let i = 0; i < data.rows.length; i += LABELS_PER_SHEET) sheets.push(data.rows.slice(i, i + LABELS_PER_SHEET));

  return (
    <main className="flex flex-col gap-4 p-4 md:p-6">
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          body * { visibility: hidden; }
          #label-sheets, #label-sheets * { visibility: visible; }
          #label-sheets { position: absolute; inset: 0; }
          .label-sheet { break-after: page; }
        }
      `}</style>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/${locale}/products`} className="text-sm text-muted-foreground hover:underline">
          {t('labels.back')}
        </Link>
        <PrintButton />
      </div>
      <div id="label-sheets" className="flex flex-col items-center gap-6">
        {sheets.map((sheet, si) => (
          <div
            key={si}
            className="label-sheet grid w-[210mm] max-w-full grid-cols-3 bg-white text-black"
            style={{ gridAutoRows: '37mm', padding: '0 0' }}
          >
            {sheet.map((row) => {
              const hasCode = row.codeValue !== null && canEncodeCode128B(row.codeValue);
              return (
                <div key={row.id} className="flex flex-col items-center justify-between overflow-hidden p-[3mm] text-center">
                  <p className="line-clamp-2 break-words text-[10pt] font-semibold leading-tight">{row.name}</p>
                  {hasCode ? (
                    <div className="h-[13mm] w-[56mm] max-w-full" dangerouslySetInnerHTML={{ __html: code128Svg(row.codeValue as string, { height: 60, label: row.codeValue as string }) }} />
                  ) : null}
                  <p className="text-[8pt]">
                    {row.sku ? `${t('labels.sku')}: ${row.sku} · ` : ''}
                    <span className="font-bold">{row.priceLabel}</span>
                  </p>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </main>
  );
}
