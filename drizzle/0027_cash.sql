CREATE TABLE "cash_collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"method" text NOT NULL,
	"state" text DEFAULT 'expected' NOT NULL,
	"expected_cents" bigint NOT NULL,
	"collected_cents" bigint,
	"dealer_id" uuid,
	"order_id" uuid,
	"order_ref" text NOT NULL,
	"customer_name" text NOT NULL,
	"customer_phone" text,
	"customer_address" text,
	"wilaya" text,
	"courier_user_id" uuid,
	"assigned_at" timestamp with time zone,
	"collected_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"bank_ref" text,
	"difference_cents" bigint,
	"needs_review" boolean DEFAULT false NOT NULL,
	"remittance_id" uuid,
	"failure_reason" text,
	"note" text,
	"idempotency_key" text,
	CONSTRAINT "cash_collections_method_check" CHECK ("cash_collections"."method" in ('cod', 'transfer')),
	CONSTRAINT "cash_collections_state_check" CHECK ("cash_collections"."state" in ('expected', 'assigned', 'collected', 'remitted', 'received', 'failed', 'cancelled')),
	CONSTRAINT "cash_collections_expected_check" CHECK ("cash_collections"."expected_cents" > 0),
	CONSTRAINT "cash_collections_collected_check" CHECK ("cash_collections"."collected_cents" is null or "cash_collections"."collected_cents" > 0),
	CONSTRAINT "cash_collections_collected_state_check" CHECK ("cash_collections"."state" not in ('collected', 'remitted', 'received') or "cash_collections"."collected_cents" is not null)
);
--> statement-breakpoint
CREATE TABLE "cash_deposits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"bank_ref" text,
	"deposited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deposited_by" uuid NOT NULL,
	"state" text DEFAULT 'posted' NOT NULL,
	"reversed_by" uuid,
	"reversed_at" timestamp with time zone,
	"reverse_reason" text,
	"idempotency_key" text,
	CONSTRAINT "cash_deposits_amount_check" CHECK ("cash_deposits"."amount_cents" > 0),
	CONSTRAINT "cash_deposits_state_check" CHECK ("cash_deposits"."state" in ('posted', 'reversed')),
	CONSTRAINT "cash_deposits_reversal_check" CHECK ("cash_deposits"."state" = 'posted' or ("cash_deposits"."reversed_by" is not null and "cash_deposits"."reversed_at" is not null and "cash_deposits"."reverse_reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "cash_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"dealer_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_by" uuid NOT NULL,
	"state" text DEFAULT 'posted' NOT NULL,
	"reversed_by" uuid,
	"reversed_at" timestamp with time zone,
	"reverse_reason" text,
	"idempotency_key" text,
	CONSTRAINT "cash_payouts_amount_check" CHECK ("cash_payouts"."amount_cents" > 0),
	CONSTRAINT "cash_payouts_method_check" CHECK ("cash_payouts"."method" in ('cash', 'bank')),
	CONSTRAINT "cash_payouts_state_check" CHECK ("cash_payouts"."state" in ('posted', 'reversed')),
	CONSTRAINT "cash_payouts_reversal_check" CHECK ("cash_payouts"."state" = 'posted' or ("cash_payouts"."reversed_by" is not null and "cash_payouts"."reversed_at" is not null and "cash_payouts"."reverse_reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "cash_remittances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"courier_user_id" uuid NOT NULL,
	"declared_cents" bigint NOT NULL,
	"counted_cents" bigint NOT NULL,
	"discrepancy_cents" bigint NOT NULL,
	"discrepancy_note" text,
	"confirmed_by" uuid NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idempotency_key" text,
	CONSTRAINT "cash_remittances_declared_check" CHECK ("cash_remittances"."declared_cents" >= 0),
	CONSTRAINT "cash_remittances_counted_check" CHECK ("cash_remittances"."counted_cents" >= 0),
	CONSTRAINT "cash_remittances_discrepancy_check" CHECK ("cash_remittances"."discrepancy_cents" = "cash_remittances"."declared_cents" - "cash_remittances"."counted_cents")
);
--> statement-breakpoint
CREATE TABLE "cash_splits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"collection_id" uuid NOT NULL,
	"dealer_id" uuid NOT NULL,
	"commission_bps_used" integer NOT NULL,
	"commission_cents" bigint NOT NULL,
	"payable_cents" bigint NOT NULL,
	CONSTRAINT "cash_splits_bps_check" CHECK ("cash_splits"."commission_bps_used" between 0 and 10000),
	CONSTRAINT "cash_splits_commission_check" CHECK ("cash_splits"."commission_cents" >= 0),
	CONSTRAINT "cash_splits_payable_check" CHECK ("cash_splits"."payable_cents" >= 0)
);
--> statement-breakpoint
-- Referenced by composite foreign keys below, so they must exist first.
CREATE UNIQUE INDEX "cash_collections_company_id_id_key" ON "cash_collections" USING btree ("company_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_remittances_company_id_id_key" ON "cash_remittances" USING btree ("company_id","id");--> statement-breakpoint
ALTER TABLE "cash_collections" ADD CONSTRAINT "cash_collections_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_collections" ADD CONSTRAINT "cash_collections_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_collections" ADD CONSTRAINT "cash_collections_company_id_remittance_id_fk" FOREIGN KEY ("company_id","remittance_id") REFERENCES "public"."cash_remittances"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_deposits" ADD CONSTRAINT "cash_deposits_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_payouts" ADD CONSTRAINT "cash_payouts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_payouts" ADD CONSTRAINT "cash_payouts_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_remittances" ADD CONSTRAINT "cash_remittances_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_splits" ADD CONSTRAINT "cash_splits_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_splits" ADD CONSTRAINT "cash_splits_company_id_collection_id_fk" FOREIGN KEY ("company_id","collection_id") REFERENCES "public"."cash_collections"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_splits" ADD CONSTRAINT "cash_splits_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_collections_company_id_reference_key" ON "cash_collections" USING btree ("company_id","reference");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_collections_company_id_idempotency_key" ON "cash_collections" USING btree ("company_id","idempotency_key") WHERE "cash_collections"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "cash_collections_company_id_state_idx" ON "cash_collections" USING btree ("company_id","state");--> statement-breakpoint
CREATE INDEX "cash_collections_company_id_dealer_id_idx" ON "cash_collections" USING btree ("company_id","dealer_id");--> statement-breakpoint
CREATE INDEX "cash_collections_company_id_courier_user_id_idx" ON "cash_collections" USING btree ("company_id","courier_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_deposits_company_id_idempotency_key" ON "cash_deposits" USING btree ("company_id","idempotency_key") WHERE "cash_deposits"."idempotency_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_payouts_company_id_idempotency_key" ON "cash_payouts" USING btree ("company_id","idempotency_key") WHERE "cash_payouts"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "cash_payouts_company_id_dealer_id_idx" ON "cash_payouts" USING btree ("company_id","dealer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_remittances_company_id_idempotency_key" ON "cash_remittances" USING btree ("company_id","idempotency_key") WHERE "cash_remittances"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "cash_remittances_company_id_courier_user_id_idx" ON "cash_remittances" USING btree ("company_id","courier_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_splits_collection_id_key" ON "cash_splits" USING btree ("collection_id");--> statement-breakpoint
CREATE INDEX "cash_splits_company_id_dealer_id_idx" ON "cash_splits" USING btree ("company_id","dealer_id");--> statement-breakpoint
-- Revora Cash: fail-closed RLS (same pattern as 0024). app.dealer_id is 'all' for staff, a dealer's uuid for a dealer
-- user, anything else (unset or empty) matches no row. Tables with dealer_id use the dealer predicate; the rest are company-only.
ALTER TABLE cash_collections ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON cash_collections;--> statement-breakpoint
CREATE POLICY tenant_isolation ON cash_collections FOR ALL
  USING (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND (
      current_setting('app.dealer_id', true) = 'all'
      OR (dealer_id IS NOT NULL AND dealer_id::text = current_setting('app.dealer_id', true))
    )
  )
  WITH CHECK (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND (
      current_setting('app.dealer_id', true) = 'all'
      OR (dealer_id IS NOT NULL AND dealer_id::text = current_setting('app.dealer_id', true))
    )
  );--> statement-breakpoint
ALTER TABLE cash_splits ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON cash_splits;--> statement-breakpoint
CREATE POLICY tenant_isolation ON cash_splits FOR ALL
  USING (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND (
      current_setting('app.dealer_id', true) = 'all'
      OR (dealer_id IS NOT NULL AND dealer_id::text = current_setting('app.dealer_id', true))
    )
  )
  WITH CHECK (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND (
      current_setting('app.dealer_id', true) = 'all'
      OR (dealer_id IS NOT NULL AND dealer_id::text = current_setting('app.dealer_id', true))
    )
  );--> statement-breakpoint
ALTER TABLE cash_payouts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON cash_payouts;--> statement-breakpoint
CREATE POLICY tenant_isolation ON cash_payouts FOR ALL
  USING (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND (
      current_setting('app.dealer_id', true) = 'all'
      OR (dealer_id IS NOT NULL AND dealer_id::text = current_setting('app.dealer_id', true))
    )
  )
  WITH CHECK (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND (
      current_setting('app.dealer_id', true) = 'all'
      OR (dealer_id IS NOT NULL AND dealer_id::text = current_setting('app.dealer_id', true))
    )
  );--> statement-breakpoint
ALTER TABLE cash_remittances ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON cash_remittances;--> statement-breakpoint
CREATE POLICY tenant_isolation ON cash_remittances FOR ALL
  USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE cash_deposits ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON cash_deposits;--> statement-breakpoint
CREATE POLICY tenant_isolation ON cash_deposits FOR ALL
  USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON cash_collections TO tavio_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON cash_splits TO tavio_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON cash_remittances TO tavio_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON cash_deposits TO tavio_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON cash_payouts TO tavio_app;--> statement-breakpoint
-- Courier role for existing companies (new companies get it from DEFAULT_ROLES). Idempotent.
INSERT INTO roles (company_id, key, name, is_system)
SELECT c.id, 'courier', 'Courier', true FROM companies c
ON CONFLICT (company_id, key) DO NOTHING;--> statement-breakpoint
INSERT INTO role_permissions (company_id, role_id, permission)
SELECT r.company_id, r.id, 'cash.collection.collect'
FROM roles r
WHERE r.key = 'courier' AND r.is_system
ON CONFLICT (role_id, permission) DO NOTHING;--> statement-breakpoint
-- Enable the cash module for every existing company, or every /cash call is MODULE_DISABLED. Idempotent.
INSERT INTO company_modules (company_id, module_id, version, enabled, enabled_at)
SELECT c.id, 'cash', '0.1.0', true, now() FROM companies c
ON CONFLICT (company_id, module_id) DO NOTHING;
