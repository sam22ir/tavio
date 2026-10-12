import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { formatDzd } from '@/core/money';
import { priceTtcCents } from '@/core/barcode/price';
import { taxes } from '@/modules/l10n_dz/schema';
import { products } from '../schema';

export interface LabelRow {
  id: string;
  name: string;
  sku: string | null;
  /** Value encoded in the barcode: the barcode field, otherwise the SKU. Null when neither is set. */
  codeValue: string | null;
  /** Tax-included price, formatted for the locale. */
  priceLabel: string;
}

const MAX_LABELS = 200;

/** Label data for the given products of this company, in name order. Price includes the default TVA. */
export async function labelRows(ctx: Ctx, productIds: string[], locale: 'fr' | 'ar' | 'en'): Promise<Result<LabelRow[]>> {
  const perm = requirePerm(ctx, 'products.product.read');
  if (!perm.ok) return perm;
  const ids = [...new Set(productIds)].slice(0, MAX_LABELS);
  if (ids.length === 0) return ok([]);
  const rows = await ctx.tx
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      barcode: products.barcode,
      salePriceCents: products.salePriceCents,
      ratePercent: taxes.rate,
    })
    .from(products)
    .leftJoin(taxes, eq(taxes.id, products.defaultTaxId))
    .where(and(eq(products.companyId, ctx.companyId), inArray(products.id, ids)))
    .orderBy(asc(products.name), asc(products.id));
  if (rows.length === 0 && ids.length > 0) return err('NOT_FOUND', 'no products found');
  return ok(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: r.sku,
      codeValue: r.barcode ?? r.sku ?? null,
      priceLabel: formatDzd(priceTtcCents(r.salePriceCents, r.ratePercent ?? null), locale),
    })),
  );
}
