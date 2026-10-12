import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import {
  onHandByWarehouseLocation,
  stockLevels,
  stockLevelsByWarehouse,
} from '@/modules/inventory/service/stock';
import { listWarehouses } from '@/modules/inventory/service/warehouses';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StockPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('inventory');
  const raw = (await searchParams).warehouse;
  const requested = Array.isArray(raw) ? raw[0] : raw;
  const warehouseId = requested && UUID_RE.test(requested) ? requested : undefined;

  const result = await withPageCtx(async (ctx) => {
    // Without the warehouse read permission the filter is empty and the page still shows stock.
    const wh = await listWarehouses(ctx);
    const warehouses = wh.ok ? wh.value : [];
    if (!warehouseId) {
      const levels = await stockLevels(ctx);
      return levels.ok ? { ok: true as const, warehouses, rows: levels.value, locations: [] } : { ok: false as const };
    }
    const levels = await stockLevelsByWarehouse(ctx, warehouseId);
    const locations = await onHandByWarehouseLocation(ctx, warehouseId);
    if (!levels.ok || !locations.ok) return { ok: false as const };
    return { ok: true as const, warehouses, rows: levels.value, locations: locations.value };
  });

  return (
    <main className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t('stock.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('stock.help')}</p>
      </div>
      {result.ok ? (
        <>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">{t('stock.warehouse')}</span>
              <select name="warehouse" defaultValue={warehouseId ?? ''} className="min-h-11 rounded-md border bg-background px-3">
                <option value="">{t('stock.allWarehouses')}</option>
                {result.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="min-h-11 rounded-md border px-4 text-sm font-medium hover:bg-muted">
              {t('stock.apply')}
            </button>
          </form>

          {result.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('common.empty')}</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-start">
                  <tr>
                    <th className="p-3 text-start font-medium">{t('fields.product')}</th>
                    <th className="p-3 text-end font-medium">{t('fields.on_hand')}</th>
                    <th className="p-3 text-end font-medium">{t('fields.reserved')}</th>
                    <th className="p-3 text-end font-medium">{t('fields.available')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row) => (
                    <tr key={row.productId} className="border-t">
                      <td className="p-3 break-words">{row.productName}</td>
                      <td className="p-3 text-end tabular-nums">{row.onHand}</td>
                      <td className="p-3 text-end tabular-nums">{row.reserved}</td>
                      <td className="p-3 text-end tabular-nums">{row.available}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {warehouseId ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-base font-semibold">{t('stock.byLocation')}</h2>
              {result.locations.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('common.empty')}</p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-start">
                      <tr>
                        <th className="p-3 text-start font-medium">{t('stock.location')}</th>
                        <th className="p-3 text-end font-medium">{t('fields.on_hand')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.locations.map((l) => (
                        <tr key={l.locationId} className="border-t">
                          <td className="p-3 break-words">{l.locationName}</td>
                          <td className="p-3 text-end tabular-nums">{l.onHand}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          {t('common.error')}
        </p>
      )}
    </main>
  );
}
