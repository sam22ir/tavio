import { and, eq, sql } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { err, ok, type Result } from '@/core/result';
import { partners } from '../schema';

/**
 * Every table with a partner_id column, as {table, column} (snake_case DB names).
 * merge.test.ts scans the drizzle schemas and fails when a new partner_id column is missing here.
 * Add new entries when a table gains a partner_id.
 */
export const PARTNER_REFERENCES: readonly { table: string; column: string }[] = [
  { table: 'bank_statement_lines', column: 'partner_id' },
  { table: 'journal_lines', column: 'partner_id' },
  { table: 'followers', column: 'partner_id' },
  { table: 'partner_contacts', column: 'partner_id' },
  { table: 'client_scores', column: 'partner_id' },
  { table: 'contracts', column: 'partner_id' },
  { table: 'guarantors', column: 'partner_id' },
  { table: 'payments', column: 'partner_id' },
  { table: 'receipts', column: 'partner_id' },
  { table: 'leads', column: 'partner_id' },
  { table: 'tickets', column: 'partner_id' },
  { table: 'employees', column: 'partner_id' },
  { table: 'deliveries', column: 'partner_id' },
  { table: 'invoices', column: 'partner_id' },
  { table: 'campaign_recipients', column: 'partner_id' },
  { table: 'pos_orders', column: 'partner_id' },
  { table: 'projects', column: 'partner_id' },
  { table: 'purchase_orders', column: 'partner_id' },
  { table: 'purchase_product_suppliers', column: 'partner_id' },
  { table: 'sale_orders', column: 'partner_id' },
  { table: 'message_opt_outs', column: 'partner_id' },
  { table: 'outbound_messages', column: 'partner_id' },
  { table: 'portal_access_tokens', column: 'partner_id' },
];

export interface MergeResult {
  keptId: string;
  mergedId: string;
  /** Rows moved per table, for the audit trail. */
  moved: Record<string, number>;
}

/**
 * Moves every partner_id reference from `mergedId` to `keptId` inside the caller's transaction,
 * then archives the merged partner with a note. Owner and admin only (the '*' permission).
 * Unique indexes that would collide are not handled here: the database refuses the merge and the caller gets INTERNAL.
 */
export async function mergePartners(
  ctx: Ctx,
  input: { keptId: string; mergedId: string },
): Promise<Result<MergeResult>> {
  // Owner and admin hold the '*' wildcard. Manager has contacts.* (which includes delete), so delete alone is not enough.
  if (!ctx.perms.has('*')) return err('FORBIDDEN', 'Only owners and admins can merge contacts');
  if (input.keptId === input.mergedId) return err('VALIDATION', 'Cannot merge a partner with itself');

  const rows = await ctx.tx
    .select()
    .from(partners)
    .where(and(eq(partners.companyId, ctx.companyId), sql`${partners.id} in (${input.keptId}, ${input.mergedId})`))
    .for('update');
  const kept = rows.find((r) => r.id === input.keptId);
  const merged = rows.find((r) => r.id === input.mergedId);
  if (!kept || !merged) return err('NOT_FOUND', 'Partner not found');
  if (!merged.active) return err('CONFLICT', 'Merged partner is already archived');

  const moved: Record<string, number> = {};
  for (const ref of PARTNER_REFERENCES) {
    const res = await ctx.tx.execute(
      sql`update ${sql.identifier(ref.table)}
            set ${sql.identifier(ref.column)} = ${input.keptId}
          where company_id = ${ctx.companyId}
            and ${sql.identifier(ref.column)} = ${input.mergedId}`,
    );
    moved[ref.table] = res.rowCount ?? 0;
  }

  const note = `Fusionné dans ${kept.displayName} (${kept.id}) le ${new Date().toISOString().slice(0, 10)}`;
  const [after] = await ctx.tx
    .update(partners)
    .set({
      active: false,
      notes: merged.notes ? `${merged.notes}\n${note}` : note,
      updatedAt: new Date(),
    })
    .where(and(eq(partners.id, merged.id), eq(partners.companyId, ctx.companyId)))
    .returning();
  if (!after) return err('INTERNAL', 'Archive returned no row');

  await audit(ctx, {
    entity: 'contacts.partner',
    recordId: kept.id,
    action: 'merge',
    before: { mergedId: merged.id },
    after: { keptId: kept.id, moved },
  });
  return ok({ keptId: kept.id, mergedId: merged.id, moved });
}
