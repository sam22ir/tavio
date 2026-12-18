// Read-only: shows what each person sees in the CRM, using their real role and permissions.
// Builds the same tenant context the app builds for them (role, permissions, lead-visibility rule) and reads through the
// normal services. Nothing is written. Never prints passwords, tokens or contact details, only counts and lead references.
// Run with: DATABASE_URL=... ./node_modules/.bin/tsx scripts/view-as.ts [email ...]
import { eq } from 'drizzle-orm';
import { getDb } from '../src/core/db/client';
import { withTenant } from '../src/core/db/tenant';
import { users } from '../src/core/db/schema/auth';
import { can } from '../src/core/perms';
import { listMyCompanies, loadTenantArgs } from '../src/core/tenancy/service';
import * as crm from '../src/modules/crm/service';
import { leadScopeMode } from '../src/modules/crm/service/teams';

const emails = process.argv.slice(2);

async function main(): Promise<void> {
  const db = getDb();
  const people = emails.length
    ? await Promise.all(emails.map(async (e) => (await db.select().from(users).where(eq(users.email, e)))[0]))
    : await db.select().from(users);
  for (const user of people) {
    if (!user) continue;
    const companies = await listMyCompanies(user.id);
    const company = companies[0];
    if (!company) continue;
    const tenant = await loadTenantArgs(user.id, company.id, 'en');
    if (!tenant.ok) {
      console.log(`${user.name}: no access (${tenant.error.message})`);
      continue;
    }
    const args = tenant.value;
    const view = await withTenant(args, async (ctx) => {
      const pipelines = await crm.listPipelines(ctx);
      // Every pipeline, so the numbers do not depend on which one is the default.
      const list = await crm.listLeads(ctx, { q: '', filters: {}, page: 1, pageSize: 1, sort: 'createdAt', dir: 'desc' });
      const counts = await crm.leadCountsByPipeline(ctx);
      const all = pipelines.ok ? pipelines.value : [];
      const opens = crm.pickPipeline(all, counts.ok ? counts.value : {});
      const wouldSee = opens ? `${opens.name} (${counts.ok ? (counts.value[opens.id] ?? 0) : 0} leads)` : 'none';
      let boardTotal = 0;
      for (const p of pipelines.ok ? pipelines.value : []) {
        const board = await crm.leadsByStage(ctx, p.id);
        if (board.ok) boardTotal += board.value.reduce((n, g) => n + g.leads.length, 0);
      }
      const targets = await crm.listAssignTargets(ctx);
      const kpi = await crm.scopedLeadCount(ctx);
      const mine = await ctx.tx.execute(
        (await import('drizzle-orm')).sql`select count(*)::int as n from leads where salesperson_id = ${ctx.userId}`,
      );
      return {
        listTotal: list.ok ? list.value.total : `error ${list.error.code}`,
        boardOpensOn: wouldSee,
        boardTotal,
        kpiTotal: kpi.ok ? kpi.value : 'n/a',
        assignedToThem: (mine as unknown as { rows: { n: number }[] }).rows?.[0]?.n ?? 'n/a',
        canAssign: can(ctx.perms, 'crm.leads.assign'),
        canWriteLeads: can(ctx.perms, 'crm.lead.write'),
        assignTargets: targets.ok ? `${targets.value.members.length} people, ${targets.value.teams.length} teams` : 'n/a',
      };
    });
    console.log(`\n${user.name} [${[...args.perms].slice(0, 2).join(',')}${args.perms.size > 2 ? ',…' : ''}] scope=${leadScopeMode(args.perms)}`);
    console.log(view);
  }
  process.exit(0);
}

void main();
