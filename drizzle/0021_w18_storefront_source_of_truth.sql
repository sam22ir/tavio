CREATE TABLE "finance_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"company_id" uuid NOT NULL,
	"margin_percent_per_year" numeric(7, 4) DEFAULT '8' NOT NULL,
	"min_months" integer DEFAULT 12 NOT NULL,
	"max_months" integer DEFAULT 60 NOT NULL,
	"step_months" integer DEFAULT 12 NOT NULL,
	"min_basket_cents" bigint DEFAULT 4000000 NOT NULL,
	"max_salary_ratio_percent" integer DEFAULT 30 NOT NULL,
	CONSTRAINT "credit_sales_finance_settings_margin_check" CHECK ("finance_settings"."margin_percent_per_year" >= 0 and "finance_settings"."margin_percent_per_year" <= 100),
	CONSTRAINT "credit_sales_finance_settings_months_check" CHECK ("finance_settings"."min_months" between 1 and 120 and "finance_settings"."max_months" between "finance_settings"."min_months" and 120),
	CONSTRAINT "credit_sales_finance_settings_step_check" CHECK ("finance_settings"."step_months" > 0 and ("finance_settings"."max_months" - "finance_settings"."min_months") % "finance_settings"."step_months" = 0),
	CONSTRAINT "credit_sales_finance_settings_basket_check" CHECK ("finance_settings"."min_basket_cents" >= 0),
	CONSTRAINT "credit_sales_finance_settings_ratio_check" CHECK ("finance_settings"."max_salary_ratio_percent" between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "published" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "photos" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "badges" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_sales_finance_settings_company_key" ON "finance_settings" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "products_company_id_published_idx" ON "products" USING btree ("company_id","published");--> statement-breakpoint
-- W18: RLS and grants for finance_settings (same policy as 0020).
--> statement-breakpoint
ALTER TABLE finance_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON finance_settings;--> statement-breakpoint
CREATE POLICY tenant_isolation ON finance_settings FOR ALL
  USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_settings TO tavio_app;
