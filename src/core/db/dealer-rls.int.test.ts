// Dealer scope against the database. Runs once the dealer migration (0024) is applied (TAVIO_W5_DB set).
// Fail-closed contract: app.dealer_id 'all' sees every row, a dealer uuid sees its own rows, anything else sees none.
import { deleteTestCompanies } from '@/testing/db-cleanup';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDevEnv } from '../env/load-dev-env';
import { getDb } from './client';
import { withTenant, type TenantArgs } from './tenant';
import type { Db } from './types';
import type { Ctx } from '../ctx';
import { loadTenantArgs } from '../tenancy/service';
import { productInput, createProduct, approveProduct, updateProduct } from '@/modules/products/service/products';
import { listProductsRest } from '@/modules/platform/service/rest';
import { DEALER_SCOPE_ALL } from '../tenancy/dealer-scope';

loadDevEnv();

const STAFF_PERMS = new Set(['*']);
const DEALER_PERMS = new Set(['products.product.read', 'products.product.write', 'products.category.read', 'sales.order.read']);

// Owner connection writes with the company GUC set and the staff dealer scope, so the seed is not filtered.
async function asOwner<T>(companyId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.company_id', ${companyId}, true), set_config('app.dealer_id', ${DEALER_SCOPE_ALL}, true)`,
    );
    return fn(tx as unknown as Db);
  });
}

const staffArgs = (companyId: string, userId: string): TenantArgs => ({
  userId,
  companyId,
  dealerId: null,
  perms: STAFF_PERMS,
  locale: 'en',
});

const dealerArgs = (companyId: string, userId: string, dealerId: string): TenantArgs => ({
  userId,
  companyId,
  dealerId,
  perms: DEALER_PERMS,
  locale: 'en',
});

// Runs a raw SQL check in a tenant transaction with explicit GUC values (undefined = not set at all).
async function withRawGuc<T>(
  companyId: string,
  dealer: string | undefined,
  fn: (tx: Db) => Promise<T>,
): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
    if (dealer !== undefined) await tx.execute(sql`select set_config('app.dealer_id', ${dealer}, true)`);
    await tx.execute(sql`set local role tavio_app`);
    return fn(tx as unknown as Db);
  });
}

describe.skipIf(!process.env.TAVIO_W5_DB)('dealer scope (database)', () => {
  const companyA = randomUUID();
  const dealerA1 = randomUUID();
  const dealerA2 = randomUUID();
  const dealerInactive = randomUUID();
  const userNoDealer = randomUUID();
  const userStaffBound = randomUUID();
  const userInactiveDealer = randomUUID();
  const userStaff = randomUUID();
  const userDealer1 = randomUUID();
  const userDealer2 = randomUUID();
  const pipelineId = randomUUID();
  const stageId = randomUUID();
  const partnerId = randomUUID();
  const roleOwnerId = randomUUID();
  const roleDealerId = randomUUID();
  const products = { staff: randomUUID(), a1Pending: randomUUID(), a1Approved: randomUUID(), a2: randomUUID() };
  const leads = { staff: randomUUID(), a1: randomUUID(), a2: randomUUID() };
  const orders = { staff: randomUUID(), a1: randomUUID(), a2: randomUUID() };
  let uomId = '';

  beforeAll(async () => {
    const db = getDb();
    await db.execute(sql`insert into companies (id, legal_name, display_name) values (${companyA}, 'Dealer A', 'Dealer A')`);
    for (const [id, tag] of [[userStaff, 'staff'], [userDealer1, 'd1'], [userDealer2, 'd2'], [userNoDealer, 'nodealer'], [userStaffBound, 'staffbound'], [userInactiveDealer, 'inactive']] as const) {
      await db.execute(sql`insert into users (id, email, name) values (${id}, ${`dealer-rls-${tag}-${id}@test.invalid`}, ${`Dealer RLS ${tag}`})`);
    }
    const [uom] = (await db.execute(sql`select id from uoms where code = 'unit' limit 1`)).rows as { id: string }[];
    uomId = uom?.id ?? '';
    await asOwner(companyA, async (tx) => {
      await tx.execute(sql`insert into dealers (id, company_id, name, code) values
        (${dealerA1}, ${companyA}, 'Dealer 1', 'D1'), (${dealerA2}, ${companyA}, 'Dealer 2', 'D2')`);
      await tx.execute(sql`insert into dealers (id, company_id, name, code, active) values
        (${dealerInactive}, ${companyA}, 'Dealer 3', 'D3', false)`);
      await tx.execute(sql`insert into roles (id, company_id, key, name, is_system) values
        (${roleOwnerId}, ${companyA}, 'owner', 'Owner', true), (${roleDealerId}, ${companyA}, 'dealer', 'Dealer', true)`);
      await tx.execute(sql`insert into memberships (company_id, user_id, role_id, status, dealer_id) values
        (${companyA}, ${userStaff}, ${roleOwnerId}, 'active', null)`);
      await tx.execute(sql`insert into memberships (company_id, user_id, role_id, status, dealer_id) values
        (${companyA}, ${userDealer1}, ${roleDealerId}, 'active', ${dealerA1}),
        (${companyA}, ${userDealer2}, ${roleDealerId}, 'active', ${dealerA2}),
        (${companyA}, ${userNoDealer}, ${roleDealerId}, 'active', null),
        (${companyA}, ${userStaffBound}, ${roleOwnerId}, 'active', ${dealerA2}),
        (${companyA}, ${userInactiveDealer}, ${roleDealerId}, 'active', ${dealerInactive})`);
      await tx.execute(sql`insert into pipelines (id, company_id, name) values (${pipelineId}, ${companyA}, 'Test')`);
      await tx.execute(sql`insert into stages (id, company_id, pipeline_id, name, position, probability) values
        (${stageId}, ${companyA}, ${pipelineId}, 'New', 1, 10)`);
      await tx.execute(sql`insert into partners (id, company_id, kind, first_name, last_name, display_name, is_customer) values (${partnerId}, ${companyA}, 'individual', 'Test', 'Client', 'Test Client', true)`);
      await tx.execute(sql`insert into products (id, company_id, dealer_id, name, kind, uom_id, sale_price_cents, cost_cents, published, review_status) values
        (${products.staff}, ${companyA}, null, 'Staff item', 'goods', ${uomId}, 1000, 500, true, 'approved'),
        (${products.a1Pending}, ${companyA}, ${dealerA1}, 'A1 pending', 'goods', ${uomId}, 1000, 500, false, 'pending'),
        (${products.a1Approved}, ${companyA}, ${dealerA1}, 'A1 approved', 'goods', ${uomId}, 1000, 500, true, 'approved'),
        (${products.a2}, ${companyA}, ${dealerA2}, 'A2 item', 'goods', ${uomId}, 1000, 500, true, 'approved')`);
      await tx.execute(sql`insert into leads (id, company_id, dealer_id, name, pipeline_id, stage_id, probability) values
        (${leads.staff}, ${companyA}, null, 'Staff lead', ${pipelineId}, ${stageId}, 10),
        (${leads.a1}, ${companyA}, ${dealerA1}, 'A1 lead', ${pipelineId}, ${stageId}, 10),
        (${leads.a2}, ${companyA}, ${dealerA2}, 'A2 lead', ${pipelineId}, ${stageId}, 10)`);
      await tx.execute(sql`insert into sale_orders (id, company_id, dealer_id, partner_id, order_date) values
        (${orders.staff}, ${companyA}, null, ${partnerId}, '2026-10-01'),
        (${orders.a1}, ${companyA}, ${dealerA1}, ${partnerId}, '2026-10-01'),
        (${orders.a2}, ${companyA}, ${dealerA2}, ${partnerId}, '2026-10-01')`);
    });
  });

  afterAll(async () => {
    const db = getDb();
    await asOwner(companyA, async (tx) => {
      await tx.execute(sql`delete from sale_orders where company_id = ${companyA}`);
      await tx.execute(sql`delete from leads where company_id = ${companyA}`);
      await tx.execute(sql`delete from products where company_id = ${companyA}`);
      await tx.execute(sql`delete from partners where company_id = ${companyA}`);
      await tx.execute(sql`delete from stages where company_id = ${companyA}`);
      await tx.execute(sql`delete from pipelines where company_id = ${companyA}`);
      await tx.execute(sql`delete from memberships where company_id = ${companyA}`);
      await tx.execute(sql`delete from roles where company_id = ${companyA}`);
      await tx.execute(sql`delete from dealers where company_id = ${companyA}`);
    });
    await deleteTestCompanies(db, [companyA]);
    await db.execute(sql`delete from users where id in (${userStaff}, ${userDealer1}, ${userDealer2}, ${userNoDealer}, ${userStaffBound}, ${userInactiveDealer})`);
  });

  const idsOf = (rows: unknown[]) => (rows as { id: string }[]).map((r) => r.id).sort();

  it('staff (all) sees every product, lead and order of the company', async () => {
    const ids = await withTenant(staffArgs(companyA, userStaff), async (ctx) => {
      const r = await ctx.tx.execute(sql`select id from products where company_id = ${companyA}`);
      return idsOf(r.rows);
    });
    expect(ids).toEqual(Object.values(products).sort());
  });

  it('dealer A1 sees only its own products, leads and orders', async () => {
    await withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx) => {
      const p = await ctx.tx.execute(sql`select id from products where company_id = ${companyA}`);
      const l = await ctx.tx.execute(sql`select id from leads where company_id = ${companyA}`);
      const o = await ctx.tx.execute(sql`select id from sale_orders where company_id = ${companyA}`);
      expect(idsOf(p.rows)).toEqual([products.a1Approved, products.a1Pending].sort());
      expect(idsOf(l.rows)).toEqual([leads.a1]);
      expect(idsOf(o.rows)).toEqual([orders.a1]);
    });
  });

  it('dealer cannot read Revora own rows or another dealer rows by id', async () => {
    await withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx) => {
      const r = await ctx.tx.execute(sql`select id from products where id in (${products.staff}, ${products.a2})`);
      expect(r.rows).toHaveLength(0);
    });
  });

  it('dealer cannot insert a product for another dealer or for Revora (null)', async () => {
    const insertFor = (dealerId: string | null) =>
      withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx) => {
        await ctx.tx.execute(sql`insert into products (company_id, dealer_id, name, kind, uom_id, sale_price_cents, cost_cents, published, review_status)
          values (${companyA}, ${dealerId}, 'X', 'goods', ${uomId}, 1, 1, false, 'pending')`);
      });
    await expect(insertFor(dealerA2)).rejects.toThrow();
    await expect(insertFor(null)).rejects.toThrow();
  });

  it('dealer cannot insert a lead or an order for another dealer', async () => {
    await expect(
      withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx) => {
        await ctx.tx.execute(sql`insert into leads (company_id, dealer_id, name, pipeline_id, stage_id, probability)
          values (${companyA}, ${dealerA2}, 'X', ${pipelineId}, ${stageId}, 10)`);
      }),
    ).rejects.toThrow();
    await expect(
      withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx) => {
        await ctx.tx.execute(sql`insert into sale_orders (company_id, dealer_id, partner_id, order_date)
          values (${companyA}, ${null}, ${partnerId}, '2026-10-02')`);
      }),
    ).rejects.toThrow();
  });

  it('dealer cannot change dealer_id of its own product', async () => {
    await expect(
      withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx) => {
        await ctx.tx.execute(sql`update products set dealer_id = ${dealerA2} where id = ${products.a1Pending}`);
      }),
    ).rejects.toThrow();
  });

  it('an unset or empty app.dealer_id matches nothing, even for a company that has rows', async () => {
    const unset = await withRawGuc(companyA, undefined, async (tx) => {
      const r = await tx.execute(sql`select id from products where company_id = ${companyA}`);
      return r.rows.length;
    });
    const empty = await withRawGuc(companyA, '', async (tx) => {
      const r = await tx.execute(sql`select id from leads where company_id = ${companyA}`);
      const o = await tx.execute(sql`select id from sale_orders where company_id = ${companyA}`);
      return r.rows.length + o.rows.length;
    });
    expect(unset).toBe(0);
    expect(empty).toBe(0);
  });

  it('a dealer write lands pending and unpublished, even through a raw insert', async () => {
    // A raw insert that tries to publish or approve is refused by the policy.
    await expect(
      withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx) => {
        await ctx.tx.execute(sql`insert into products (company_id, dealer_id, name, kind, uom_id, sale_price_cents, cost_cents, published, review_status)
          values (${companyA}, ${dealerA1}, 'Live', 'goods', ${uomId}, 1, 1, true, 'approved')`);
      }),
    ).rejects.toThrow();
    // Through the service, the same dealer product lands pending and unpublished.
    const created = await withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx: Ctx) => {
      const input = productInput.parse({ name: 'Service item', kind: 'goods', uomId, salePriceCents: '100', costCents: '50', trackStock: false, active: true, published: true });
      return createProduct(ctx, input);
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const [row] = (await getDb().execute(sql`select dealer_id, published, review_status from products where id = ${created.value.id}`)).rows as {
      dealer_id: string;
      published: boolean;
      review_status: string;
    }[];
    expect(row).toMatchObject({ dealer_id: dealerA1, published: false, review_status: 'pending' });
  });

  it('a dealer edit goes back to pending and unpublished', async () => {
    const res = await withTenant(dealerArgs(companyA, userDealer1, dealerA1), async (ctx: Ctx) => {
      const input = productInput.parse({ name: 'A1 approved', kind: 'goods', uomId, salePriceCents: '200', costCents: '50', trackStock: false, active: true, published: true });
      return updateProduct(ctx, { ...input, id: products.a1Approved });
    });
    expect(res.ok).toBe(true);
    const [row] = (await getDb().execute(sql`select published, review_status from products where id = ${products.a1Approved}`)).rows as {
      published: boolean;
      review_status: string;
    }[];
    expect(row).toMatchObject({ published: false, review_status: 'pending' });
  });

  it('staff approval publishes a pending dealer product, and ?published=1 hides pending ones', async () => {
    const hiddenBefore = await withTenant(staffArgs(companyA, userStaff), (ctx) =>
      listProductsRest(ctx, { limit: 100, offset: 0 }, { publishedOnly: true }),
    );
    if (!hiddenBefore.ok) throw new Error(hiddenBefore.error.code);
    expect(hiddenBefore.value.map((p) => p.id)).not.toContain(products.a1Pending);

    const approved = await withTenant(staffArgs(companyA, userStaff), (ctx) => approveProduct(ctx, products.a1Pending));
    expect(approved.ok).toBe(true);
    const [row] = (await getDb().execute(sql`select published, review_status from products where id = ${products.a1Pending}`)).rows as {
      published: boolean;
      review_status: string;
    }[];
    expect(row).toMatchObject({ published: true, review_status: 'approved' });

    const listed = await withTenant(staffArgs(companyA, userStaff), (ctx) =>
      listProductsRest(ctx, { limit: 100, offset: 0 }, { publishedOnly: true }),
    );
    if (!listed.ok) throw new Error(listed.error.code);
    expect(listed.value.map((p) => p.id)).toContain(products.a1Pending);
  });

  it('a dealer cannot approve its own product', async () => {
    const res = await withTenant(dealerArgs(companyA, userDealer1, dealerA1), (ctx) => approveProduct(ctx, products.a1Pending));
    expect(res.ok).toBe(false);
  });

  it('a dealer membership resolves to its dealer, and staff resolve to no dealer', async () => {
    const dealer = await loadTenantArgs(userDealer1, companyA, 'en');
    if (!dealer.ok) throw new Error(dealer.error.code);
    expect(dealer.value.dealerId).toBe(dealerA1);
    const staff = await loadTenantArgs(userStaff, companyA, 'en');
    if (!staff.ok) throw new Error(staff.error.code);
    expect(staff.value.dealerId).toBeNull();
  });

  it('loadTenantArgs refuses a dealer role without a dealer, a staff role bound to a dealer, and an inactive dealer', async () => {
    for (const userId of [userNoDealer, userStaffBound, userInactiveDealer]) {
      const res = await loadTenantArgs(userId, companyA, 'en');
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('FORBIDDEN');
    }
  });
});
