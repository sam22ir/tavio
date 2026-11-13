import { cache } from 'react';
import { sql } from 'drizzle-orm';
import type { Locale } from '@/core/ctx';
import { withPageCtx } from '@/core/actions/page-ctx';
import { dashboardKpis } from '@/core/dashboard/kpis';
import { dueTodayAndOverdue } from '@/core/dashboard/due-list';
import { myOpenActivities } from '@/modules/chatter/service';
import { loadShell } from '@/ui/shell/load-shell';

/** Names typed in capitals ("SAMIR SAADI") read as shouting in a greeting; title-case them. */
function displayName(raw: string, locale: string): string {
  if (raw !== raw.toLocaleUpperCase(locale) || raw === raw.toLocaleLowerCase(locale)) return raw;
  return raw
    .toLocaleLowerCase(locale)
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase(locale));
}

/**
 * Everything the dashboard's data blocks show, read in one tenant transaction. Memoised per request, so the greeting,
 * the KPI tiles, the "needs you" panel and the pipeline panel (separate Suspense boundaries) share one fetch.
 */
export const loadDashboardData = cache(async (locale: Locale) => {
  const shell = await loadShell(locale);
  const creditOn = shell.enabledModules.has('credit_sales');
  return withPageCtx(async (ctx) => {
    // users is not readable by the app role; member_directory is the tenant-scoped view of members.
    const [member] = await ctx.tx
      .select({ name: sql<string>`member_directory.name` })
      .from(sql`member_directory`)
      .where(sql`member_directory.user_id = ${ctx.userId} and member_directory.company_id = ${ctx.companyId}`);
    return {
      name: displayName(member?.name?.trim() || shell.email.split('@')[0] || shell.email, locale),
      kpis: await dashboardKpis(ctx, { modules: shell.enabledModules }),
      due: creditOn ? await dueTodayAndOverdue(ctx, 5) : [],
      activities: await myOpenActivities(ctx, 100),
    };
  });
});
