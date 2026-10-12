import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { getDb } from '@/core/db/client';
import { companies, users } from '@/core/db/schema';
import { products, uoms } from '@/modules/products/schema';
import { posOrderLines } from '../schema';
import { stockMoves } from '@/modules/inventory/schema';
import { journalEntries } from '@/modules/accounting/schema';
import '@/modules/inventory/events';
import '@/modules/accounting/events';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import { openSession, closeSession, sessionReport } from '../service/sessions';
import { createPaidOrder } from '../service/orders';
import { refundOrder } from '../service/refunds';

// Runs once the integrator has migrated the POS tables (TAVIO_W5_DB set).
loadDevEnv();

const db = getDb();
const userId = randomUUID();
const companyA = randomUUID();
const PERMS = new Set(['pos.session.read', 'pos.session.write', 'pos.order.read', 'pos.order.post', 'pos.order.refund']);

const argsFor = (): TenantArgs => ({ userId, companyId: companyA, perms: PERMS, locale: 'en' });

describe.skipIf(!process.env.TAVIO_W5_DB)('pos service (integration)', () => {
  beforeAll(async () => {
    await db.insert(users).values({ id: userId, name: 'POS test', email: `pos-${userId}@test.invalid` });
    await db.insert(companies).values({ id: companyA, legalName: 'POS A', displayName: 'POS A' });
  });

  afterAll(async () => {
    try {
      await db.delete(companies).where(eq(companies.id, companyA));
      await db.delete(users).where(eq(users.id, userId));
    } catch {
      // Audit rows reference the company, so cleanup can be refused. The rows keep random uuids.
    }
  });

  it('opens a session, then refuses a second open session for the company', async () => {
    const first = await withTenant(argsFor(), (ctx) => openSession(ctx, { openingCash: '5000' }));
    expect(first.ok).toBe(true);
    const second = await withTenant(argsFor(), (ctx) => openSession(ctx, { openingCash: '0' }));
    expect(second).toMatchObject({ ok: false, error: { code: 'STATE' } });
    // Close it so the later tests can open their own session for this company.
    if (first.ok) {
      await withTenant(argsFor(), (ctx) => closeSession(ctx, { sessionId: first.value.sessionId, closingCash: '5000' }));
    }
  });

  it('closes with expected cash = opening + cash sales and reports the difference', async () => {
    const opened = await withTenant(argsFor(), (ctx) => openSession(ctx, { openingCash: '1000' }));
    if (!opened.ok) throw new Error('open failed');
    const sessionId = opened.value.sessionId;

    const report = await withTenant(argsFor(), (ctx) =>
      closeSession(ctx, { sessionId, closingCash: '1000' }),
    );
    expect(report.ok).toBe(true);
    if (report.ok) {
      expect(report.value.expectedCashCents).toBe(BigInt(100000));
      expect(report.value.differenceCents).toBe(BigInt(0));
    }
  });

  it('refuses a sale on a closed session with STATE', async () => {
    const opened = await withTenant(argsFor(), (ctx) => openSession(ctx, { openingCash: '0' }));
    if (!opened.ok) throw new Error('open failed');
    const sessionId = opened.value.sessionId;
    await withTenant(argsFor(), (ctx) => closeSession(ctx, { sessionId, closingCash: '0' }));

    const sale = await withTenant(argsFor(), (ctx) =>
      createPaidOrder(ctx, { sessionId, method: 'cash', lines: [{ productId: randomUUID(), quantity: '1' }] }),
    );
    expect(sale).toMatchObject({ ok: false, error: { code: 'STATE' } });
  });

  it('report on an open session has no closing figures', async () => {
    const opened = await withTenant(argsFor(), (ctx) => openSession(ctx, { openingCash: '0' }));
    if (!opened.ok) throw new Error('open failed');
    const report = await withTenant(argsFor(), (ctx) => sessionReport(ctx, opened.value.sessionId));
    expect(report.ok && report.value.closingCashCents).toBeNull();
  });

  it('sells 2, returns 1: stock comes back by 1 and the refund entry is posted', async () => {
    const [unit] = await db.select({ id: uoms.id }).from(uoms).where(eq(uoms.code, 'unit')).limit(1);
    if (!unit) throw new Error('seeded uom "unit" missing: run scripts/seed-global.ts');
    const productId = randomUUID();
    await db.insert(products).values({
      id: productId,
      companyId: companyA,
      name: 'POS refund widget',
      kind: 'goods',
      trackStock: true,
      uomId: unit.id,
      salePriceCents: BigInt(100000),
      costCents: BigInt(50000),
    });
    const opened = await withTenant(argsFor(), (ctx) => openSession(ctx, { openingCash: '0' }));
    if (!opened.ok) throw new Error('open failed');
    const sessionId = opened.value.sessionId;

    const sale = await withTenant(argsFor(), (ctx) =>
      createPaidOrder(ctx, { sessionId, method: 'cash', lines: [{ productId, quantity: '2' }] }),
    );
    if (!sale.ok) throw new Error('sale failed');
    const lines = await db
      .select({ id: posOrderLines.id })
      .from(posOrderLines)
      .where(eq(posOrderLines.orderId, sale.value.orderId));
    const [line] = lines;
    if (!line) throw new Error('sale line missing');

    const refund = await withTenant(argsFor(), (ctx) =>
      refundOrder(ctx, { orderId: sale.value.orderId, lines: [{ lineId: line.id, quantity: '1' }] }),
    );
    expect(refund.ok).toBe(true);
    if (!refund.ok) return;

    // The sale posted a move of 2 to the customer, and the return posted a move of 1 back in, both sourced on the sale.
    const moves = await db
      .select({ quantity: stockMoves.quantity })
      .from(stockMoves)
      .where(and(eq(stockMoves.companyId, companyA), eq(stockMoves.productId, productId), eq(stockMoves.sourceId, sale.value.orderId)));
    const quantities = moves.map((m) => Number(m.quantity)).sort();
    expect(quantities).toEqual([1, 2]);

    const entries = await db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(and(eq(journalEntries.companyId, companyA), eq(journalEntries.sourceId, refund.value.refundOrderId)));
    expect(entries.length).toBeGreaterThan(0);

    await withTenant(argsFor(), (ctx) => closeSession(ctx, { sessionId, closingCash: '0', reason: 'test' }));
  });
});
