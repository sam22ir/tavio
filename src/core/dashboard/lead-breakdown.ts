import { and, count, eq } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { leads } from '@/modules/crm/schema';
import { leadScope } from '@/modules/crm/service';
import { groupSources } from './dashboard-helpers';

/** Open leads per source, largest first; leads without a source count as "other". Respects the crm visibility scope. Empty without crm.lead.read. */
export async function openLeadsBySource(ctx: Ctx): Promise<{ source: string; count: number }[]> {
  if (!requirePerm(ctx, 'crm.lead.read').ok) return [];
  const scope = await leadScope(ctx);
  const rows = await ctx.tx
    .select({ source: leads.source, n: count() })
    .from(leads)
    .where(and(eq(leads.companyId, ctx.companyId), eq(leads.active, true), eq(leads.status, 'open'), scope))
    .groupBy(leads.source);
  return groupSources(rows.map((r) => ({ source: r.source, count: Number(r.n) })));
}
