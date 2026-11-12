import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { companies, dealers } from '@/core/db/schema/tenancy';
import { partners } from '@/modules/contacts/schema';
import { products } from '@/modules/products/schema';
import { taxes } from '@/modules/l10n_dz/schema';

// Common columns (DATA_MODEL.md 0.1). `created_by` references users.id (FK added by integrator).
const commonColumns = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  // FK → users.id (added by integrator)
  createdBy: uuid('created_by'),
});

// Sale orders and quotations (W5-A). Tenant table.
export const saleOrders = pgTable(
  'sale_orders',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    // SO-{YYYY}-NNNNN, assigned on confirm. Null while draft.
    number: text('number'),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id),
    state: text('state').notNull().default('draft'),
    orderDate: text('order_date').notNull(),
    validityDate: text('validity_date'),
    // FK → users.id (added by integrator)
    salespersonId: uuid('salesperson_id'),
    note: text('note'),
    untaxedCents: bigint('untaxed_cents', { mode: 'bigint' }).notNull().default(sql`0`),
    taxCents: bigint('tax_cents', { mode: 'bigint' }).notNull().default(sql`0`),
    totalCents: bigint('total_cents', { mode: 'bigint' }).notNull().default(sql`0`),
    // Derived: true when every line is invoiced for its policy (see sales progress.ts). Kept in sync on invoice
    // and delivery events. Sub-statuses (to deliver / partly / delivered, to invoice / partly / invoiced) are derived.
    invoiced: boolean('invoiced').notNull().default(false),
    // CRM lead this quotation was made from (crm_leads.id, FK added by integrator). Null for direct quotes.
    leadId: uuid('lead_id'),
    // Dealer that sold the order. Null = Revora's own. Composite FK: the dealer belongs to the same company.
    dealerId: uuid('dealer_id'),
  },
  (t) => [
    foreignKey({
      name: 'sale_orders_company_id_dealer_id_dealers_fk',
      columns: [t.companyId, t.dealerId],
      foreignColumns: [dealers.companyId, dealers.id],
    }),
    index('sale_orders_company_id_dealer_id_idx').on(t.companyId, t.dealerId),
    index('sale_orders_company_id_lead_id_idx').on(t.companyId, t.leadId),
    index('sale_orders_company_id_state_idx').on(t.companyId, t.state),
    index('sale_orders_company_id_partner_id_idx').on(t.companyId, t.partnerId),
    index('sale_orders_company_id_order_date_idx').on(t.companyId, t.orderDate),
    index('sale_orders_company_id_number_idx').on(t.companyId, t.number),
    // Trigram index for the ilike '%term%' search. Created CONCURRENTLY by hand in prod: see drizzle/manual.
    index('sale_orders_number_trgm_idx').using('gin', t.number.op('gin_trgm_ops')),
    check('sale_orders_state_check', sql`${t.state} in ('draft', 'sent', 'confirmed', 'cancelled', 'done')`),
    check(
      'sale_orders_totals_check',
      sql`${t.untaxedCents} >= 0 and ${t.taxCents} >= 0 and ${t.totalCents} >= 0`,
    ),
  ],
);

// Sale order lines (W5-A). Tenant table.
export const saleOrderLines = pgTable(
  'sale_order_lines',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => saleOrders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id),
    description: text('description').notNull(),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    unitPriceCents: bigint('unit_price_cents', { mode: 'bigint' }).notNull(),
    // Percent, 0 to 100, e.g. 10.0000 for 10%
    discountRate: numeric('discount_rate', { precision: 7, scale: 4 }).notNull().default('0'),
    taxId: uuid('tax_id').references(() => taxes.id),
    subtotalCents: bigint('subtotal_cents', { mode: 'bigint' }).notNull(),
    taxCents: bigint('tax_cents', { mode: 'bigint' }).notNull(),
    // Quantity handed over, from validated deliveries (sales.order.* via inventory.delivery.validated).
    deliveredQty: numeric('delivered_qty', { precision: 14, scale: 3 }).notNull().default('0'),
    // Quantity dropped without a backorder (delivery validated with "pas de reliquat").
    cancelledQty: numeric('cancelled_qty', { precision: 14, scale: 3 }).notNull().default('0'),
    // Quantity billed on posted invoices created from this order.
    invoicedQty: numeric('invoiced_qty', { precision: 14, scale: 3 }).notNull().default('0'),
  },
  (t) => [
    index('sale_order_lines_company_id_order_id_idx').on(t.companyId, t.orderId),
    check('sale_order_lines_quantity_check', sql`${t.quantity} > 0`),
    check(
      'sale_order_lines_progress_check',
      sql`${t.deliveredQty} >= 0 and ${t.cancelledQty} >= 0 and ${t.invoicedQty} >= 0`,
    ),
    check('sale_order_lines_unit_price_check', sql`${t.unitPriceCents} >= 0`),
    check(
      'sale_order_lines_discount_check',
      sql`${t.discountRate} >= 0 and ${t.discountRate} <= 100`,
    ),
  ],
);

export type SaleOrder = typeof saleOrders.$inferSelect;
export type NewSaleOrder = typeof saleOrders.$inferInsert;
export type SaleOrderLine = typeof saleOrderLines.$inferSelect;
export type NewSaleOrderLine = typeof saleOrderLines.$inferInsert;
