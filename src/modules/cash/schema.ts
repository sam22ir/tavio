import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companies, dealers } from '@/core/db/schema';

// Revora Cash (docs/cash-api-contract.md). Money is bigint cents. Balances are never stored: they are computed from these rows.
// Tables with dealer_id get the fail-closed dealer RLS policy in migration 0027; the others are company-only.

const commonColumns = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by'),
});

/** One expected payment for one order. Moves expected -> assigned -> collected -> remitted (COD), or expected -> received (transfer). */
export const cashCollections = pgTable(
  'cash_collections',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    // Gap-free per company, CSH-YYYY-NNNNN (core/sequences).
    reference: text('reference').notNull(),
    method: text('method').notNull(),
    state: text('state').notNull().default('expected'),
    expectedCents: bigint('expected_cents', { mode: 'bigint' }).notNull(),
    // Set on collect (COD, equals expected) or receive (transfer, the received amount). Every balance sum reads this column.
    collectedCents: bigint('collected_cents', { mode: 'bigint' }),
    // Null = Revora's own sale: no split is ever written.
    dealerId: uuid('dealer_id'),
    orderId: uuid('order_id'),
    orderRef: text('order_ref').notNull(),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone'),
    customerAddress: text('customer_address'),
    wilaya: text('wilaya'),
    courierUserId: uuid('courier_user_id'),
    assignedAt: timestamp('assigned_at', { withTimezone: true }),
    collectedAt: timestamp('collected_at', { withTimezone: true }),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    bankRef: text('bank_ref'),
    // Received minus expected, transfers only. Positive or negative.
    differenceCents: bigint('difference_cents', { mode: 'bigint' }),
    needsReview: boolean('needs_review').notNull().default(false),
    remittanceId: uuid('remittance_id'),
    failureReason: text('failure_reason'),
    note: text('note'),
    idempotencyKey: text('idempotency_key'),
  },
  (t) => [
    foreignKey({
      name: 'cash_collections_company_id_dealer_id_dealers_fk',
      columns: [t.companyId, t.dealerId],
      foreignColumns: [dealers.companyId, dealers.id],
    }),
    foreignKey({
      name: 'cash_collections_company_id_remittance_id_fk',
      columns: [t.companyId, t.remittanceId],
      foreignColumns: [cashRemittances.companyId, cashRemittances.id],
    }),
    uniqueIndex('cash_collections_company_id_reference_key').on(t.companyId, t.reference),
    uniqueIndex('cash_collections_company_id_id_key').on(t.companyId, t.id),
    uniqueIndex('cash_collections_company_id_idempotency_key')
      .on(t.companyId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    index('cash_collections_company_id_state_idx').on(t.companyId, t.state),
    index('cash_collections_company_id_dealer_id_idx').on(t.companyId, t.dealerId),
    index('cash_collections_company_id_courier_user_id_idx').on(t.companyId, t.courierUserId),
    check('cash_collections_method_check', sql`${t.method} in ('cod', 'transfer')`),
    check(
      'cash_collections_state_check',
      sql`${t.state} in ('expected', 'assigned', 'collected', 'remitted', 'received', 'failed', 'cancelled')`,
    ),
    check('cash_collections_expected_check', sql`${t.expectedCents} > 0`),
    check('cash_collections_collected_check', sql`${t.collectedCents} is null or ${t.collectedCents} > 0`),
    check(
      'cash_collections_collected_state_check',
      sql`${t.state} not in ('collected', 'remitted', 'received') or ${t.collectedCents} is not null`,
    ),
  ],
);

/** The dealer's split of one collection, written at collect (COD) or receive (transfer). Never edited. */
export const cashSplits = pgTable(
  'cash_splits',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    collectionId: uuid('collection_id').notNull(),
    dealerId: uuid('dealer_id').notNull(),
    // Copied from dealers.commission_bps at split time.
    commissionBpsUsed: integer('commission_bps_used').notNull(),
    commissionCents: bigint('commission_cents', { mode: 'bigint' }).notNull(),
    payableCents: bigint('payable_cents', { mode: 'bigint' }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'cash_splits_company_id_collection_id_fk',
      columns: [t.companyId, t.collectionId],
      foreignColumns: [cashCollections.companyId, cashCollections.id],
    }),
    foreignKey({
      name: 'cash_splits_company_id_dealer_id_dealers_fk',
      columns: [t.companyId, t.dealerId],
      foreignColumns: [dealers.companyId, dealers.id],
    }),
    uniqueIndex('cash_splits_collection_id_key').on(t.collectionId),
    index('cash_splits_company_id_dealer_id_idx').on(t.companyId, t.dealerId),
    check('cash_splits_bps_check', sql`${t.commissionBpsUsed} between 0 and 10000`),
    check('cash_splits_commission_check', sql`${t.commissionCents} >= 0`),
    check('cash_splits_payable_check', sql`${t.payableCents} >= 0`),
  ],
);

/** One courier hand-over to the cash desk. Empty collection list = settlement of an earlier shortage. */
export const cashRemittances = pgTable(
  'cash_remittances',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    courierUserId: uuid('courier_user_id').notNull(),
    // Sum of the collected amounts listed (0 for a settlement).
    declaredCents: bigint('declared_cents', { mode: 'bigint' }).notNull(),
    countedCents: bigint('counted_cents', { mode: 'bigint' }).notNull(),
    // declared - counted. Positive = the courier is short (owes), negative = overage.
    discrepancyCents: bigint('discrepancy_cents', { mode: 'bigint' }).notNull(),
    discrepancyNote: text('discrepancy_note'),
    confirmedBy: uuid('confirmed_by').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow(),
    idempotencyKey: text('idempotency_key'),
  },
  (t) => [
    uniqueIndex('cash_remittances_company_id_id_key').on(t.companyId, t.id),
    uniqueIndex('cash_remittances_company_id_idempotency_key')
      .on(t.companyId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    index('cash_remittances_company_id_courier_user_id_idx').on(t.companyId, t.courierUserId),
    check('cash_remittances_declared_check', sql`${t.declaredCents} >= 0`),
    check('cash_remittances_counted_check', sql`${t.countedCents} >= 0`),
    check(
      'cash_remittances_discrepancy_check',
      sql`${t.discrepancyCents} = ${t.declaredCents} - ${t.countedCents}`,
    ),
  ],
);

/** Cash taken from the cash desk to the bank. Reversal is a state change on the row. */
export const cashDeposits = pgTable(
  'cash_deposits',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    amountCents: bigint('amount_cents', { mode: 'bigint' }).notNull(),
    bankRef: text('bank_ref'),
    depositedAt: timestamp('deposited_at', { withTimezone: true }).notNull().defaultNow(),
    depositedBy: uuid('deposited_by').notNull(),
    state: text('state').notNull().default('posted'),
    reversedBy: uuid('reversed_by'),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    reverseReason: text('reverse_reason'),
    idempotencyKey: text('idempotency_key'),
  },
  (t) => [
    uniqueIndex('cash_deposits_company_id_idempotency_key')
      .on(t.companyId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    check('cash_deposits_amount_check', sql`${t.amountCents} > 0`),
    check('cash_deposits_state_check', sql`${t.state} in ('posted', 'reversed')`),
    check(
      'cash_deposits_reversal_check',
      sql`${t.state} = 'posted' or (${t.reversedBy} is not null and ${t.reversedAt} is not null and ${t.reverseReason} is not null)`,
    ),
  ],
);

/** A payment to a dealer. Reversal is a state change on the row. */
export const cashPayouts = pgTable(
  'cash_payouts',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    dealerId: uuid('dealer_id').notNull(),
    amountCents: bigint('amount_cents', { mode: 'bigint' }).notNull(),
    method: text('method').notNull(),
    reference: text('reference'),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
    paidBy: uuid('paid_by').notNull(),
    state: text('state').notNull().default('posted'),
    reversedBy: uuid('reversed_by'),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    reverseReason: text('reverse_reason'),
    idempotencyKey: text('idempotency_key'),
  },
  (t) => [
    foreignKey({
      name: 'cash_payouts_company_id_dealer_id_dealers_fk',
      columns: [t.companyId, t.dealerId],
      foreignColumns: [dealers.companyId, dealers.id],
    }),
    uniqueIndex('cash_payouts_company_id_idempotency_key')
      .on(t.companyId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    index('cash_payouts_company_id_dealer_id_idx').on(t.companyId, t.dealerId),
    check('cash_payouts_amount_check', sql`${t.amountCents} > 0`),
    check('cash_payouts_method_check', sql`${t.method} in ('cash', 'bank')`),
    check('cash_payouts_state_check', sql`${t.state} in ('posted', 'reversed')`),
    check(
      'cash_payouts_reversal_check',
      sql`${t.state} = 'posted' or (${t.reversedBy} is not null and ${t.reversedAt} is not null and ${t.reverseReason} is not null)`,
    ),
  ],
);

export type CashCollection = typeof cashCollections.$inferSelect;
export type CashSplit = typeof cashSplits.$inferSelect;
export type CashRemittance = typeof cashRemittances.$inferSelect;
export type CashDeposit = typeof cashDeposits.$inferSelect;
export type CashPayout = typeof cashPayouts.$inferSelect;
