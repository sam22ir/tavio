CREATE TABLE "dealers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"commission_bps" integer DEFAULT 0 NOT NULL,
	"missed_payment_rule" text DEFAULT 'paid_from_collected' NOT NULL,
	"payout_schedule" text DEFAULT 'manual' NOT NULL,
	"facilite_allowed" boolean DEFAULT true NOT NULL,
	"agreement_ref" text,
	CONSTRAINT "dealers_commission_bps_check" CHECK ("dealers"."commission_bps" between 0 and 10000),
	CONSTRAINT "dealers_missed_payment_rule_check" CHECK ("dealers"."missed_payment_rule" in ('paid_from_collected', 'revora_guarantees'))
);
--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "dealer_id" uuid;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "dealer_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "dealer_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "dealer_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "review_status" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "commission_bps" integer;--> statement-breakpoint
ALTER TABLE "sale_orders" ADD COLUMN "dealer_id" uuid;--> statement-breakpoint
ALTER TABLE "dealers" ADD CONSTRAINT "dealers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dealers_company_id_code_key" ON "dealers" USING btree ("company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "dealers_company_id_id_key" ON "dealers" USING btree ("company_id","id");--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_orders" ADD CONSTRAINT "sale_orders_company_id_dealer_id_dealers_fk" FOREIGN KEY ("company_id","dealer_id") REFERENCES "public"."dealers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memberships_company_id_dealer_id_idx" ON "memberships" USING btree ("company_id","dealer_id");--> statement-breakpoint
CREATE INDEX "leads_company_id_dealer_id_idx" ON "leads" USING btree ("company_id","dealer_id");--> statement-breakpoint
CREATE INDEX "products_company_id_dealer_id_idx" ON "products" USING btree ("company_id","dealer_id");--> statement-breakpoint
CREATE INDEX "sale_orders_company_id_dealer_id_idx" ON "sale_orders" USING btree ("company_id","dealer_id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_review_status_check" CHECK ("products"."review_status" in ('approved', 'pending', 'rejected'));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_commission_bps_check" CHECK ("products"."commission_bps" is null or "products"."commission_bps" between 0 and 10000);--> statement-breakpoint
-- W19 dealers: fail-closed RLS. app.dealer_id (set by withTenant) is 'all' for staff, a dealer's uuid for a dealer
-- user, and anything else (unset or empty) matches no row. Dealer-scoped rows: dealer_id = app.dealer_id.
-- Replaces the company-only tenant_isolation policy on products, leads and sale_orders (same name, drop then create).
ALTER TABLE dealers ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON dealers;--> statement-breakpoint
CREATE POLICY tenant_isolation ON dealers FOR ALL
  USING (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND (current_setting('app.dealer_id', true) = 'all' OR id::text = current_setting('app.dealer_id', true))
  )
  WITH CHECK (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND current_setting('app.dealer_id', true) = 'all'
  );--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON dealers TO tavio_app;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON products;--> statement-breakpoint
CREATE POLICY tenant_isolation ON products FOR ALL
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
      OR (
        dealer_id IS NOT NULL
        AND dealer_id::text = current_setting('app.dealer_id', true)
        -- A dealer write always lands pending and unpublished, whatever code path wrote it.
        AND published = false
        AND review_status = 'pending'
      )
    )
  );--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON leads;--> statement-breakpoint
CREATE POLICY tenant_isolation ON leads FOR ALL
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
DROP POLICY IF EXISTS tenant_isolation ON sale_orders;--> statement-breakpoint
CREATE POLICY tenant_isolation ON sale_orders FOR ALL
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
-- Manager loses the products.* wildcard (it would match products.product.approve through can()). Existing system
-- manager roles get the explicit list. Only owner and admin ('*') may approve.
DELETE FROM role_permissions rp
USING roles r
WHERE rp.role_id = r.id AND r.key = 'manager' AND r.is_system AND rp.permission = 'products.*';--> statement-breakpoint
INSERT INTO role_permissions (company_id, role_id, permission)
SELECT r.company_id, r.id, p.permission
FROM roles r
CROSS JOIN (VALUES
  ('products.product.read'), ('products.product.write'), ('products.product.delete'),
  ('products.category.read'), ('products.category.write'), ('products.category.delete')
) AS p(permission)
WHERE r.key = 'manager' AND r.is_system
ON CONFLICT (role_id, permission) DO NOTHING;--> statement-breakpoint
-- Seed the dealer role for existing companies (new companies get it from DEFAULT_ROLES). Idempotent.
INSERT INTO roles (company_id, key, name, is_system)
SELECT c.id, 'dealer', 'Dealer', true FROM companies c
ON CONFLICT (company_id, key) DO NOTHING;--> statement-breakpoint
INSERT INTO role_permissions (company_id, role_id, permission)
SELECT r.company_id, r.id, p.permission
FROM roles r
CROSS JOIN (VALUES
  ('products.product.read'), ('products.product.write'), ('products.category.read'), ('sales.order.read')
) AS p(permission)
WHERE r.key = 'dealer' AND r.is_system
ON CONFLICT (role_id, permission) DO NOTHING;
