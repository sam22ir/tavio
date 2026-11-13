import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { companyModules } from '@/core/db/schema';
import { creditContracts, creditInstallments, creditPayments } from '@/modules/credit_sales/schema';
import { activities } from '@/modules/chatter/schema';
import { todayIso } from '@/modules/chatter/service';
import { can } from '@/core/perms';
import { EMPTY_LEAD_KPIS, leadCountsSelect, leadKpis, toLeadCounts, type LeadKpis } from './lead-kpis';

export interface DashboardKpis {
  dueTodayCents: bigint;
  dueTodayCount: number;
  overdueCents: bigint;
  overdueCount: number;
  collectedThisMonthCents: bigint;
  activeContracts: number;
  openLeads: number;
  /** Open activities of the current user whose due date has passed. */
  overdueActivities: number;
  leads: LeadKpis;
}

const ZERO_KPIS: DashboardKpis = {
  dueTodayCents: 0n,
  dueTodayCount: 0,
  overdueCents: 0n,
  overdueCount: 0,
  collectedThisMonthCents: 0n,
  activeContracts: 0,
  openLeads: 0,
  overdueActivities: 0,
  leads: EMPTY_LEAD_KPIS,
};

/** Enabled module ids for the current company, read inside the tenant transaction. */
async function enabledModuleIds(ctx: Ctx): Promise<Set<string>> {
  const rows = await ctx.tx
    .select({ moduleId: companyModules.moduleId })
    .from(companyModules)
    .where(and(eq(companyModules.companyId, ctx.companyId), eq(companyModules.enabled, true)));
  return new Set(rows.map((r) => r.moduleId));
}

/**
 * Dashboard KPIs for the active company. A value whose module is disabled is 0.
 * Due today and overdue cover unpaid installments of active contracts.
 *
 * Every counter comes from one statement (a cross join of single-row aggregate derived tables), then the per-stage
 * lead breakdown is one more query. `opts.modules` is the company's enabled module ids when the caller already has
 * them (the shell does); otherwise they are read in the same transaction.
 */
export async function dashboardKpis(ctx: Ctx, opts: { modules?: ReadonlySet<string> } = {}): Promise<DashboardKpis> {
  const modules = opts.modules ?? (await enabledModuleIds(ctx));
  const kpis: DashboardKpis = { ...ZERO_KPIS };
  const creditOn = modules.has('credit_sales');
  const crmOn = modules.has('crm') && can(ctx.perms, 'crm.lead.read');

  const froms: SQL[] = [
    sql`(select count(*) as overdue_activities from ${activities} where ${activities.assigneeId} = ${ctx.userId} and ${activities.doneAt} is null and ${activities.dueDate} < ${todayIso()}) as act`,
  ];
  if (creditOn) {
    froms.push(
      sql`(select
          coalesce(sum(case when ${creditInstallments.dueDate} = current_date then ${creditInstallments.amountCents} - ${creditInstallments.paidCents} else 0 end), 0) as due_today,
          count(*) filter (where ${creditInstallments.dueDate} = current_date) as due_today_count,
          coalesce(sum(case when ${creditInstallments.dueDate} < current_date then ${creditInstallments.amountCents} - ${creditInstallments.paidCents} else 0 end), 0) as overdue,
          count(*) filter (where ${creditInstallments.dueDate} < current_date) as overdue_count
        from ${creditInstallments}
        inner join ${creditContracts} on ${creditContracts.id} = ${creditInstallments.contractId}
        where ${creditInstallments.companyId} = ${ctx.companyId}
          and ${creditContracts.state} = 'active'
          and ${creditInstallments.paidCents} < ${creditInstallments.amountCents}
          and ${creditInstallments.dueDate} <= current_date) as inst`,
      sql`(select coalesce(sum(${creditPayments.amountCents}), 0) as collected from ${creditPayments}
          where ${creditPayments.companyId} = ${ctx.companyId} and ${creditPayments.state} = 'posted'
            and ${creditPayments.receivedAt} >= date_trunc('month', now())) as pay`,
      sql`(select count(*) as active_contracts from ${creditContracts}
          where ${creditContracts.companyId} = ${ctx.companyId} and ${creditContracts.state} = 'active') as con`,
    );
  }
  if (crmOn) froms.push(sql`${leadCountsSelect(ctx)} as lc`);

  const result = await ctx.tx.execute(sql`select * from ${sql.join(froms, sql` cross join `)}`);
  const row = result.rows[0] as Record<string, unknown> | undefined;

  kpis.overdueActivities = Number(row?.overdue_activities ?? 0);
  if (creditOn) {
    kpis.dueTodayCents = BigInt((row?.due_today as string | undefined) ?? 0);
    kpis.dueTodayCount = Number(row?.due_today_count ?? 0);
    kpis.overdueCents = BigInt((row?.overdue as string | undefined) ?? 0);
    kpis.overdueCount = Number(row?.overdue_count ?? 0);
    kpis.collectedThisMonthCents = BigInt((row?.collected as string | undefined) ?? 0);
    kpis.activeContracts = Number(row?.active_contracts ?? 0);
  }
  if (crmOn) {
    const counts = toLeadCounts(row);
    kpis.openLeads = counts.open;
    kpis.leads = await leadKpis(ctx, counts);
  }

  return kpis;
}
