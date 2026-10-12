// Database integration tests for early payoff, rescheduling and payment cancellation.
// Gated by TAVIO_W5_DB: they need the migrated dev database and never run in plain unit runs.
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import '@/modules/accounting';
import { getDb } from '@/core/db/client';
import { companies, sequences, users } from '@/core/db/schema';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { partners } from '@/modules/contacts/schema';
import { journalEntries, journalLines } from '@/modules/accounting/schema';
import {
  creditContractAmendments,
  creditContracts,
  creditContractSettings,
  creditInstallments,
  creditPayments,
} from '../schema';
import { settleEarly } from '../service/payoff';
import { recordPayment } from '../service/payments';
import { rescheduleContract } from '../service/reschedule';
import { reversePayment } from '../service/payment-reversal';

loadDevEnv();

const db = getDb();
const createdCompanies: string[] = [];
const PERMS = new Set([
  'credit_sales.contract.read',
  'credit_sales.contract.write',
  'credit_sales.contract.cancel',
  'credit_sales.payment.write',
  'credit_sales.payment.delete',
]);

function addMonths(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** Active contract with a markup, a proportional rebate rule, and the given installments (cents). */
async function activeContract(amounts: bigint[], markupCents: bigint): Promise<{ args: TenantArgs; contractId: string; partnerId: string }> {
  const companyId = randomUUID();
  const userId = randomUUID();
  const partnerId = randomUUID();
  const contractId = randomUUID();
  createdCompanies.push(companyId);
  await db.insert(companies).values({ id: companyId, legalName: 'Payoff SARL', displayName: 'Payoff' });
  await db.insert(users).values({ id: userId, name: 'payoff test', email: `payoff-${userId}@test.invalid` });
  await db.insert(partners).values({
    id: partnerId, companyId, kind: 'individual', isCustomer: true, displayName: 'Client Payoff',
    firstName: 'Client', lastName: 'Payoff', phone: '+213555000222',
  });
  await db.insert(creditContractSettings).values({ companyId, rebateRule: 'proportional' });
  const financed = amounts.reduce((a, b) => a + b, 0n);
  const cash = financed - markupCents;
  await db.insert(creditContracts).values({
    id: contractId, companyId, reference: `CR-PO-${contractId.slice(0, 8)}`, partnerId, state: 'active',
    startDate: addMonths(new Date().toISOString().slice(0, 10), 1), frequency: 'monthly',
    installmentsCount: amounts.length, cashPriceCents: cash, markupRate: '0', markupCents,
    totalCents: cash + markupCents, downPaymentCents: 0n, financedCents: financed,
  });
  const start = addMonths(new Date().toISOString().slice(0, 10), 1);
  await db.insert(creditInstallments).values(
    amounts.map((amountCents, i) => ({ companyId, contractId, seq: i + 1, dueDate: addMonths(start, i), amountCents })),
  );
  return { args: { userId, companyId, perms: PERMS, locale: 'en' }, contractId, partnerId };
}

afterAll(async () => {
  if (createdCompanies.length) {
    await db.delete(sequences).where(inArray(sequences.companyId, createdCompanies));
  }
});

describe.skipIf(!process.env.TAVIO_W5_DB)('early payoff (database)', () => {
  it('closes the contract as settled and the journal entries balance', async () => {
    // Financed 3000 = cash 2000 + markup 1000 (three 1000 instalments, markup 1000 spread evenly).
    const f = await activeContract([100000n, 100000n, 100000n], 100000n);
    const res = await withTenant(f.args, (ctx) => settleEarly(ctx, { contractId: f.contractId, method: 'cash' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.rebateCents > 0n).toBe(true);

    const [contract] = await db.select().from(creditContracts).where(eq(creditContracts.id, f.contractId));
    expect(contract?.state).toBe('settled');
    const rows = await db.select().from(creditInstallments).where(eq(creditInstallments.contractId, f.contractId));
    expect(rows.every((r) => r.paidCents >= r.amountCents)).toBe(true);

    const entries = await db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(and(eq(journalEntries.companyId, f.args.companyId), eq(journalEntries.sourceId, res.value.amendmentId)));
    expect(entries.length).toBeGreaterThan(0);

    // Every posted entry of this company balances: total debit equals total credit.
    const lines = await db
      .select({ debit: journalLines.debitCents, credit: journalLines.creditCents })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
      .where(eq(journalEntries.companyId, f.args.companyId));
    const debit = lines.reduce((s, l) => s + BigInt(l.debit), 0n);
    const credit = lines.reduce((s, l) => s + BigInt(l.credit), 0n);
    expect(debit).toBe(credit);
  });
});

describe.skipIf(!process.env.TAVIO_W5_DB)('rescheduling (database)', () => {
  it('keeps paid instalments and the new schedule sums to balance plus extra markup', async () => {
    const f = await activeContract([100000n, 100000n, 100000n], 0n);
    const paid = await withTenant(f.args, (ctx) =>
      recordPayment(ctx, { contractId: f.contractId, amountCents: 100000n, method: 'cash' }),
    );
    expect(paid.ok).toBe(true);

    const res = await withTenant(f.args, (ctx) =>
      rescheduleContract(ctx, {
        contractId: f.contractId, count: 4, frequency: 'monthly',
        startDate: addMonths(new Date().toISOString().slice(0, 10), 2), extraMarkupRate: '10', reason: 'Client request',
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.balanceCents).toBe(200000n);
    expect(res.value.newBalanceCents).toBe(220000n);

    const live = await db
      .select()
      .from(creditInstallments)
      .where(and(eq(creditInstallments.contractId, f.contractId)));
    const kept = live.filter((r) => r.supersededAt === null && r.paidCents === r.amountCents && r.version === 1);
    expect(kept.length).toBe(1); // the paid first instalment stays
    const fresh = live.filter((r) => r.version === 2 && r.supersededAt === null);
    const sum = fresh.reduce((s, r) => s + r.amountCents, 0n);
    expect(sum).toBe(220000n);

    const [amend] = await db.select().from(creditContractAmendments).where(eq(creditContractAmendments.id, res.value.amendmentId));
    expect(amend?.type).toBe('reschedule');
  });
});

describe.skipIf(!process.env.TAVIO_W5_DB)('payment cancellation (database)', () => {
  it('reverses the allocation so the instalment due is restored', async () => {
    const f = await activeContract([100000n, 100000n], 0n);
    const paid = await withTenant(f.args, (ctx) =>
      recordPayment(ctx, { contractId: f.contractId, amountCents: 60000n, method: 'cash' }),
    );
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;

    const reversed = await withTenant(f.args, (ctx) =>
      reversePayment(ctx, paid.value.paymentId, 'Keyed in twice'),
    );
    expect(reversed.ok).toBe(true);

    const [first] = await db
      .select()
      .from(creditInstallments)
      .where(and(eq(creditInstallments.contractId, f.contractId), eq(creditInstallments.seq, 1)));
    expect(first?.paidCents).toBe(0n);
    const [payment] = await db.select().from(creditPayments).where(eq(creditPayments.id, paid.value.paymentId));
    expect(payment?.state).toBe('reversed');
  });
});
