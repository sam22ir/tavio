import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { getDb } from '@/core/db/client';
import { companies, users } from '@/core/db/schema';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { OWNER_PERMS } from '@/core/perms';
import { products, uoms } from '@/modules/products/schema';
import { stockLocations, stockMoves, stockReservations } from '../schema';
import { createWarehouse } from '../service/warehouses';
import { ensureDefaultWarehouse } from '../service/warehouses';
import { onHandByWarehouseLocation, stockByWarehouse, stockLevelsByWarehouse } from '../service/stock';

loadDevEnv();

const db = getDb();
const createdCompanies: string[] = [];

afterAll(async () => {
  for (const id of createdCompanies) {
    await db.delete(stockReservations).where(eq(stockReservations.companyId, id));
    await db.delete(stockMoves).where(eq(stockMoves.companyId, id));
    await db.delete(stockLocations).where(eq(stockLocations.companyId, id));
  }
});

describe.skipIf(!process.env.TAVIO_W5_DB)('stock per warehouse (database)', () => {
  it('splits on hand and reserved quantities by warehouse and location', async () => {
    const companyId = randomUUID();
    const userId = randomUUID();
    const productId = randomUUID();
    createdCompanies.push(companyId);
    await db.insert(companies).values({ id: companyId, legalName: 'WH Test SARL', displayName: 'WH' });
    await db.insert(users).values({ id: userId, name: 'wh test', email: `wh-${userId}@test.invalid` });
    const [unitRow] = await db.select({ id: uoms.id }).from(uoms).where(eq(uoms.code, 'unit')).limit(1);
    if (!unitRow) throw new Error('seeded uom "unit" missing: run scripts/seed-global.ts');
    await db.insert(products).values({
      id: productId,
      companyId,
      name: 'Split',
      kind: 'goods',
      trackStock: true,
      uomId: unitRow.id,
      salePriceCents: BigInt(0),
      costCents: BigInt(0),
    });
    const args: TenantArgs = { userId, companyId, perms: OWNER_PERMS, locale: 'en' };

    const first = await withTenant(args, (ctx) => ensureDefaultWarehouse(ctx));
    const second = await withTenant(args, (ctx) => createWarehouse(ctx, { code: 'W2', name: 'Second' }));
    if (!second.ok) throw new Error(second.error.code);
    const secondId = second.value.warehouseId;
    const [secondInternal] = await db
      .select({ id: stockLocations.id })
      .from(stockLocations)
      .where(and(eq(stockLocations.companyId, companyId), eq(stockLocations.warehouseId, secondId), eq(stockLocations.type, 'internal')))
      .limit(1);
    if (!secondInternal) throw new Error('second warehouse has no internal location');

    const now = new Date();
    await db.insert(stockMoves).values([
      { companyId, reference: 'IN-1', productId, quantity: '10', fromLocationId: first.supplierLocationId, toLocationId: first.internalLocationId, state: 'done', doneAt: now },
      { companyId, reference: 'IN-2', productId, quantity: '4', fromLocationId: first.supplierLocationId, toLocationId: secondInternal.id, state: 'done', doneAt: now },
    ]);
    await db.insert(stockReservations).values({
      companyId,
      productId,
      locationId: first.internalLocationId,
      quantity: '3',
      sourceEntity: 'test.order',
      sourceId: randomUUID(),
      state: 'active',
    });

    const rows = await withTenant(args, (ctx) => stockByWarehouse(ctx, productId));
    if (!rows.ok) throw new Error(rows.error.code);
    const main = rows.value.find((r) => r.warehouseId === first.warehouseId);
    const other = rows.value.find((r) => r.warehouseId === secondId);
    expect(main).toMatchObject({ onHand: '10.000', reserved: '3.000', available: '7.000' });
    expect(other).toMatchObject({ onHand: '4.000', reserved: '0.000', available: '4.000' });

    const levels = await withTenant(args, (ctx) => stockLevelsByWarehouse(ctx, secondId));
    if (!levels.ok) throw new Error(levels.error.code);
    expect(levels.value).toEqual([expect.objectContaining({ productId, onHand: '4.000' })]);

    const byLocation = await withTenant(args, (ctx) => onHandByWarehouseLocation(ctx, first.warehouseId));
    if (!byLocation.ok) throw new Error(byLocation.error.code);
    expect(byLocation.value.reduce((a, r) => a + Number(r.onHand), 0)).toBeCloseTo(10);
  });
});
