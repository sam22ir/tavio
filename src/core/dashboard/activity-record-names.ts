import { and, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { can } from '@/core/perms';
import { partners } from '@/modules/contacts/schema';
import { creditContracts } from '@/modules/credit_sales/schema';
import { leads } from '@/modules/crm/schema';
import { leadScope } from '@/modules/crm/service';

/**
 * Display names of the records activities point at, keyed by `${entity}:${recordId}`. Each record type needs the same
 * read permission as its list and detail pages, leads also honour the leads visibility scope, and reads run in the
 * tenant tx (RLS). A record the user may not read is left out, so callers show no name and no link for it.
 */
export async function activityRecordNames(
  ctx: Ctx,
  refs: readonly { entity: string; recordId: string }[],
): Promise<Map<string, string>> {
  const ids = (entity: string) => [...new Set(refs.filter((r) => r.entity === entity).map((r) => r.recordId))];
  const out = new Map<string, string>();

  const leadIds = ids('crm.lead');
  if (leadIds.length > 0 && can(ctx.perms, 'crm.lead.read')) {
    const scope = await leadScope(ctx);
    const rows = await ctx.tx
      .select({ id: leads.id, name: leads.name })
      .from(leads)
      .where(and(eq(leads.companyId, ctx.companyId), inArray(leads.id, leadIds), scope));
    for (const r of rows) out.set(`crm.lead:${r.id}`, r.name);
  }

  const partnerIds = ids('contacts.partner');
  if (partnerIds.length > 0 && can(ctx.perms, 'contacts.partner.read')) {
    const rows = await ctx.tx
      .select({ id: partners.id, name: partners.displayName })
      .from(partners)
      .where(and(eq(partners.companyId, ctx.companyId), inArray(partners.id, partnerIds)));
    for (const r of rows) out.set(`contacts.partner:${r.id}`, r.name);
  }

  const contractIds = ids('credit_sales.contract');
  if (contractIds.length > 0 && can(ctx.perms, 'credit_sales.contract.read')) {
    const rows = await ctx.tx
      .select({ id: creditContracts.id, name: creditContracts.reference })
      .from(creditContracts)
      .where(and(eq(creditContracts.companyId, ctx.companyId), inArray(creditContracts.id, contractIds)));
    for (const r of rows) out.set(`credit_sales.contract:${r.id}`, r.name);
  }
  return out;
}
