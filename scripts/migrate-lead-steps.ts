// Puts every company's CRM on one pipeline with the ten lead steps (consolidateLeadPipeline): older stage names
// are renamed or merged, other pipelines are merged into the default one and deleted, and leads keep their step.
// Dry run by default: each company runs in its own transaction, which is rolled back, and the report is printed.
// Pass --apply to commit. Pass --company <id> to run one company. Safe to run again.
// Each company is attributed to its owner (audit rows). Companies without an active owner are skipped.
// Run with: DATABASE_URL=... ./node_modules/.bin/tsx scripts/migrate-lead-steps.ts [--apply] [--company <id>]
import { and, asc, count, eq } from 'drizzle-orm';
import { getDb } from '../src/core/db/client';
import { companies, memberships, roles } from '../src/core/db/schema';
import { withTenant } from '../src/core/db/tenant';
import { leads, pipelines, stages } from '../src/modules/crm/schema';
import { consolidateLeadPipeline, type ConsolidateReport, type LeadStepsReport } from '../src/modules/crm/service';

const apply = process.argv.includes('--apply');
const onlyCompany = (() => {
  const i = process.argv.indexOf('--company');
  return i >= 0 ? process.argv[i + 1] : undefined;
})();
const PERMS = new Set(['crm.lead.read', 'crm.lead.write', 'crm.pipeline.manage', 'crm.leads.assign']);

interface Outcome {
  report: ConsolidateReport;
  /** Open, won and lost leads per stage of the kept pipeline, in board order. */
  perStage: { name: string; open: number; won: number; lost: number }[];
}

class DryRun extends Error {
  constructor(readonly outcome: Outcome) {
    super('dry run');
  }
}

function changed(r: LeadStepsReport): boolean {
  return r.renamed.length > 0 || r.retired.length > 0 || r.reopened > 0;
}

function describeSteps(r: LeadStepsReport, indent: string, merged = false): string[] {
  const out: string[] = [];
  for (const x of r.renamed) out.push(`${indent}rename  ${x.from} -> ${x.to}`);
  for (const x of r.retired) out.push(`${indent}retire  ${x.from} -> ${x.to} (${x.leads} lead(s)${x.lost ? `, ${x.lost} marked lost` : ''})`);
  if (r.reopened) out.push(`${indent}reopen  ${r.reopened} won lead(s) whose stage is no longer won`);
  if (r.custom.length) {
    out.push(
      merged
        ? `${indent}custom stages deleted with the pipeline, their leads go to Nouveau lead: ${r.custom.join(', ')}`
        : `${indent}custom stages kept after the steps: ${r.custom.join(', ')}`,
    );
  }
  return out;
}

async function main(): Promise<void> {
  const db = getDb();
  const rows = await db
    .selectDistinct({ companyId: pipelines.companyId, name: companies.displayName })
    .from(pipelines)
    .innerJoin(companies, eq(companies.id, pipelines.companyId));
  const targets = onlyCompany ? rows.filter((r) => r.companyId === onlyCompany) : rows;
  console.log(`${apply ? 'APPLY' : 'DRY RUN'}: ${targets.length} compan${targets.length === 1 ? 'y' : 'ies'} with a CRM pipeline`);

  let done = 0;
  let unchanged = 0;
  let skipped = 0;
  let failed = 0;
  const skippedWithLeads: string[] = [];
  for (const c of targets) {
    const [owner] = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.companyId, c.companyId), eq(memberships.status, 'active'), eq(roles.key, 'owner')))
      .limit(1);
    const [leadCount] = await db.select({ n: count() }).from(leads).where(eq(leads.companyId, c.companyId));
    if (!owner) {
      skipped += 1;
      if (Number(leadCount?.n ?? 0) > 0) skippedWithLeads.push(`${c.name} (${c.companyId}), ${Number(leadCount?.n)} lead(s)`);
      continue;
    }

    let outcome: Outcome;
    try {
      outcome = await withTenant({ userId: owner.userId, companyId: c.companyId, dealerId: null, perms: PERMS, locale: 'fr' }, async (ctx) => {
        const result = await consolidateLeadPipeline(ctx, { requirements: false });
        if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
        const rows = await ctx.tx
          .select({ name: stages.name, status: leads.status, n: count(leads.id) })
          .from(stages)
          .leftJoin(leads, eq(leads.stageId, stages.id))
          .where(eq(stages.pipelineId, result.value.pipelineId))
          .groupBy(stages.id, stages.name, stages.position, leads.status)
          .orderBy(asc(stages.position));
        const perStage: Outcome['perStage'] = [];
        for (const r of rows) {
          let entry = perStage.find((x) => x.name === r.name);
          if (!entry) {
            entry = { name: r.name, open: 0, won: 0, lost: 0 };
            perStage.push(entry);
          }
          if (r.status === 'open' || r.status === 'won' || r.status === 'lost') entry[r.status] += Number(r.n);
        }
        const value = { report: result.value, perStage };
        if (!apply) throw new DryRun(value);
        return value;
      });
    } catch (e) {
      if (e instanceof DryRun) {
        outcome = e.outcome;
      } else {
        failed += 1;
        console.log(`\n✗ ${c.name} (${c.companyId}): ${e instanceof Error ? e.message : String(e)}`);
        continue;
      }
    }

    const { report, perStage } = outcome;
    if (!changed(report.steps) && report.merged.length === 0 && report.steps.custom.length === 0) {
      unchanged += 1;
      continue;
    }
    done += 1;
    console.log(`\n${c.name} (${c.companyId}), ${Number(leadCount?.n ?? 0)} lead(s)`);
    for (const l of describeSteps(report.steps, '  ')) console.log(l);
    for (const m of report.merged) {
      console.log(`  merge pipeline "${m.name}" into the default and delete it: ${m.leads} lead(s)${m.teamUserIds ? `, website assignees: ${m.teamUserIds}` : ''}`);
      for (const l of describeSteps(m.steps, '    ', true)) console.log(l);
    }
    if (report.rulesDeactivated) console.log(`  automation rules switched off (stages of a deleted pipeline): ${report.rulesDeactivated}`);
    console.log('  board after:');
    for (const st of perStage) {
      const extra = [st.won ? `${st.won} won` : '', st.lost ? `${st.lost} lost` : ''].filter(Boolean).join(', ');
      console.log(`    ${st.name}: ${st.open} open${extra ? ` (${extra})` : ''}`);
    }
  }

  if (skippedWithLeads.length) console.log(`\nSkipped, no active owner but has leads:\n  ${skippedWithLeads.join('\n  ')}`);
  console.log(`\n${apply ? 'Applied' : 'Would change'}: ${done}. Already on the ten steps: ${unchanged}. No owner, skipped: ${skipped}. Failed: ${failed}.`);
  if (!apply) console.log('Nothing was written. Run again with --apply to commit.');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
