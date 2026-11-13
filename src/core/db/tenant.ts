import { sql } from 'drizzle-orm';
import type { Ctx, Locale } from '../ctx';
import { getDb } from './client';
import type { Db } from './types';
import { dealerScopeGuc } from '../tenancy/dealer-scope';

export interface TenantArgs {
  userId: string;
  companyId: string;
  /** Dealer the caller acts for. Null for Revora's own staff (GUC 'all'). Required, never omitted. */
  dealerId: string | null;
  perms: ReadonlySet<string>;
  locale: Locale;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(name: string, value: string): void {
  if (!UUID_RE.test(value)) throw new Error(`${name} must be a UUID`);
}

// Runs fn inside one transaction with the tenant set for RLS. Throws roll the transaction back.
export async function withTenant<T>(
  args: TenantArgs,
  fn: (ctx: Ctx) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  assertUuid('companyId', args.companyId);
  assertUuid('userId', args.userId);
  if (args.dealerId !== null) assertUuid('dealerId', args.dealerId);
  // Always set, so a dealer policy never reads an unset GUC. 'all' is staff; a dealer's uuid is scoped to that dealer.
  const dealerGuc = dealerScopeGuc(args.dealerId);
  return db.transaction(async (tx) => {
    // One statement instead of two: set the tenant GUCs, then drop to the non-owner app role so RLS applies (the owner
    // bypasses it). set_config('role', ..., true) is what SET LOCAL ROLE does, and select list items run left to right.
    await tx.execute(
      sql`select set_config('app.company_id', ${args.companyId}, true), set_config('app.dealer_id', ${dealerGuc}, true), set_config('app.user_id', ${args.userId}, true), set_config('role', 'tavio_app', true)`,
    );
    return fn({ ...args, dealerId: args.dealerId?.toLowerCase() ?? null, tx });
  });
}
