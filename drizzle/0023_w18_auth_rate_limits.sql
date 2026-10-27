CREATE TABLE "auth_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL,
	"count" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
-- Internal counters for the auth endpoint. Only the owner connection (better-auth, /auth/verify) reads or writes it:
-- RLS on with no policies, and no grants for the app role or the Supabase API roles (PostgREST).
ALTER TABLE "auth_rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "auth_rate_limits" FROM tavio_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "auth_rate_limits" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "auth_rate_limits" FROM authenticated;
  END IF;
END
$$;
