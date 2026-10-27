import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { deleteTestCompanies } from '@/testing/db-cleanup';
import { getDb } from '@/core/db/client';
import { companies, memberships, roles, users } from '@/core/db/schema';
import { withTenant } from '@/core/db/tenant';
import { creditFinanceSettings } from '@/modules/credit_sales/schema';
import { leads } from '@/modules/crm/schema';
import { productCategories, products, uoms } from '@/modules/products/schema';
import { GET, PATCH, POST, PUT } from '@/app/api/v1/[...path]/route';
import { createApiKey } from '../service/api-keys';

loadDevEnv();

const db = getDb();
const userId = randomUUID();
const companyId = randomUUID();

// Response bodies are asserted field by field in each test, so the data shape stays loose here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = { data?: any; error?: { code: string; message: string }; limit?: number; offset?: number };

/** Calls the real route handlers. `path` is relative to /api/v1 and may carry a query string. */
async function call(method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, token: string | null, body?: unknown): Promise<{ status: number; json: Json }> {
  const url = new URL(`https://crm.test/api/v1/${path}`);
  const segments = url.pathname.replace(/^\/api\/v1\//, '').split('/').filter(Boolean);
  const headers: Record<string, string> = {};
  if (token !== null) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const handlers = { GET, POST, PUT, PATCH };
  const request = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await handlers[method](request, { params: Promise.resolve({ path: segments }) });
  return { status: res.status, json: (await res.json()) as Json };
}

/** Rows created by the current test, removed in afterEach. */
const created: { productIds: string[]; categoryIds: string[]; leadIds: string[] } = { productIds: [], categoryIds: [], leadIds: [] };

let fullKey = '';
let readOnlyKey = '';
let contactsOnlyKey = '';
let writeOnlyKey = '';
let settingsReadKey = '';
let uomId = '';

const productBodyBase = () => ({
  name: `Produit ${randomUUID().slice(0, 8)}`,
  kind: 'goods',
  uomId,
  salePrice: '1500.50',
  cost: '1200',
});

const leadPayload = {
  source: 'revora-facilite', channel: 'web', name: 'Storefront Test', phone: '0550123456', wilaya: 'Oran', locale: 'ar',
  employment: 'Retraité', salaryPaidVia: 'Compte CCP', netSalaryDzd: 65000, months: 24,
  cashTotalDzd: 112000, financedTotalDzd: 129920, monthlyDzd: 5413,
  items: [{ id: 107, name: 'Lave-linge', priceDzd: 112000 }],
};

describe.skipIf(!process.env.TAVIO_W5_DB)('storefront API routes (integration)', () => {
  beforeAll(async () => {
    await db.insert(users).values({ id: userId, email: `storefront-routes-${userId}@test.invalid`, name: 'Storefront routes test' });
    await db.insert(companies).values({ id: companyId, legalName: 'Storefront Routes', displayName: 'Storefront Routes' });
    const [ownerRole] = await db.insert(roles).values({ companyId, key: 'owner', name: 'Owner', isSystem: true }).returning({ id: roles.id });
    await db.insert(memberships).values({ companyId, userId, roleId: ownerRole!.id, status: 'active' });
    const [unit] = await db.select({ id: uoms.id }).from(uoms).where(eq(uoms.code, 'unit')).limit(1);
    if (!unit) throw new Error('seeded uom "unit" missing: run scripts/seed-global.ts');
    uomId = unit.id;

    const admin = {
      userId,
      companyId,
      dealerId: null,
      perms: new Set(['platform.api_key.write', 'platform.api_key.read']),
      locale: 'fr' as const,
    };
    const keys = await Promise.all([
      withTenant(admin, (ctx) =>
        createApiKey(ctx, {
          name: 'storefront-full',
          scopes: ['products:read', 'products:write', 'leads:read', 'leads:write', 'settings:read', 'settings:write'],
        }),
      ),
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'storefront-read', scopes: ['products:read'] })),
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'storefront-contacts', scopes: ['contacts:read'] })),
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'storefront-leads-write', scopes: ['leads:write'] })),
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'storefront-settings-read', scopes: ['settings:read'] })),
    ]);
    const [full, read, contacts, writeOnly, settingsRead] = keys;
    if (!full!.ok || !read!.ok || !contacts!.ok || !writeOnly!.ok || !settingsRead!.ok) throw new Error('key setup failed');
    fullKey = full!.value.token;
    readOnlyKey = read!.value.token;
    contactsOnlyKey = contacts!.value.token;
    writeOnlyKey = writeOnly!.value.token;
    settingsReadKey = settingsRead!.value.token;
  }, 120_000);

  afterEach(async () => {
    // Products reference categories, so products go first. Leads are removed explicitly as well.
    if (created.productIds.length) await db.delete(products).where(inArray(products.id, created.productIds));
    if (created.leadIds.length) await db.delete(leads).where(inArray(leads.id, created.leadIds));
    if (created.categoryIds.length) await db.delete(productCategories).where(inArray(productCategories.id, created.categoryIds));
    // Every test starts from the default settings: no row.
    await db.delete(creditFinanceSettings).where(eq(creditFinanceSettings.companyId, companyId));
    created.productIds = [];
    created.categoryIds = [];
    created.leadIds = [];
  }, 120_000);

  afterAll(async () => {
    await deleteTestCompanies(db, [companyId]);
    await db.delete(users).where(eq(users.id, userId));
    // Nothing created by these tests may remain for this company.
    const remaining = await Promise.all([
      db.select({ id: products.id }).from(products).where(eq(products.companyId, companyId)),
      db.select({ id: productCategories.id }).from(productCategories).where(eq(productCategories.companyId, companyId)),
      db.select({ id: leads.id }).from(leads).where(eq(leads.companyId, companyId)),
      db.select({ id: creditFinanceSettings.id }).from(creditFinanceSettings).where(eq(creditFinanceSettings.companyId, companyId)),
    ]);
    expect(remaining.map((rows) => rows.length)).toEqual([0, 0, 0, 0]);
  }, 120_000);

  describe('products', () => {
    it('POST /products stores published, photos and badges, and returns 201 with the new id', async () => {
      const res = await call('POST', 'products', fullKey, {
        ...productBodyBase(),
        published: true,
        photos: ['https://cdn.test/a.jpg', 'https://cdn.test/b.jpg'],
        badges: ['Nouveau', 'Promo'],
      });
      expect(res.status).toBe(201);
      const id = res.json.data.id as string;
      created.productIds.push(id);
      const [row] = await db.select().from(products).where(eq(products.id, id));
      expect(row).toMatchObject({
        published: true,
        photos: ['https://cdn.test/a.jpg', 'https://cdn.test/b.jpg'],
        badges: ['Nouveau', 'Promo'],
        salePriceCents: BigInt(150050),
      });
    });

    it('GET /products?published=1 returns only active, published products; the unfiltered list has all of them', async () => {
      const pub = await call('POST', 'products', fullKey, { ...productBodyBase(), published: true });
      const draft = await call('POST', 'products', fullKey, { ...productBodyBase(), published: false });
      const inactive = await call('POST', 'products', fullKey, { ...productBodyBase(), published: true, active: false });
      for (const r of [pub, draft, inactive]) created.productIds.push(r.json.data.id);

      const filtered = await call('GET', 'products?published=1', readOnlyKey);
      expect(filtered.status).toBe(200);
      const filteredIds = (filtered.json.data as { id: string }[]).map((p) => p.id);
      expect(filteredIds).toContain(pub.json.data.id);
      expect(filteredIds).not.toContain(draft.json.data.id);
      expect(filteredIds).not.toContain(inactive.json.data.id);

      const all = await call('GET', 'products', readOnlyKey);
      const allIds = (all.json.data as { id: string }[]).map((p) => p.id);
      expect(allIds).toEqual(expect.arrayContaining([pub.json.data.id, draft.json.data.id, inactive.json.data.id]));
    });

    it('PATCH /products/:id changes published, photos and badges, and the filter follows', async () => {
      const created1 = await call('POST', 'products', fullKey, { ...productBodyBase(), published: true, badges: ['Old'] });
      const id = created1.json.data.id as string;
      created.productIds.push(id);

      const unpublish = await call('PATCH', `products/${id}`, fullKey, { published: false });
      expect(unpublish.status).toBe(200);
      const hidden = await call('GET', 'products?published=1', readOnlyKey);
      expect((hidden.json.data as { id: string }[]).map((p) => p.id)).not.toContain(id);

      const patched = await call('PATCH', `products/${id}`, fullKey, {
        published: true,
        photos: ['https://cdn.test/new.jpg'],
        badges: ['Neuf'],
        salePriceCents: '250000',
      });
      expect(patched.status).toBe(200);
      const shown = await call('GET', 'products?published=1', readOnlyKey);
      const product = (shown.json.data as { id: string; photos: string[]; badges: string[]; salePriceCents: string }[]).find((p) => p.id === id);
      expect(product).toMatchObject({ photos: ['https://cdn.test/new.jpg'], badges: ['Neuf'], salePriceCents: '250000' });
    });

    it('PATCH /products/:id rejects unknown fields with 400 VALIDATION', async () => {
      const made = await call('POST', 'products', fullKey, productBodyBase());
      created.productIds.push(made.json.data.id);
      const res = await call('PATCH', `products/${made.json.data.id}`, fullKey, { bogus: true });
      expect(res.status).toBe(400);
      expect(res.json.error?.code).toBe('VALIDATION');
    });

    it('POST /products with a key that lacks products:write gets 403', async () => {
      const res = await call('POST', 'products', readOnlyKey, productBodyBase());
      expect(res.status).toBe(403);
    });
  });

  describe('categories', () => {
    it('POST /categories creates a category, PATCH renames it, and a duplicate name gets 409', async () => {
      const made = await call('POST', 'categories', fullKey, { name: 'Électroménager', code: 'ELEC' });
      expect(made.status).toBe(201);
      const id = made.json.data.id as string;
      created.categoryIds.push(id);

      const dup = await call('POST', 'categories', fullKey, { name: 'électroménager' });
      expect(dup.status).toBe(409);
      expect(dup.json.error?.code).toBe('CONFLICT');

      const renamed = await call('PATCH', `categories/${id}`, fullKey, { name: 'Electromenager', code: null });
      expect(renamed.status).toBe(200);

      const list = await call('GET', 'categories', readOnlyKey);
      const row = (list.json.data as { id: string; name: string; code: string | null }[]).find((c) => c.id === id);
      expect(row).toMatchObject({ name: 'Electromenager', code: null });
    });

    it('PATCH /categories/:id rejects unknown fields with 400 VALIDATION', async () => {
      const made = await call('POST', 'categories', fullKey, { name: `Cat ${randomUUID().slice(0, 8)}` });
      created.categoryIds.push(made.json.data.id);
      const res = await call('PATCH', `categories/${made.json.data.id}`, fullKey, { bogus: 1 });
      expect(res.status).toBe(400);
      expect(res.json.error?.code).toBe('VALIDATION');
    });
  });

  describe('finance-settings', () => {
    it('GET returns the defaults when the company has no row', async () => {
      const res = await call('GET', 'finance-settings', settingsReadKey);
      expect(res.status).toBe(200);
      expect(res.json.data).toEqual({
        marginPercentPerYear: '8',
        minMonths: 12,
        maxMonths: 60,
        stepMonths: 12,
        minBasketCents: '4000000',
        maxSalaryRatioPercent: 30,
        installmentMultipliers: null,
      });
    });

    it('PUT merges a partial body over the stored values and the GET reflects it', async () => {
      const res = await call('PUT', 'finance-settings', fullKey, { marginPercentPerYear: '10.5', maxMonths: 36 });
      expect(res.status).toBe(200);
      // The stored numeric(7,4) comes back with its scale; the PUT response must match GET.
      expect(res.json.data).toMatchObject({ marginPercentPerYear: '10.5000', minMonths: 12, maxMonths: 36, stepMonths: 12, minBasketCents: '4000000' });

      const after = await call('GET', 'finance-settings', settingsReadKey);
      expect(after.json.data).toEqual(res.json.data);
    });

    it('PUT with an invalid combination (months not a multiple of the step) gets 400 VALIDATION and changes nothing', async () => {
      const res = await call('PUT', 'finance-settings', fullKey, { minMonths: 13 });
      expect(res.status).toBe(400);
      expect(res.json.error?.code).toBe('VALIDATION');
      const after = await call('GET', 'finance-settings', settingsReadKey);
      expect(after.json.data).toMatchObject({ minMonths: 12, maxMonths: 60 });
    });

    it('PUT rejects a malformed margin and unknown fields with 400 VALIDATION', async () => {
      const badMargin = await call('PUT', 'finance-settings', fullKey, { marginPercentPerYear: 'abc' });
      expect(badMargin.status).toBe(400);
      expect(badMargin.json.error?.code).toBe('VALIDATION');
      const unknown = await call('PUT', 'finance-settings', fullKey, { unknownField: 1 });
      expect(unknown.status).toBe(400);
      expect(unknown.json.error?.code).toBe('VALIDATION');
    });

    it('GET with a key lacking settings:read gets 403; PUT with settings:read only gets 403', async () => {
      expect((await call('GET', 'finance-settings', readOnlyKey)).status).toBe(403);
      expect((await call('PUT', 'finance-settings', settingsReadKey, { maxMonths: 24 })).status).toBe(403);
    });
  });

  describe('quote', () => {
    it('20,800,000 cents over 36 months at 8% gives total 25,792,000 and monthly 716,444', async () => {
      const res = await call('GET', 'quote?cashCents=20800000&months=36', readOnlyKey);
      expect(res.status).toBe(200);
      expect(res.json.data).toEqual({
        cashCents: '20800000',
        totalCents: '25792000',
        monthlyCents: '716444',
        months: 36,
        marginPercent: '8',
      });
    });

    it('uses the stored margin when the company has changed it', async () => {
      await call('PUT', 'finance-settings', fullKey, { marginPercentPerYear: '0' });
      const res = await call('GET', 'quote?cashCents=20800000&months=36', readOnlyKey);
      expect(res.status).toBe(200);
      expect(res.json.data).toMatchObject({ totalCents: '20800000', monthlyCents: '577778' });
    });

    it('a basket below the minimum gets 400 VALIDATION', async () => {
      const res = await call('GET', 'quote?cashCents=3999999&months=36', readOnlyKey);
      expect(res.status).toBe(400);
      expect(res.json.error?.code).toBe('VALIDATION');
    });

    it('a duration outside the allowed list gets 400 VALIDATION', async () => {
      const res = await call('GET', 'quote?cashCents=20800000&months=13', readOnlyKey);
      expect(res.status).toBe(400);
      expect(res.json.error?.code).toBe('VALIDATION');
    });

    it('a key without products:read gets 403, and a missing key gets 401', async () => {
      expect((await call('GET', 'quote?cashCents=20800000&months=36', contactsOnlyKey)).status).toBe(403);
      expect((await call('GET', 'quote?cashCents=20800000&months=36', null)).status).toBe(401);
    });
  });

  describe('instalment table', () => {
    const supplierTable = {
      '12': '0.0975578424',
      '24': '0.0495073667',
      '36': '0.0344774149',
      '48': '0.0271752889',
      '60': '0.0228852796',
    };

    it('PUT stores the table, GET returns it, and the quote uses it', async () => {
      const put = await call('PUT', 'finance-settings', fullKey, { installmentMultipliers: supplierTable });
      expect(put.status).toBe(200);
      expect(put.json.data).toMatchObject({ installmentMultipliers: supplierTable });

      const get = await call('GET', 'finance-settings', settingsReadKey);
      expect(get.json.data).toEqual(put.json.data);

      const quote = await call('GET', 'quote?cashCents=20800000&months=36', readOnlyKey);
      expect(quote.status).toBe(200);
      expect(quote.json.data).toEqual({
        cashCents: '20800000',
        totalCents: '25815600',
        monthlyCents: '717100',
        months: 36,
        marginPercent: '8.0000',
        firstPaymentCents: '717100',
        installmentMultiplier: '0.0344774149',
      });
    });

    it('PUT with a missing duration key gets 400 VALIDATION and changes nothing', async () => {
      const partial: Record<string, string> = { ...supplierTable };
      delete partial['60'];
      const res = await call('PUT', 'finance-settings', fullKey, { installmentMultipliers: partial });
      expect(res.status).toBe(400);
      expect(res.json.error?.code).toBe('VALIDATION');
      const after = await call('GET', 'finance-settings', settingsReadKey);
      expect(after.json.data.installmentMultipliers).toBeNull();
    });

    it('PUT null clears the table and the quote returns to the legacy shape', async () => {
      await call('PUT', 'finance-settings', fullKey, { installmentMultipliers: supplierTable });
      const cleared = await call('PUT', 'finance-settings', fullKey, { installmentMultipliers: null });
      expect(cleared.status).toBe(200);
      expect(cleared.json.data.installmentMultipliers).toBeNull();

      const quote = await call('GET', 'quote?cashCents=20800000&months=36', readOnlyKey);
      expect(quote.json.data).toEqual({
        cashCents: '20800000',
        totalCents: '25792000',
        monthlyCents: '716444',
        months: 36,
        marginPercent: '8.0000',
      });
    });
  });

  describe('leads', () => {
    it('GET /leads/:id returns the lead created by POST /leads', async () => {
      const posted = await call('POST', 'leads', writeOnlyKey, leadPayload);
      expect(posted.status).toBe(201);
      const id = posted.json.data.id as string;
      created.leadIds.push(id);

      const res = await call('GET', `leads/${id}`, fullKey);
      expect(res.status).toBe(200);
      expect(res.json.data).toMatchObject({ id, reference: posted.json.data.reference });
      expect(res.json.data.reference).toMatch(/^LEAD-/);
    });

    it('GET /leads/:id with a key lacking leads:read gets 403, an unknown id gets 404, a non-uuid gets 404', async () => {
      const posted = await call('POST', 'leads', writeOnlyKey, leadPayload);
      created.leadIds.push(posted.json.data.id);
      expect((await call('GET', `leads/${posted.json.data.id}`, writeOnlyKey)).status).toBe(403);
      expect((await call('GET', `leads/${randomUUID()}`, fullKey)).status).toBe(404);
      expect((await call('GET', 'leads/not-a-uuid', fullKey)).status).toBe(404);
    });
  });
});
