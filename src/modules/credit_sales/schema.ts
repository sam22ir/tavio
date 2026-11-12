import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companies } from '@/core/db/schema/tenancy';

// Credit sales tables (DATA_MODEL.md sections 4.1 to 4.8).
// Cross-module FKs (partners, products, uoms, taxes, leads, files, users) are
// comments only: the integrator adds them. Money is bigint centimes.

const commonColumns = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  // references users.id (FK added by integrator)
  createdBy: uuid('created_by'),
});

// 4.1 contracts
export const creditContracts = pgTable(
  'contracts',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    reference: text('reference').notNull(),
    // FK → partners.id (added by integrator)
    partnerId: uuid('partner_id').notNull(),
    // FK → leads.id (added by integrator)
    leadId: uuid('lead_id'),
    state: text('state').notNull().default('draft'),
    // FK → users.id (added by integrator)
    salespersonId: uuid('salesperson_id'),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    frequency: text('frequency').notNull(),
    installmentsCount: integer('installments_count').notNull(),
    cashPriceCents: bigint('cash_price_cents', { mode: 'bigint' }).notNull(),
    markupRate: numeric('markup_rate', { precision: 7, scale: 4 }).notNull().default('0'),
    markupCents: bigint('markup_cents', { mode: 'bigint' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'bigint' }).notNull(),
    downPaymentCents: bigint('down_payment_cents', { mode: 'bigint' }).notNull(),
    financedCents: bigint('financed_cents', { mode: 'bigint' }).notNull(),
    downPaymentPaidCents: bigint('down_payment_paid_cents', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    defaultedAt: timestamp('defaulted_at', { withTimezone: true }),
    notes: text('notes'),
    // FK → files.id (added by integrator)
    pdfFileId: uuid('pdf_file_id'),
    // Back office handoff. FK → users.id (added by integrator)
    boOwnerId: uuid('bo_owner_id'),
    sentToBoAt: timestamp('sent_to_bo_at', { withTimezone: true }),
    receivedByBoAt: timestamp('received_by_bo_at', { withTimezone: true }),
    // Decision. FK → users.id (added by integrator)
    decisionReason: text('decision_reason'),
    nextAction: text('next_action'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    // Central risk and bank
    centralRiskCheckedAt: timestamp('central_risk_checked_at', { withTimezone: true }),
    centralRiskResult: text('central_risk_result'),
    bankName: text('bank_name'),
    bankReference: text('bank_reference'),
    bankNotifiedAt: timestamp('bank_notified_at', { withTimezone: true }),
  },
  (t) => [
    index('credit_sales_contracts_company_state_idx').on(t.companyId, t.state),
    index('credit_sales_contracts_company_partner_idx').on(t.companyId, t.partnerId),
    index('credit_sales_contracts_company_start_idx').on(t.companyId, t.startDate),
    index('credit_sales_contracts_company_salesperson_idx').on(t.companyId, t.salespersonId),
    uniqueIndex('credit_sales_contracts_company_reference_key').on(t.companyId, t.reference),
    check(
      'credit_sales_contracts_state_check',
      sql`${t.state} in ('draft', 'submitted', 'under_review', 'approved', 'refused', 'reserved', 'active', 'completed', 'cancelled', 'defaulted')`,
    ),
    check(
      'credit_sales_contracts_frequency_check',
      sql`${t.frequency} in ('monthly', 'weekly')`,
    ),
    check('credit_sales_contracts_installments_count_check', sql`${t.installmentsCount} > 0`),
    check('credit_sales_contracts_cash_price_check', sql`${t.cashPriceCents} >= 0`),
    check('credit_sales_contracts_markup_rate_check', sql`${t.markupRate} >= 0`),
    check('credit_sales_contracts_markup_check', sql`${t.markupCents} >= 0`),
    check('credit_sales_contracts_down_payment_check', sql`${t.downPaymentCents} >= 0`),
    check(
      'credit_sales_contracts_down_payment_max_check',
      sql`${t.downPaymentCents} <= ${t.totalCents}`,
    ),
    check(
      'credit_sales_contracts_total_check',
      sql`${t.totalCents} = ${t.cashPriceCents} + ${t.markupCents}`,
    ),
    check(
      'credit_sales_contracts_financed_check',
      sql`${t.financedCents} = ${t.totalCents} - ${t.downPaymentCents} and ${t.financedCents} >= 0`,
    ),
    check(
      'credit_sales_contracts_cancelled_at_check',
      sql`${t.state} <> 'cancelled' or ${t.cancelledAt} is not null`,
    ),
    check(
      'credit_sales_contracts_refused_reason_check',
      sql`${t.state} <> 'refused' or ${t.decisionReason} is not null`,
    ),
    check(
      'credit_sales_contracts_central_risk_result_check',
      sql`${t.centralRiskResult} is null or ${t.centralRiskResult} in ('clear', 'flagged')`,
    ),
  ],
);

// 4.2 contract_lines
export const creditContractLines = pgTable(
  'contract_lines',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => creditContracts.id, { onDelete: 'cascade' }),
    lineNo: integer('line_no').notNull(),
    // FK → products.id (added by integrator). Null for free-text lines
    productId: uuid('product_id'),
    description: text('description').notNull(),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    // FK → uoms.id (added by integrator)
    uomId: uuid('uom_id'),
    unitPriceCents: bigint('unit_price_cents', { mode: 'bigint' }).notNull(),
    lineTotalCents: bigint('line_total_cents', { mode: 'bigint' }).notNull(),
    // FK → taxes.id (added by integrator)
    taxId: uuid('tax_id'),
    taxCents: bigint('tax_cents', { mode: 'bigint' }).notNull().default(sql`0`),
  },
  (t) => [
    index('credit_sales_contract_lines_company_product_idx').on(t.companyId, t.productId),
    index('credit_sales_contract_lines_contract_idx').on(t.contractId),
    uniqueIndex('credit_sales_contract_lines_contract_line_no_key').on(t.contractId, t.lineNo),
    check('credit_sales_contract_lines_line_no_check', sql`${t.lineNo} >= 1`),
    check('credit_sales_contract_lines_quantity_check', sql`${t.quantity} > 0`),
    check('credit_sales_contract_lines_unit_price_check', sql`${t.unitPriceCents} >= 0`),
    check('credit_sales_contract_lines_line_total_check', sql`${t.lineTotalCents} >= 0`),
    check('credit_sales_contract_lines_tax_check', sql`${t.taxCents} >= 0`),
  ],
);

// 4.3 installments. Status is derived, never stored.
export const creditInstallments = pgTable(
  'installments',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => creditContracts.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    dueDate: date('due_date', { mode: 'string' }).notNull(),
    amountCents: bigint('amount_cents', { mode: 'bigint' }).notNull(),
    paidCents: bigint('paid_cents', { mode: 'bigint' }).notNull().default(sql`0`),
    lastPaidAt: timestamp('last_paid_at', { withTimezone: true }),
  },
  (t) => [
    index('credit_sales_installments_company_due_idx')
      .on(t.companyId, t.dueDate)
      .where(sql`${t.paidCents} < ${t.amountCents}`),
    index('credit_sales_installments_company_contract_idx').on(t.companyId, t.contractId),
    uniqueIndex('credit_sales_installments_contract_seq_key').on(t.contractId, t.seq),
    check('credit_sales_installments_seq_check', sql`${t.seq} >= 1`),
    check('credit_sales_installments_amount_check', sql`${t.amountCents} > 0`),
    check(
      'credit_sales_installments_paid_check',
      sql`${t.paidCents} >= 0 and ${t.paidCents} <= ${t.amountCents}`,
    ),
  ],
);

// 4.4 payments
export const creditPayments = pgTable(
  'payments',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    reference: text('reference').notNull(),
    // FK → partners.id (added by integrator)
    partnerId: uuid('partner_id').notNull(),
    state: text('state').notNull().default('posted'),
    method: text('method').notNull(),
    amountCents: bigint('amount_cents', { mode: 'bigint' }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    // FK → users.id (added by integrator)
    receivedBy: uuid('received_by').notNull(),
    externalRef: text('external_ref'),
    bankName: text('bank_name'),
    chequeDueDate: date('cheque_due_date', { mode: 'string' }),
    reversalOfId: uuid('reversal_of_id').references((): AnyPgColumn => creditPayments.id),
    reversedById: uuid('reversed_by_id').references((): AnyPgColumn => creditPayments.id),
    note: text('note'),
  },
  (t) => [
    index('credit_sales_payments_company_partner_received_idx').on(
      t.companyId,
      t.partnerId,
      t.receivedAt,
    ),
    index('credit_sales_payments_company_method_received_idx').on(
      t.companyId,
      t.method,
      t.receivedAt,
    ),
    index('credit_sales_payments_company_state_idx').on(t.companyId, t.state),
    // Serves the "received this month" KPI (company, state = posted, received_at >= month start).
    index('credit_sales_payments_company_state_received_idx').on(t.companyId, t.state, t.receivedAt),
    uniqueIndex('credit_sales_payments_company_reference_key').on(t.companyId, t.reference),
    uniqueIndex('credit_sales_payments_company_method_external_ref_key')
      .on(t.companyId, t.method, t.externalRef)
      .where(sql`${t.externalRef} is not null and ${t.state} = 'posted'`),
    check(
      'credit_sales_payments_method_check',
      sql`${t.method} in ('cash', 'ccp', 'transfer', 'cib', 'edahabia', 'cheque')`,
    ),
    check('credit_sales_payments_state_check', sql`${t.state} in ('posted', 'reversed')`),
    check('credit_sales_payments_amount_check', sql`${t.amountCents} > 0`),
    check(
      'credit_sales_payments_cheque_due_date_check',
      sql`${t.method} <> 'cheque' or ${t.chequeDueDate} is not null`,
    ),
  ],
);

// 4.5 payment_allocations. Append-only.
export const creditPaymentAllocations = pgTable(
  'payment_allocations',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => creditPayments.id),
    installmentId: uuid('installment_id').references(() => creditInstallments.id),
    contractId: uuid('contract_id').references(() => creditContracts.id),
    amountCents: bigint('amount_cents', { mode: 'bigint' }).notNull(),
  },
  (t) => [
    index('credit_sales_payment_allocations_company_payment_idx').on(t.companyId, t.paymentId),
    index('credit_sales_payment_allocations_company_installment_idx').on(
      t.companyId,
      t.installmentId,
    ),
    index('credit_sales_payment_allocations_company_contract_idx').on(t.companyId, t.contractId),
    check('credit_sales_payment_allocations_amount_check', sql`${t.amountCents} > 0`),
    check(
      'credit_sales_payment_allocations_target_check',
      sql`num_nonnulls(${t.installmentId}, ${t.contractId}) = 1`,
    ),
  ],
);

// 4.6 receipts
export const creditReceipts = pgTable(
  'receipts',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    number: text('number').notNull(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => creditPayments.id),
    // FK → partners.id (added by integrator). Copied from payment
    partnerId: uuid('partner_id').notNull(),
    state: text('state').notNull().default('issued'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull(),
    totalCents: bigint('total_cents', { mode: 'bigint' }).notNull(),
    // FK → files.id (added by integrator)
    pdfFileId: uuid('pdf_file_id'),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidReason: text('void_reason'),
  },
  (t) => [
    index('credit_sales_receipts_company_issued_idx').on(t.companyId, t.issuedAt),
    index('credit_sales_receipts_company_partner_idx').on(t.companyId, t.partnerId),
    uniqueIndex('credit_sales_receipts_company_number_key').on(t.companyId, t.number),
    uniqueIndex('credit_sales_receipts_payment_id_key').on(t.paymentId),
    check('credit_sales_receipts_state_check', sql`${t.state} in ('issued', 'voided')`),
    check('credit_sales_receipts_total_check', sql`${t.totalCents} > 0`),
    check(
      'credit_sales_receipts_void_check',
      sql`${t.state} <> 'voided' or (${t.voidedAt} is not null and ${t.voidReason} is not null)`,
    ),
  ],
);

// 4.7 guarantors
export const creditGuarantors = pgTable(
  'guarantors',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => creditContracts.id, { onDelete: 'cascade' }),
    // FK → partners.id (added by integrator), optional: a guarantor may not be a client record.
    partnerId: uuid('partner_id'),
    fullName: text('full_name').notNull(),
    nin: text('nin').notNull(),
    phone: text('phone'),
    address: text('address'),
    relation: text('relation'),
    consentAt: timestamp('consent_at', { withTimezone: true }),
    consentTextVersion: text('consent_text_version'),
    // FK → files.id (added by integrator), kind id_photo
    idPhotoFileId: uuid('id_photo_file_id'),
    // FK → files.id (added by integrator)
    signedFileId: uuid('signed_file_id'),
  },
  (t) => [
    index('credit_sales_guarantors_company_contract_idx').on(t.companyId, t.contractId),
    index('credit_sales_guarantors_company_partner_idx').on(t.companyId, t.partnerId),
    uniqueIndex('credit_sales_guarantors_contract_partner_key')
      .on(t.contractId, t.partnerId)
      .where(sql`${t.partnerId} is not null`),
    check('credit_sales_guarantors_nin_check', sql`length(${t.nin}) between 3 and 40`),
  ],
);

// Per-company contract settings: clause templates (fr, ar), late penalty, city and the guarantor threshold.
// Null clause text means the built-in default template is used.
export const creditContractSettings = pgTable(
  'contract_settings',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    clausesFr: text('clauses_fr'),
    clausesAr: text('clauses_ar'),
    city: text('city'),
    // Percent per month, e.g. "2.5". Null leaves the penalty field blank in the contract.
    latePenaltyRate: numeric('late_penalty_rate', { precision: 7, scale: 4 }),
    // When set, activating a contract whose financed amount is above this needs a guarantor.
    guarantorRequiredAboveCents: bigint('guarantor_required_above_cents', { mode: 'bigint' }),
  },
  (t) => [
    uniqueIndex('credit_sales_contract_settings_company_key').on(t.companyId),
    check(
      'credit_sales_contract_settings_penalty_check',
      sql`${t.latePenaltyRate} is null or ${t.latePenaltyRate} >= 0`,
    ),
    check(
      'credit_sales_contract_settings_guarantor_check',
      sql`${t.guarantorRequiredAboveCents} is null or ${t.guarantorRequiredAboveCents} >= 0`,
    ),
  ],
);

// Financing rules for the Facilité storefront, one row per company. Tenant table.
// Allowed durations are minMonths..maxMonths in steps of stepMonths. Read by the quote endpoint.
export const creditFinanceSettings = pgTable(
  'finance_settings',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    // Annual margin in percent, e.g. 8 or 8.5000. Financed total = cash x (1 + margin% x months / 12).
    marginPercentPerYear: numeric('margin_percent_per_year', { precision: 7, scale: 4 }).notNull().default('8'),
    minMonths: integer('min_months').notNull().default(12),
    maxMonths: integer('max_months').notNull().default(60),
    stepMonths: integer('step_months').notNull().default(12),
    // Smallest cash basket that can be financed, centimes.
    minBasketCents: bigint('min_basket_cents', { mode: 'bigint' }).notNull().default(sql`4000000`),
    // Maximum monthly payment as a percent of the declared net salary.
    maxSalaryRatioPercent: integer('max_salary_ratio_percent').notNull().default(30),
    // Optional instalment table from the supplier file: month key -> decimal multiplier, e.g. {"36":"0.0344774149"}.
    // Null keeps the margin formula. Maintained by financeSettingsError (keys = allowed months).
    installmentMultipliers: jsonb('installment_multipliers').$type<Record<string, string> | null>(),
  },
  (t) => [
    uniqueIndex('credit_sales_finance_settings_company_key').on(t.companyId),
    check('credit_sales_finance_settings_margin_check', sql`${t.marginPercentPerYear} >= 0 and ${t.marginPercentPerYear} <= 100`),
    check('credit_sales_finance_settings_months_check', sql`${t.minMonths} between 1 and 120 and ${t.maxMonths} between ${t.minMonths} and 120`),
    check('credit_sales_finance_settings_step_check', sql`${t.stepMonths} > 0 and (${t.maxMonths} - ${t.minMonths}) % ${t.stepMonths} = 0`),
    check('credit_sales_finance_settings_basket_check', sql`${t.minBasketCents} >= 0`),
    check('credit_sales_finance_settings_ratio_check', sql`${t.maxSalaryRatioPercent} between 1 and 100`),
  ],
);

// 4.8 client_scores. Append-only. Latest row is the current score.
export const creditClientScores = pgTable(
  'client_scores',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    // FK → partners.id (added by integrator)
    partnerId: uuid('partner_id').notNull(),
    contractId: uuid('contract_id').references(() => creditContracts.id),
    score: integer('score').notNull(),
    band: text('band').notNull(),
    method: text('method').notNull().default('rules'),
    inputs: jsonb('inputs').notNull(),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull(),
    // FK → users.id (added by integrator)
    acceptedBy: uuid('accepted_by'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  },
  (t) => [
    index('credit_sales_client_scores_company_partner_computed_idx').on(
      t.companyId,
      t.partnerId,
      sql`${t.computedAt} desc`,
    ),
    index('credit_sales_client_scores_company_band_idx').on(t.companyId, t.band),
    check(
      'credit_sales_client_scores_score_check',
      sql`${t.score} between 0 and 100`,
    ),
    check('credit_sales_client_scores_band_check', sql`${t.band} in ('A', 'B', 'C', 'D', 'E')`),
    check(
      'credit_sales_client_scores_method_check',
      sql`${t.method} in ('rules', 'manual', 'ai_suggested')`,
    ),
  ],
);

// 4.9 credit_document_requirements. Company template of documents asked on each contract.
export const creditDocumentRequirements = pgTable(
  'credit_document_requirements',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    required: boolean('required').notNull().default(true),
    active: boolean('active').notNull().default(true),
  },
  (t) => [
    index('credit_document_requirements_company_active_idx').on(t.companyId, t.active),
    uniqueIndex('credit_document_requirements_company_name_key').on(t.companyId, t.name),
  ],
);

// 4.10 credit_contract_documents. One row per requirement per contract, created on submit.
export const creditContractDocuments = pgTable(
  'credit_contract_documents',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => creditContracts.id, { onDelete: 'cascade' }),
    requirementId: uuid('requirement_id')
      .notNull()
      .references(() => creditDocumentRequirements.id),
    // FK → files.id (added by integrator)
    fileId: uuid('file_id'),
    status: text('status').notNull().default('missing'),
    note: text('note'),
  },
  (t) => [
    index('credit_contract_documents_company_contract_idx').on(t.companyId, t.contractId),
    uniqueIndex('credit_contract_documents_contract_requirement_key').on(t.contractId, t.requirementId),
    check(
      'credit_contract_documents_status_check',
      sql`${t.status} in ('missing', 'received', 'rejected')`,
    ),
  ],
);

export type CreditDocumentRequirement = typeof creditDocumentRequirements.$inferSelect;
export type NewCreditDocumentRequirement = typeof creditDocumentRequirements.$inferInsert;
export type CreditContractDocument = typeof creditContractDocuments.$inferSelect;
export type NewCreditContractDocument = typeof creditContractDocuments.$inferInsert;

export type CreditContract = typeof creditContracts.$inferSelect;
export type NewCreditContract = typeof creditContracts.$inferInsert;
export type CreditContractLine = typeof creditContractLines.$inferSelect;
export type NewCreditContractLine = typeof creditContractLines.$inferInsert;
export type CreditInstallment = typeof creditInstallments.$inferSelect;
export type NewCreditInstallment = typeof creditInstallments.$inferInsert;
export type CreditPayment = typeof creditPayments.$inferSelect;
export type NewCreditPayment = typeof creditPayments.$inferInsert;
export type CreditPaymentAllocation = typeof creditPaymentAllocations.$inferSelect;
export type NewCreditPaymentAllocation = typeof creditPaymentAllocations.$inferInsert;
export type CreditReceipt = typeof creditReceipts.$inferSelect;
export type NewCreditReceipt = typeof creditReceipts.$inferInsert;
export type CreditContractSettings = typeof creditContractSettings.$inferSelect;
export type CreditFinanceSettings = typeof creditFinanceSettings.$inferSelect;
export type NewCreditContractSettings = typeof creditContractSettings.$inferInsert;
export type CreditGuarantor = typeof creditGuarantors.$inferSelect;
export type NewCreditGuarantor = typeof creditGuarantors.$inferInsert;
export type CreditClientScore = typeof creditClientScores.$inferSelect;
export type NewCreditClientScore = typeof creditClientScores.$inferInsert;

// 4.9 debit mandates. CCP direct debit: the customer's signed authorization to debit their CCP account, one per contract.
// Kept apart from credit_contracts so contracts keep working without it, and so a mandate can be signed after activation.
export const creditDebitMandates = pgTable(
  'debit_mandates',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => creditContracts.id, { onDelete: 'cascade' }),
    // FK → partners.id (added by integrator)
    partnerId: uuid('partner_id').notNull(),
    // Digits only. Format is checked; the CCP/RIP key check is not implemented (algorithm unverified).
    ccpAccount: text('ccp_account').notNull(),
    signedOn: date('signed_on', { mode: 'string' }).notNull(),
    active: boolean('active').notNull().default(true),
  },
  (t) => [
    uniqueIndex('credit_sales_debit_mandates_contract_key').on(t.contractId),
    index('credit_sales_debit_mandates_company_partner_idx').on(t.companyId, t.partnerId),
    check('credit_sales_debit_mandates_account_check', sql`${t.ccpAccount} ~ '^[0-9]{10,20}$'`),
  ],
);

// 4.10 debit batches (bordereaux): one monthly list of installments to debit.
export const creditDebitBatches = pgTable(
  'debit_batches',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    number: text('number').notNull(),
    // First day of the month the batch collects for (YYYY-MM-01).
    periodMonth: date('period_month', { mode: 'string' }).notNull(),
    status: text('status').notNull().default('draft'),
    totalCents: bigint('total_cents', { mode: 'bigint' }).notNull().default(sql`0`),
    exportedAt: timestamp('exported_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('credit_sales_debit_batches_company_number_key').on(t.companyId, t.number),
    index('credit_sales_debit_batches_company_status_idx').on(t.companyId, t.status),
    check(
      'credit_sales_debit_batches_status_check',
      sql`${t.status} in ('draft', 'exported', 'closed', 'cancelled')`,
    ),
    check('credit_sales_debit_batches_total_check', sql`${t.totalCents} >= 0`),
  ],
);

// 4.11 debit items: one installment in one batch. pending and needs_review hold the installment so it cannot be debited twice.
export const creditDebitItems = pgTable(
  'debit_items',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => creditDebitBatches.id, { onDelete: 'cascade' }),
    installmentId: uuid('installment_id')
      .notNull()
      .references(() => creditInstallments.id),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => creditContracts.id),
    // FK → partners.id (added by integrator)
    partnerId: uuid('partner_id').notNull(),
    // Batch number + sequence, e.g. PRV-2026-00001-007. Unique per company: it is the key a result file refers to.
    reference: text('reference').notNull(),
    // Snapshots taken when the batch is built.
    amountCents: bigint('amount_cents', { mode: 'bigint' }).notNull(),
    ccpAccount: text('ccp_account').notNull(),
    status: text('status').notNull().default('pending'),
    // Reject reason, or why a debit that went through could not be posted (needs_review).
    reason: text('reason'),
    paymentId: uuid('payment_id').references(() => creditPayments.id),
    // The day the money moved (or the debit was refused), not the day someone typed it in.
    settledOn: date('settled_on', { mode: 'string' }),
  },
  (t) => [
    uniqueIndex('credit_sales_debit_items_company_reference_key').on(t.companyId, t.reference),
    uniqueIndex('credit_sales_debit_items_installment_open_key')
      .on(t.installmentId)
      .where(sql`${t.status} in ('pending', 'needs_review')`),
    index('credit_sales_debit_items_company_batch_idx').on(t.companyId, t.batchId),
    index('credit_sales_debit_items_company_contract_idx').on(t.companyId, t.contractId),
    check(
      'credit_sales_debit_items_status_check',
      sql`${t.status} in ('pending', 'paid', 'rejected', 'needs_review', 'cancelled')`,
    ),
    check('credit_sales_debit_items_amount_check', sql`${t.amountCents} > 0`),
  ],
);
