CREATE TABLE "lead_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"product_id" uuid,
	"name" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price_cents" bigint NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "lead_items_quantity_check" CHECK ("lead_items"."quantity" between 1 and 100000),
	CONSTRAINT "lead_items_unit_price_check" CHECK ("lead_items"."unit_price_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "lead_items" ADD CONSTRAINT "lead_items_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_items" ADD CONSTRAINT "lead_items_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_items_company_id_lead_id_idx" ON "lead_items" USING btree ("company_id","lead_id");
--> statement-breakpoint
-- RLS: company isolation, and a row is visible only when its lead is (the subquery runs under the leads policy, so dealer scoping carries over).
ALTER TABLE lead_items ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_items;--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_items FOR ALL
  USING (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM leads l WHERE l.id = lead_items.lead_id)
  )
  WITH CHECK (
    company_id = nullif(current_setting('app.company_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM leads l WHERE l.id = lead_items.lead_id)
  );--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON lead_items TO tavio_app;
