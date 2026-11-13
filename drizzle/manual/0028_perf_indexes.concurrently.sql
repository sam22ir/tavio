-- Migration 0028 index set. Run BY HAND, one statement at a time, outside a transaction. Never via drizzle-kit migrate.
--
-- Why: CREATE INDEX CONCURRENTLY builds an index without blocking writes, but it cannot run inside a transaction,
-- and drizzle wraps every migration in one. The statements are therefore kept out of 0028_perf_indexes_outbox_lease.sql.
--
-- Order: apply the drizzle migration 0028 first (it installs pg_trgm and adds outbound_messages.locked_until).
-- Every DB that should have these indexes needs this file: prod, the dev DB, and any freshly created DB.
-- The statements are idempotent (IF NOT EXISTS).
--
-- Run (psql, NOT inside BEGIN; psql autocommits each statement by default):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/manual/0028_perf_indexes.concurrently.sql
-- Use the owner connection (tables are owned by the migration role).
--
-- After the run, check for INVALID indexes. A failed or cancelled CONCURRENTLY build leaves an INVALID index behind,
-- and IF NOT EXISTS then silently skips it on a re-run. Check:
--   select c.relname from pg_index i join pg_class c on c.oid = i.indexrelid where not i.indisvalid;
-- For each one listed: DROP INDEX CONCURRENTLY "<name>"; then re-run this file.
--
-- Rollback: DROP INDEX CONCURRENTLY IF EXISTS "<name>"; for each index below.

CREATE INDEX CONCURRENTLY IF NOT EXISTS "partners_display_name_trgm_idx" ON "partners" USING gin ("display_name" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "partners_phone_trgm_idx" ON "partners" USING gin ("phone" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "partners_nif_trgm_idx" ON "partners" USING gin ("nif" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "credit_sales_payments_company_state_received_idx" ON "payments" USING btree ("company_id","state","received_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "leads_company_id_created_at_idx" ON "leads" USING btree ("company_id","created_at" DESC NULLS FIRST);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "leads_company_id_active_won_at_idx" ON "leads" USING btree ("company_id","active","won_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "leads_name_trgm_idx" ON "leads" USING gin ("name" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "leads_reference_trgm_idx" ON "leads" USING gin ("reference" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "leads_contact_name_trgm_idx" ON "leads" USING gin ("contact_name" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "leads_phone_trgm_idx" ON "leads" USING gin ("phone" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "leads_email_trgm_idx" ON "leads" USING gin ("email" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "sale_orders_number_trgm_idx" ON "sale_orders" USING gin ("number" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "web_orders_company_id_created_at_idx" ON "web_orders" USING btree ("company_id","created_at" DESC NULLS FIRST);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "web_orders_number_trgm_idx" ON "web_orders" USING gin ("number" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "web_orders_customer_name_trgm_idx" ON "web_orders" USING gin ("customer_name" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "web_orders_phone_trgm_idx" ON "web_orders" USING gin ("phone" gin_trgm_ops);
