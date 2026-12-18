import { and, asc, desc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '@/core/ctx';
import { audit } from '@/core/audit';
import { parseDzd, formatDzd, type Cents } from '@/core/money';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import type { ListQuery, ListResult, Row } from '@/core/entities/types';
import { productCategories, products, uoms } from '../schema';

const ALLOWED_SORT: Record<string, SQL> = {
  name: sql`${products.name}`,
  sku: sql`${products.sku}`,
  kind: sql`${products.kind}`,
  salePriceCents: sql`${products.salePriceCents}`,
  active: sql`${products.active}`,
};

const checkbox = z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.boolean());
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const optionalUuid = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(z.uuid().nullable());
const dzdAmount = z.string().trim().refine((s) => parseDzd(s) !== null, { message: 'invalid amount' });

// Form and action input. Money arrives as DZD text ("1500.50") and is parsed in the service.
export const productInput = z.object({
  name: z.string().trim().min(1).max(200),
  nameAr: optionalText(200),
  sku: optionalText(64),
  barcode: optionalText(64),
  categoryId: optionalUuid,
  kind: z.enum(['goods', 'service']),
  uomId: z.uuid(),
  salePriceCents: dzdAmount,
  costCents: dzdAmount,
  trackStock: checkbox,
  // Invoice policy. Omitted: 'delivery' for goods, 'order' for services.
  invoicePolicy: z.enum(['order', 'delivery']).optional(),
  active: checkbox,
  description: optionalText(2000),
  // HTML checkbox: an unchecked box is not submitted, so absent means false (same as active). Partial REST updates
  // do not go through this schema; patchProduct keeps the stored value when published is omitted.
  published: checkbox,
  photos: z.array(z.url().max(500)).max(20).optional(),
  badges: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
});
export type ProductInput = z.infer<typeof productInput>;

/** Converts centimes to the DZD text productInput parses ("1500.50"). Keeps every digit, no float. */
export function centsToDzdText(c: Cents): string {
  return `${c / BigInt(100)}.${(c % BigInt(100)).toString().padStart(2, '0')}`;
}

/** Partial update for the REST API. Omitted fields keep their stored value. Money is centimes. */
export interface ProductPatch {
  name?: string;
  nameAr?: string | null;
  description?: string | null;
  salePriceCents?: Cents;
  categoryId?: string | null;
  published?: boolean;
  photos?: string[];
  badges?: string[];
  active?: boolean;
}

export const productUpdateInput = productInput.extend({ id: z.uuid() });
export type ProductUpdateInput = z.infer<typeof productUpdateInput>;

export interface ProductSummary {
  id: string;
  name: string;
  sku: string | null;
  kind: string;
  salePriceCents: Cents;
  active: boolean;
}

/**
 * Review state a dealer write is forced to. The products RLS policy requires the same for a dealer scope on every
 * write path; this sets it explicitly so the service does not depend on the policy to fail.
 */
const DEALER_WRITE_REVIEW = { published: false, reviewStatus: 'pending' } as const;

/** True for a unique-index violation (23505), whether drizzle wraps the driver error or not. */
function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code ?? (e as { cause?: { code?: unknown } })?.cause?.code;
  return code === '23505';
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function parseCentsOrError(raw: string): Result<Cents> {
  const cents = parseDzd(raw);
  if (cents === null) {
    return err('VALIDATION', 'invalid amount', { issues: [{ path: ['salePriceCents'], message: 'invalid amount' }] });
  }
  return ok(cents);
}

async function assertRefs(
  ctx: Ctx,
  input: { categoryId: string | null; uomId: string },
): Promise<Result<void>> {
  const [uom] = await ctx.tx.select({ id: uoms.id }).from(uoms).where(eq(uoms.id, input.uomId)).limit(1);
  if (!uom) return err('VALIDATION', 'unknown unit of measure', { issues: [{ path: ['uomId'], message: 'unknown' }] });
  if (input.categoryId) {
    const [cat] = await ctx.tx
      .select({ id: productCategories.id })
      .from(productCategories)
      .where(and(eq(productCategories.id, input.categoryId), eq(productCategories.companyId, ctx.companyId)))
      .limit(1);
    if (!cat) {
      return err('VALIDATION', 'unknown category', { issues: [{ path: ['categoryId'], message: 'unknown' }] });
    }
  }
  return ok(undefined);
}

async function assertUniqueKeys(
  ctx: Ctx,
  input: { sku: string | null; barcode: string | null },
  exceptId?: string,
): Promise<Result<void>> {
  const clauses: SQL[] = [];
  if (input.sku) clauses.push(eq(products.sku, input.sku));
  if (input.barcode) clauses.push(eq(products.barcode, input.barcode));
  if (clauses.length === 0) return ok(undefined);
  const conds: SQL[] = [eq(products.companyId, ctx.companyId)];
  const match = or(...clauses);
  if (match) conds.push(match);
  if (exceptId) conds.push(ne(products.id, exceptId));
  const where = and(...conds);
  const [dup] = await ctx.tx.select({ id: products.id }).from(products).where(where).limit(1);
  if (dup) return err('CONFLICT', 'sku or barcode already used', { field: 'sku' });
  return ok(undefined);
}

export async function listProducts(ctx: Ctx, q: ListQuery): Promise<Result<ListResult>> {
  const perm = requirePerm(ctx, 'products.product.read');
  if (!perm.ok) return perm;

  const conds: SQL[] = [eq(products.companyId, ctx.companyId)];
  if (q.q) {
    const pattern = `%${escapeLike(q.q)}%`;
    const search = or(
      ilike(products.name, pattern),
      ilike(products.nameAr, pattern),
      ilike(products.sku, pattern),
      ilike(products.barcode, pattern),
    );
    if (search) conds.push(search);
  }
  if (q.filters.categoryId) conds.push(eq(products.categoryId, q.filters.categoryId));
  if (q.filters.kind === 'goods' || q.filters.kind === 'service') conds.push(eq(products.kind, q.filters.kind));
  if (q.filters.active === 'true') conds.push(eq(products.active, true));
  if (q.filters.active === 'false') conds.push(eq(products.active, false));
  const where = and(...conds);

  const sortCol: SQL = (q.sort && ALLOWED_SORT[q.sort]) || sql`${products.name}`;
  const order = q.dir === 'desc' ? desc(sortCol) : asc(sortCol);

  const [countRow] = await ctx.tx.select({ n: sql<number>`count(*)::int` }).from(products).where(where);
  const rows = await ctx.tx
    .select({
      id: products.id,
      name: products.name,
      nameAr: products.nameAr,
      sku: products.sku,
      barcode: products.barcode,
      categoryId: products.categoryId,
      categoryIdLabel: productCategories.name,
      kind: products.kind,
      uomId: products.uomId,
      uomIdLabel: uoms.nameFr,
      salePriceCents: products.salePriceCents,
      costCents: products.costCents,
      trackStock: products.trackStock,
      invoicePolicy: products.invoicePolicy,
      active: products.active,
      published: products.published,
      reviewStatus: products.reviewStatus,
      dealerId: products.dealerId,
      description: products.description,
    })
    .from(products)
    .leftJoin(productCategories, eq(productCategories.id, products.categoryId))
    .innerJoin(uoms, eq(uoms.id, products.uomId))
    .where(where)
    .orderBy(order, asc(products.id))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);

  return ok({ rows: rows as Row[], total: countRow?.n ?? 0, page: q.page, pageSize: q.pageSize });
}

export async function getProduct(ctx: Ctx, id: string): Promise<Result<Row>> {
  const perm = requirePerm(ctx, 'products.product.read');
  if (!perm.ok) return perm;
  const [row] = await ctx.tx
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.companyId, ctx.companyId)))
    .limit(1);
  if (!row) return err('NOT_FOUND', 'product not found');
  return ok(row as Row);
}

export async function createProduct(ctx: Ctx, input: ProductInput): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'products.product.write');
  if (!perm.ok) return perm;

  const sale = parseCentsOrError(input.salePriceCents);
  if (!sale.ok) return sale;
  const cost = parseCentsOrError(input.costCents);
  if (!cost.ok) return cost;

  const refs = await assertRefs(ctx, input);
  if (!refs.ok) return refs;
  const unique = await assertUniqueKeys(ctx, input);
  if (!unique.ok) return unique;

  // A dealer's product is owned by the dealer and waits for approval; staff products are approved on creation.
  const dealerReview = ctx.dealerId === null ? null : DEALER_WRITE_REVIEW;
  let row: { id: string } | undefined;
  try {
    [row] = await ctx.tx
    .insert(products)
    .values({
      companyId: ctx.companyId,
      createdBy: ctx.userId,
      dealerId: ctx.dealerId,
      name: input.name,
      nameAr: input.nameAr,
      sku: input.sku,
      barcode: input.barcode,
      categoryId: input.categoryId,
      kind: input.kind,
      uomId: input.uomId,
      salePriceCents: sale.value,
      costCents: cost.value,
      trackStock: input.trackStock,
      invoicePolicy: input.invoicePolicy ?? (input.kind === 'goods' ? 'delivery' : 'order'),
      active: input.active,
      description: input.description,
      published: dealerReview ? false : (input.published ?? false),
      reviewStatus: dealerReview ? 'pending' : 'approved',
      photos: input.photos ?? [],
      badges: input.badges ?? [],
    })
    .returning({ id: products.id });
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'sku or barcode already used', { field: 'sku' });
    throw e;
  }
  if (!row) return err('INTERNAL', 'insert failed');

  await audit(ctx, { entity: 'products.product', recordId: row.id, action: 'create', after: input });
  return ok({ id: row.id });
}

export async function updateProduct(ctx: Ctx, input: ProductUpdateInput): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'products.product.write');
  if (!perm.ok) return perm;

  const sale = parseCentsOrError(input.salePriceCents);
  if (!sale.ok) return sale;
  const cost = parseCentsOrError(input.costCents);
  if (!cost.ok) return cost;

  const [before] = await ctx.tx
    .select()
    .from(products)
    .where(and(eq(products.id, input.id), eq(products.companyId, ctx.companyId)))
    .for('update');
  if (!before) return err('NOT_FOUND', 'product not found');

  const refs = await assertRefs(ctx, input);
  if (!refs.ok) return refs;
  const unique = await assertUniqueKeys(ctx, input, input.id);
  if (!unique.ok) return unique;

  // A dealer edit goes back to pending and unpublished, whatever the input says (published is not a dealer field).
  const dealerReview = ctx.dealerId === null ? null : DEALER_WRITE_REVIEW;
  try {
    await ctx.tx
      .update(products)
      .set({
        name: input.name,
        nameAr: input.nameAr,
        sku: input.sku,
        barcode: input.barcode,
        categoryId: input.categoryId,
        kind: input.kind,
        uomId: input.uomId,
        salePriceCents: sale.value,
        costCents: cost.value,
        trackStock: input.trackStock,
        invoicePolicy: input.invoicePolicy ?? before.invoicePolicy,
        active: input.active,
        description: input.description,
        ...(dealerReview
          ? dealerReview
          : input.published !== undefined
            ? { published: input.published }
            : {}),
        ...(input.photos !== undefined ? { photos: input.photos } : {}),
        ...(input.badges !== undefined ? { badges: input.badges } : {}),
        updatedAt: new Date(),
      })
      .where(eq(products.id, input.id));
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'sku or barcode already used', { field: 'sku' });
    throw e;
  }

  await audit(ctx, { entity: 'products.product', recordId: input.id, action: 'update', before, after: input });
  return ok({ id: input.id });
}

/** Partial update used by PATCH /api/v1/products/:id. Builds the full form input from the stored row and reuses updateProduct. */
export async function patchProduct(ctx: Ctx, id: string, patch: ProductPatch): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'products.product.write');
  if (!perm.ok) return perm;
  const [before] = await ctx.tx
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.companyId, ctx.companyId)))
    .limit(1);
  if (!before) return err('NOT_FOUND', 'product not found');
  return updateProduct(ctx, {
    id,
    name: patch.name ?? before.name,
    nameAr: patch.nameAr !== undefined ? patch.nameAr : before.nameAr,
    sku: before.sku,
    barcode: before.barcode,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : before.categoryId,
    kind: before.kind as 'goods' | 'service',
    uomId: before.uomId,
    salePriceCents: centsToDzdText(patch.salePriceCents ?? before.salePriceCents),
    costCents: centsToDzdText(before.costCents),
    trackStock: before.trackStock,
    invoicePolicy: before.invoicePolicy as 'order' | 'delivery',
    active: patch.active ?? before.active,
    description: patch.description !== undefined ? patch.description : before.description,
    published: patch.published ?? before.published,
    photos: patch.photos,
    badges: patch.badges,
  });
}

export async function archiveProduct(ctx: Ctx, id: string): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'products.product.write');
  if (!perm.ok) return perm;

  const [before] = await ctx.tx
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.companyId, ctx.companyId)))
    .for('update');
  if (!before) return err('NOT_FOUND', 'product not found');
  if (!before.active) return ok({ id });

  await ctx.tx
    .update(products)
    .set({ active: false, ...(ctx.dealerId === null ? {} : DEALER_WRITE_REVIEW), updatedAt: new Date() })
    .where(eq(products.id, id));
  await audit(ctx, {
    entity: 'products.product',
    recordId: id,
    action: 'archive',
    before: { active: true },
    after: { active: false },
  });
  return ok({ id });
}

/**
 * Staff decision on a product: approve (it is published) or reject (unpublished). Owner and admin only, through
 * products.product.approve. A dealer can never decide on its own products.
 */
export async function setProductReview(
  ctx: Ctx,
  id: string,
  decision: 'approved' | 'rejected',
): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'products.product.approve');
  if (!perm.ok) return perm;
  if (ctx.dealerId !== null) return err('FORBIDDEN', 'dealers cannot review products');
  const [before] = await ctx.tx
    .select({ reviewStatus: products.reviewStatus, published: products.published })
    .from(products)
    .where(and(eq(products.id, id), eq(products.companyId, ctx.companyId)))
    .for('update');
  if (!before) return err('NOT_FOUND', 'product not found');
  const published = decision === 'approved';
  await ctx.tx
    .update(products)
    .set({ reviewStatus: decision, published, updatedAt: new Date() })
    .where(eq(products.id, id));
  await audit(ctx, {
    entity: 'products.product',
    recordId: id,
    action: decision === 'approved' ? 'approve' : 'reject',
    before,
    after: { reviewStatus: decision, published },
  });
  return ok({ id });
}

export const approveProduct = (ctx: Ctx, id: string) => setProductReview(ctx, id, 'approved');
export const rejectProduct = (ctx: Ctx, id: string) => setProductReview(ctx, id, 'rejected');

export async function productOptions(
  ctx: Ctx,
  search?: string,
): Promise<Result<{ value: string; label: string }[]>> {
  const perm = requirePerm(ctx, 'products.product.read');
  if (!perm.ok) return perm;

  const conds: SQL[] = [eq(products.companyId, ctx.companyId), eq(products.active, true)];
  const term = search?.trim();
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    const match = or(ilike(products.name, pattern), ilike(products.sku, pattern));
    if (match) conds.push(match);
  }
  const rows = await ctx.tx
    .select({ id: products.id, name: products.name, salePriceCents: products.salePriceCents })
    .from(products)
    .where(and(...conds))
    .orderBy(asc(products.name), asc(products.id))
    .limit(50);

  return ok(
    rows.map((r) => ({
      value: r.id,
      label: `${r.name} (${formatDzd(r.salePriceCents, ctx.locale)})`,
    })),
  );
}

/** SKUs already stored for this company, as `sku:<value>` keys for CSV import deduplication. */
export async function productSkuKeys(ctx: Ctx): Promise<Set<string>> {
  const rows = await ctx.tx
    .select({ sku: products.sku })
    .from(products)
    .where(eq(products.companyId, ctx.companyId));
  const keys = new Set<string>();
  for (const r of rows) if (r.sku) keys.add(`sku:${r.sku}`);
  return keys;
}

/** Product with this SKU in the company, for CSV imports. Returns null when none. */
export async function findProductBySku(ctx: Ctx, sku: string): Promise<{ id: string; name: string } | null> {
  const [row] = await ctx.tx
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(and(eq(products.companyId, ctx.companyId), eq(products.sku, sku)));
  return row ?? null;
}
