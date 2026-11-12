-- pg_trgm backs the GIN trigram indexes in drizzle/manual/0028_perf_indexes.concurrently.sql.
-- The indexes themselves are NOT created here: building them takes write locks on big tables, so they are run
-- by hand with CREATE INDEX CONCURRENTLY (cannot run inside this migration's transaction).
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
ALTER TABLE "outbound_messages" ADD COLUMN "locked_until" timestamp with time zone;
