import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '@/core/ctx';
import type { Db } from '@/core/db/types';
import { memberships, roles } from '@/core/db/schema';
import { requirePerm } from '@/core/perms';
import { resolveWilayaCode } from '@/core/tenancy/wilayas';
import { postMessage } from '@/modules/chatter/service';
import { createLead, type LeadInput } from '@/modules/crm/service/leads';
import { err, ok, type Result } from '@/core/result';
import { partners } from '@/modules/contacts/schema';
import { createProduct, patchProduct, productInput, type ProductPatch } from '@/modules/products/service/products';
import { createCategory, listCategories, updateCategory, categoryInput, type CategoryPatch } from '@/modules/products/service/categories';
import { products } from '@/modules/products/schema';
import {
  financeSettingsPatch,
  getFinanceSettings,
  quoteForCompany,
  saveFinanceSettings,
  type FinanceQuote,
  type FinanceSettingsPatch,
  type FinanceSettingsValues,
} from '@/modules/credit_sales/service/finance';
import { leadItems, leads, stages } from '@/modules/crm/schema';
import type { ApiScope } from './api-keys-crypto';

/** Maps a key's scopes to the permissions the services check. */
export const SCOPE_PERMS: Record<ApiScope, readonly string[]> = {
  'contacts:read': ['contacts.partner.read'],
  // Categories are read and written under the products scopes.
  'products:read': ['products.product.read', 'products.category.read'],
  'products:write': ['products.product.write', 'products.category.read', 'products.category.write'],
  'invoices:read': ['invoicing.invoice.read'],
  'leads:write': ['crm.lead.write', 'crm.lead.read'],
  'leads:read': ['crm.lead.read'],
  // Finance settings are the credit contract rules; the quote itself only reads them (see quoteRest).
  'settings:read': ['credit_sales.contract.read'],
  'settings:write': ['credit_sales.contract.write', 'credit_sales.contract.read'],
  // POST /auth/verify checks credentials directly and needs no permission beyond the key scope.
  'auth:verify': [],
  // Revora Cash. Reads: collections, dealers, couriers (collection.read) and balances, statements, lists (statement.read).
  'cash:read': ['cash.collection.read', 'cash.statement.read'],
  // Writes: every confirming and money action. A key holding cash:write acts as the company's cash desk.
  'cash:write': [
    'cash.collection.write',
    'cash.collection.collect',
    'cash.transfer.confirm',
    'cash.remittance.confirm',
    'cash.deposit.write',
    'cash.payout.write',
  ],
  // Sign-in with audience cash. Checked in runAuthVerify, carries no permission.
  'cash:auth': [],
};

export function permsForScopes(scopes: readonly ApiScope[]): Set<string> {
  // leads:write also carries crm.lead.read: createLead needs it to find the default pipeline.
  return new Set(scopes.flatMap((s) => SCOPE_PERMS[s]));
}

export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type PageQuery = z.infer<typeof pageQuery>;

/** Tenant context for an API key: the company's owner acts as the system user for reads and writes. */
export async function apiTenantArgs(
  db: Db,
  companyId: string,
  scopes: readonly ApiScope[],
): Promise<Result<{ userId: string; companyId: string; dealerId: null; perms: Set<string>; locale: 'fr' }>> {
  const [owner] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.companyId, companyId), eq(roles.key, 'owner')))
    .limit(1);
  if (!owner) return err('FORBIDDEN', 'company has no owner');
  // API keys are company-wide (staff scope). A dealer is never bound to an API key.
  return ok({ userId: owner.userId, companyId,
  dealerId: null, perms: permsForScopes(scopes), locale: 'fr' });
}


export interface ContactJson {
  id: string;
  kind: string;
  displayName: string;
  isCustomer: boolean;
  isSupplier: boolean;
  active: boolean;
  nif: string | null;
  nis: string | null;
  rc: string | null;
  phone: string | null;
  email: string | null;
  wilayaCode: string | null;
  custom: unknown;
}

// Safe public fields only: national_id and its hash, salesperson and income are never exposed.
export async function listContactsRest(ctx: Ctx, page: PageQuery): Promise<Result<ContactJson[]>> {
  const perm = requirePerm(ctx, 'contacts.partner.read');
  if (!perm.ok) return perm;
  const rows = await ctx.tx
    .select({
      id: partners.id,
      kind: partners.kind,
      displayName: partners.displayName,
      isCustomer: partners.isCustomer,
      isSupplier: partners.isSupplier,
      active: partners.active,
      nif: partners.nif,
      nis: partners.nis,
      rc: partners.rc,
      phone: partners.phone,
      email: partners.email,
      wilayaCode: partners.wilayaCode,
      custom: partners.custom,
    })
    .from(partners)
    .where(eq(partners.companyId, ctx.companyId))
    .orderBy(asc(partners.displayName), asc(partners.id))
    .limit(page.limit)
    .offset(page.offset);
  return ok(rows);
}

export interface ProductJson {
  id: string;
  sku: string | null;
  name: string;
  nameAr: string | null;
  categoryId: string | null;
  kind: string;
  salePriceCents: string;
  costCents: string;
  active: boolean;
  published: boolean;
  photos: string[];
  badges: string[];
  description: string | null;
}

/** published=1 limits the list to storefront-visible products: active AND published. */
export async function listProductsRest(ctx: Ctx, page: PageQuery, opts: { publishedOnly?: boolean } = {}): Promise<Result<ProductJson[]>> {
  const perm = requirePerm(ctx, 'products.product.read');
  if (!perm.ok) return perm;
  const conds = [eq(products.companyId, ctx.companyId)];
  // Storefront visibility: active, published and approved. A pending or rejected dealer product never shows.
  if (opts.publishedOnly) conds.push(eq(products.active, true), eq(products.published, true), eq(products.reviewStatus, 'approved'));
  const rows = await ctx.tx
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      nameAr: products.nameAr,
      categoryId: products.categoryId,
      kind: products.kind,
      salePriceCents: products.salePriceCents,
      costCents: products.costCents,
      active: products.active,
      published: products.published,
      photos: products.photos,
      badges: products.badges,
      description: products.description,
    })
    .from(products)
    .where(and(...conds))
    .orderBy(asc(products.name), asc(products.id))
    .limit(page.limit)
    .offset(page.offset);
  // bigint cents are serialised as decimal strings
  return ok(rows.map((r) => ({ ...r, salePriceCents: r.salePriceCents.toString(), costCents: r.costCents.toString() })));
}

const priceDzd = z.string().regex(/^\d+(\.\d{1,2})?$/);
const photoUrls = z.array(z.url().max(500)).max(20);
const badgeList = z.array(z.string().trim().min(1).max(40)).max(10);

/** POST /products. Body: { name, kind, uomId, salePrice, cost?, sku?, barcode?, description?, active?, nameAr?, categoryId?, published?, photos?, badges? }. Prices are DZD strings. */
export const productBody = z.object({
  name: z.string().trim().min(1).max(200),
  nameAr: z.string().trim().max(200).optional(),
  kind: z.enum(['goods', 'service']),
  uomId: z.uuid(),
  categoryId: z.uuid().optional(),
  salePrice: priceDzd,
  cost: priceDzd.default('0'),
  sku: z.string().max(64).optional(),
  barcode: z.string().max(64).optional(),
  description: z.string().max(2000).optional(),
  active: z.boolean().default(true),
  published: z.boolean().optional(),
  photos: photoUrls.optional(),
  badges: badgeList.optional(),
});

export async function createProductRest(ctx: Ctx, body: z.infer<typeof productBody>): Promise<Result<{ id: string }>> {
  const input = productInput.safeParse({
    name: body.name,
    nameAr: body.nameAr,
    sku: body.sku,
    barcode: body.barcode,
    categoryId: body.categoryId,
    kind: body.kind,
    uomId: body.uomId,
    salePriceCents: body.salePrice,
    costCents: body.cost,
    trackStock: false,
    active: body.active,
    description: body.description,
    published: body.published,
    photos: body.photos,
    badges: body.badges,
  });
  if (!input.success) return err('VALIDATION', 'invalid product');
  return createProduct(ctx, input.data);
}

/** PUT/PATCH /products/:id. All fields optional. salePriceCents is centimes as a decimal string (GET returns the same). */
export const productPatchBody = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    nameAr: z.string().trim().max(200).nullable().optional(),
    description: z.string().max(2000).nullable().optional(),
    salePriceCents: z.string().regex(/^\d{1,15}$/).optional(),
    categoryId: z.uuid().nullable().optional(),
    published: z.boolean().optional(),
    photos: photoUrls.optional(),
    badges: badgeList.optional(),
    active: z.boolean().optional(),
  })
  .strict();

export async function patchProductRest(ctx: Ctx, id: string, body: z.infer<typeof productPatchBody>): Promise<Result<{ id: string }>> {
  const patch: ProductPatch = {
    ...body,
    salePriceCents: body.salePriceCents !== undefined ? BigInt(body.salePriceCents) : undefined,
  };
  return patchProduct(ctx, id, patch);
}

export interface CategoryJson {
  id: string;
  name: string;
  nameAr: string | null;
  code: string | null;
  parentId: string | null;
}

export async function listCategoriesRest(ctx: Ctx): Promise<Result<CategoryJson[]>> {
  return listCategories(ctx);
}

export async function createCategoryRest(ctx: Ctx, body: unknown): Promise<Result<{ id: string }>> {
  const parsed = categoryInput.safeParse(body);
  if (!parsed.success) return err('VALIDATION', 'invalid category');
  return createCategory(ctx, parsed.data);
}

export const categoryPatchBody = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    nameAr: z.string().trim().max(120).nullable().optional(),
    code: z.string().trim().max(32).nullable().optional(),
    parentId: z.uuid().nullable().optional(),
  })
  .strict();

export async function patchCategoryRest(ctx: Ctx, id: string, body: z.infer<typeof categoryPatchBody>): Promise<Result<{ id: string }>> {
  const patch: CategoryPatch = body;
  return updateCategory(ctx, id, patch);
}

/** JSON for the finance settings. Money as decimal string. */
export function financeJson(s: FinanceSettingsValues) {
  return { ...s, minBasketCents: s.minBasketCents.toString() };
}

export async function getFinanceSettingsRest(ctx: Ctx): Promise<Result<ReturnType<typeof financeJson>>> {
  const r = await getFinanceSettings(ctx);
  return r.ok ? ok(financeJson(r.value)) : r;
}

export async function saveFinanceSettingsRest(ctx: Ctx, body: FinanceSettingsPatch): Promise<Result<ReturnType<typeof financeJson>>> {
  const parsed = financeSettingsPatch.safeParse(body);
  if (!parsed.success) return err('VALIDATION', 'invalid finance settings');
  const r = await saveFinanceSettings(ctx, parsed.data);
  return r.ok ? ok(financeJson(r.value)) : r;
}

/** GET /quote?cashCents=&months=. Read-only, so it needs only products:read; the settings load skips the permission check. */
export const quoteQuery = z.object({
  cashCents: z.string().regex(/^\d{1,15}$/),
  months: z.coerce.number().int().min(1).max(120),
});

/** Legacy quotes keep their exact shape. The instalment fields appear only when an instalment table is set. */
export function quoteJson(q: FinanceQuote) {
  return {
    cashCents: q.cashCents.toString(),
    totalCents: q.totalCents.toString(),
    monthlyCents: q.monthlyCents.toString(),
    months: q.months,
    marginPercent: q.marginPercent,
    ...(q.firstPaymentCents !== undefined && q.installmentMultiplier !== undefined
      ? { firstPaymentCents: q.firstPaymentCents.toString(), installmentMultiplier: q.installmentMultiplier }
      : {}),
  };
}

export async function quoteRest(ctx: Ctx, query: z.infer<typeof quoteQuery>): Promise<Result<ReturnType<typeof quoteJson>>> {
  const r = await quoteForCompany(ctx, BigInt(query.cashCents), query.months);
  return r.ok ? ok(quoteJson(r.value)) : r;
}

export interface LeadJson {
  id: string;
  reference: string | null;
  status: string;
  stage: string;
  createdAt: string;
}

/** GET /leads/:id. A direct read so the API key sees the lead regardless of the salesperson's visibility. */
export async function getLeadRest(ctx: Ctx, id: string): Promise<Result<LeadJson>> {
  const perm = requirePerm(ctx, 'crm.lead.read');
  if (!perm.ok) return perm;
  const [row] = await ctx.tx
    .select({
      id: leads.id,
      reference: leads.reference,
      status: leads.status,
      stage: stages.name,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .innerJoin(stages, eq(stages.id, leads.stageId))
    .where(and(eq(leads.id, id), eq(leads.companyId, ctx.companyId)))
    .limit(1);
  if (!row) return err('NOT_FOUND', 'lead not found');
  return ok({ ...row, createdAt: row.createdAt.toISOString() });
}

export interface InvoiceJson {
  id: string;
  number: string | null;
  type: string;
  partnerId: string;
  state: string;
  date: string;
  untaxedCents: string;
  taxCents: string;
  stampCents: string;
  totalCents: string;
  paidCents: string;
  paymentState: string;
}

/**
 * Reads invoices owned by the invoicing module (W5-B). The table is referenced by name here because
 * platform must not import another Wave 5 schema. Remove this note when the integrator wires invoicing in.
 */
export async function listInvoicesRest(ctx: Ctx, page: PageQuery): Promise<Result<InvoiceJson[]>> {
  const perm = requirePerm(ctx, 'invoicing.invoice.read');
  if (!perm.ok) return perm;
  const result = await ctx.tx.execute(sql`
    select id, number, type, partner_id, state, date, untaxed_cents, tax_cents, stamp_cents,
           total_cents, paid_cents, payment_state
    from invoices
    where company_id = ${ctx.companyId}::uuid
    order by date desc, id asc
    limit ${page.limit} offset ${page.offset}
  `);
  const rows = result.rows as Record<string, unknown>[];
  return ok(
    rows.map((r) => ({
      id: String(r.id),
      number: (r.number as string | null) ?? null,
      type: String(r.type),
      partnerId: String(r.partner_id),
      state: String(r.state),
      date: String(r.date),
      untaxedCents: String(r.untaxed_cents),
      taxCents: String(r.tax_cents),
      stampCents: String(r.stamp_cents),
      totalCents: String(r.total_cents),
      paidCents: String(r.paid_cents),
      paymentState: String(r.payment_state),
    })),
  );
}

// ---- Leads from the Revora Facilité storefront -------------------------------------------------

/** Body sent by Revora Facilité (its src/app/api/requests/route.ts). Prices are already recomputed server-side there. */
export const leadBody = z.object({
  source: z.string().max(40).optional(),
  channel: z.string().max(20).optional(),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(3).max(32),
  wilaya: z.string().trim().max(80).optional(),
  locale: z.enum(['ar', 'fr']).optional(),
  employment: z.string().trim().max(80),
  salaryPaidVia: z.string().trim().max(80),
  netSalaryDzd: z.number().positive().max(10_000_000),
  months: z.number().int().min(1).max(120),
  cashTotalDzd: z.number().int().nonnegative().max(10_000_000_000),
  financedTotalDzd: z.number().int().nonnegative().max(10_000_000_000),
  monthlyDzd: z.number().int().nonnegative().max(10_000_000_000),
  items: z
    .array(z.object({ id: z.union([z.number(), z.string().max(40)]), name: z.string().trim().min(1).max(200), priceDzd: z.number().int().nonnegative().max(10_000_000_000) }))
    .min(1)
    .max(30),
});
export type LeadBody = z.infer<typeof leadBody>;

export { resolveWilayaCode };

const dzd = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} DA`;

/** Pure mapping from the storefront body to a crm.lead input plus the French note that carries the financing details. */
export function leadFromFacilite(b: LeadBody): { input: LeadInput; note: string } {
  const first = b.items[0]!;
  const extra = b.items.length > 1 ? ` (+${b.items.length - 1})` : '';
  const input: LeadInput = {
    type: 'lead',
    name: `Facilité — ${first.name}${extra}`.slice(0, 200),
    contactName: b.name,
    phone: b.phone,
    wilayaCode: resolveWilayaCode(b.wilaya),
    source: 'website',
    channel: 'web',
    // Mourabaha through a partner bank: the seller is paid the cash price, the margin goes to the bank.
    expectedRevenueCents: BigInt(b.cashTotalDzd) * 100n,
  };
  const note = [
    'Demande de financement (Revora Facilité)',
    `Client : ${b.name} — ${b.phone}`,
    `Wilaya saisie : ${b.wilaya || '—'}`,
    `Situation : ${b.employment} ; salaire versé sur : ${b.salaryPaidVia}`,
    `Salaire net déclaré : ${dzd(b.netSalaryDzd)}`,
    `Produits :`,
    ...b.items.map((i) => `- ${i.name} — ${dzd(i.priceDzd)}`),
    `Total comptant : ${dzd(b.cashTotalDzd)}`,
    `Durée : ${b.months} mois ; total financé : ${dzd(b.financedTotalDzd)} ; mensualité : ${dzd(b.monthlyDzd)}`,
    `Langue du client : ${b.locale ?? '—'}`,
  ].join('\n');
  return { input, note };
}

export async function createLeadRest(ctx: Ctx, body: LeadBody): Promise<Result<{ id: string; reference: string | null }>> {
  const { input, note } = leadFromFacilite(body);
  const created = await createLead(ctx, input);
  if (!created.ok) return created;
  const posted = await postMessage(ctx, { entity: 'crm.lead', recordId: created.value.id, kind: 'note', body: note });
  // withTenant only rolls back on a throw. A lead without its financing details is useless, and a retry would duplicate it.
  if (!posted.ok) throw new Error('lead note failed');
  await ctx.tx.insert(leadItems).values(
    body.items.map((i, position) => ({
      companyId: ctx.companyId,
      leadId: created.value.id,
      name: i.name,
      quantity: 1,
      unitPriceCents: BigInt(i.priceDzd) * 100n,
      position,
    })),
  );
  return created;
}
