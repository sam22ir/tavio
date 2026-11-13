import { and, asc, count, eq, sql, type SQL } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { activities } from '@/modules/chatter/schema';
import { leads, stages } from '@/modules/crm/schema';
import { leadScopeInline } from '@/modules/crm/service';

export interface StageLeadCount {
  stageId: string;
  name: string;
  position: number;
  count: number;
}

export interface LeadKpis {
  /** Open leads per stage of the company, in stage order. */
  openByStage: StageLeadCount[];
  /** Average days that open leads have spent in their current stage. 0 when there are no open leads. */
  avgDaysInStage: number;
  /** Open leads with no open activity on them. */
  openWithoutActivity: number;
  /** Leads that reached a won stage (stage is_won) since the start of the month. */
  wonThisMonth: number;
  /** Leads created since the start of the month. */
  createdThisMonth: number;
  /** wonThisMonth / createdThisMonth, or null when nothing was created this month. */
  conversionRate: number | null;
}

export const EMPTY_LEAD_KPIS: LeadKpis = {
  openByStage: [],
  avgDaysInStage: 0,
  openWithoutActivity: 0,
  wonThisMonth: 0,
  createdThisMonth: 0,
  conversionRate: null,
};

/** Start of the current month in Algeria time, as a timestamptz. */
const MONTH_START = sql`date_trunc('month', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers'`;

/** Open lead with no open activity on it. Correlated to the outer leads row. */
const WITHOUT_OPEN_ACTIVITY = sql`not exists (select 1 from ${activities} where ${activities.companyId} = ${leads.companyId} and ${activities.entity} = 'crm.lead' and ${activities.recordId} = ${leads.id} and ${activities.doneAt} is null)`;

export interface LeadCounts {
  /** Active open leads the user may see. */
  open: number;
  openWithoutActivity: number;
  wonThisMonth: number;
  createdThisMonth: number;
}

/**
 * One aggregate select over the leads the user may see (active, inside the crm visibility scope), as a derived table
 * with columns open, open_without_activity, won_this_month and created_this_month. Always exactly one row.
 * Built as SQL so the dashboard can fold it into a single statement with its other KPIs.
 */
export function leadCountsSelect(ctx: Ctx): SQL {
  const scope = leadScopeInline(ctx);
  return sql`(select
      count(*) filter (where ${leads.status} = 'open') as open,
      count(*) filter (where ${leads.status} = 'open' and ${WITHOUT_OPEN_ACTIVITY}) as open_without_activity,
      count(*) filter (where ${leads.stageId} in (select ${stages.id} from ${stages} where ${stages.companyId} = ${ctx.companyId} and ${stages.isWon} = true) and ${leads.wonAt} >= ${MONTH_START}) as won_this_month,
      count(*) filter (where ${leads.createdAt} >= ${MONTH_START}) as created_this_month
    from ${leads}
    where ${and(eq(leads.companyId, ctx.companyId), eq(leads.active, true), scope)})`;
}

/** Reads one row of leadCountsSelect from its raw column names. */
export function toLeadCounts(row: Record<string, unknown> | undefined): LeadCounts {
  return {
    open: Number(row?.open ?? 0),
    openWithoutActivity: Number(row?.open_without_activity ?? 0),
    wonThisMonth: Number(row?.won_this_month ?? 0),
    createdThisMonth: Number(row?.created_this_month ?? 0),
  };
}

/**
 * Lead KPIs for the dashboard. Every lead count goes through the crm visibility scope, so a user
 * only sees counts for leads they may see. Without crm.lead.read, every value is zero.
 * `counts` lets the dashboard pass the aggregate it already fetched in its combined statement; without it
 * this runs the aggregate itself. Either way: the aggregate plus one per-stage query.
 */
export async function leadKpis(ctx: Ctx, counts?: LeadCounts): Promise<LeadKpis> {
  const perm = requirePerm(ctx, 'crm.lead.read');
  if (!perm.ok) return EMPTY_LEAD_KPIS;

  const lc =
    counts ?? toLeadCounts((await ctx.tx.execute(sql`select * from ${leadCountsSelect(ctx)} as lc`)).rows[0]);

  const scope = leadScopeInline(ctx);
  const stageRows = await ctx.tx
    .select({
      stageId: stages.id,
      name: stages.name,
      position: stages.position,
      count: count(leads.id),
      daysInStage: sql<string>`coalesce(sum(extract(epoch from (now() - ${leads.stageEnteredAt})) / 86400), 0)`,
    })
    .from(stages)
    .leftJoin(
      leads,
      and(
        eq(leads.stageId, stages.id),
        eq(leads.companyId, ctx.companyId),
        eq(leads.active, true),
        eq(leads.status, 'open'),
        scope,
      ),
    )
    .where(eq(stages.companyId, ctx.companyId))
    .groupBy(stages.id, stages.name, stages.position)
    .orderBy(asc(stages.position));

  const openByStage = stageRows.map((r) => ({
    stageId: r.stageId,
    name: r.name,
    position: r.position,
    count: Number(r.count),
  }));
  const openTotal = openByStage.reduce((sum, s) => sum + s.count, 0);
  const daysTotal = stageRows.reduce((sum, r) => sum + Number(r.daysInStage), 0);

  return {
    openByStage,
    avgDaysInStage: openTotal > 0 ? daysTotal / openTotal : 0,
    openWithoutActivity: lc.openWithoutActivity,
    wonThisMonth: lc.wonThisMonth,
    createdThisMonth: lc.createdThisMonth,
    conversionRate: lc.createdThisMonth > 0 ? lc.wonThisMonth / lc.createdThisMonth : null,
  };
}
