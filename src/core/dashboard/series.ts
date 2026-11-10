import { and, count, eq, gte, inArray, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { creditPayments } from '@/modules/credit_sales/schema';
import { leads, stages } from '@/modules/crm/schema';
import { leadScope } from '@/modules/crm/service';
import {
  fillMonths,
  fillWeeks,
  monthKeys,
  weekKeys,
  type MonthPoint,
  type WeekCount,
  type WeekPoint,
} from './series-buckets';

export const WEEKS_SHOWN = 8;
export const MONTHS_SHOWN = 6;

const ALGIERS = sql`'Africa/Algiers'`;

/** Leads created and won per week for the last 8 weeks, zero-filled. Respects the crm visibility scope; all zeros without crm.lead.read. */
export async function leadsWeeklySeries(ctx: Ctx, now: Date = new Date()): Promise<WeekPoint[]> {
  const keys = weekKeys(now, WEEKS_SHOWN);
  if (!requirePerm(ctx, 'crm.lead.read').ok) return fillWeeks(keys, []);

  const scope = await leadScope(ctx);
  const weekStart = sql`(date_trunc('week', now() at time zone ${ALGIERS}) - interval '${sql.raw(String(WEEKS_SHOWN - 1))} weeks') at time zone ${ALGIERS}`;
  const weekOf = (col: typeof leads.createdAt | typeof leads.wonAt) =>
    sql<string>`to_char(date_trunc('week', ${col} at time zone ${ALGIERS}), 'YYYY-MM-DD')`;

  const wonStages = ctx.tx
    .select({ id: stages.id })
    .from(stages)
    .where(and(eq(stages.companyId, ctx.companyId), eq(stages.isWon, true)));

  const created = ctx.tx
    .select({ kind: sql<string>`'created'::text`.as('kind'), week: weekOf(leads.createdAt).as('week'), n: count().as('n') })
    .from(leads)
    .where(and(eq(leads.companyId, ctx.companyId), eq(leads.active, true), scope, gte(leads.createdAt, weekStart)))
    .groupBy(weekOf(leads.createdAt));
  // "Won" matches leadKpis.wonThisMonth: the lead sits in a won stage and has a won_at date.
  const won = ctx.tx
    .select({ kind: sql<string>`'won'::text`.as('kind'), week: weekOf(leads.wonAt).as('week'), n: count().as('n') })
    .from(leads)
    .where(
      and(
        eq(leads.companyId, ctx.companyId),
        eq(leads.active, true),
        scope,
        inArray(leads.stageId, wonStages),
        gte(leads.wonAt, weekStart),
      ),
    )
    .groupBy(weekOf(leads.wonAt));

  const rows = await unionAll(created, won);
  return fillWeeks(
    keys,
    rows.map((r): WeekCount => ({ kind: r.kind === 'won' ? 'won' : 'created', week: r.week, n: Number(r.n) })),
  );
}

/** Posted credit payments per month for the last 6 months, in cents, zero-filled. Same definition as kpis.collectedThisMonthCents. */
export async function collectedMonthlySeries(ctx: Ctx, now: Date = new Date()): Promise<MonthPoint[]> {
  const keys = monthKeys(now, MONTHS_SHOWN);
  const monthStart = sql`(date_trunc('month', now() at time zone ${ALGIERS}) - interval '${sql.raw(String(MONTHS_SHOWN - 1))} months') at time zone ${ALGIERS}`;
  const monthOf = sql<string>`to_char(date_trunc('month', ${creditPayments.receivedAt} at time zone ${ALGIERS}), 'YYYY-MM')`;

  const rows = await ctx.tx
    .select({ month: monthOf, total: sql<string>`coalesce(sum(${creditPayments.amountCents}), 0)` })
    .from(creditPayments)
    .where(
      and(
        eq(creditPayments.companyId, ctx.companyId),
        eq(creditPayments.state, 'posted'),
        gte(creditPayments.receivedAt, monthStart),
      ),
    )
    .groupBy(monthOf);

  return fillMonths(
    keys,
    rows.map((r) => ({ month: r.month, cents: BigInt(r.total) })),
  );
}
