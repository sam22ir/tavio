import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '@/core/db/client';
import { companies, users } from '@/core/db/schema';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { automationRules } from '@/modules/automation/schema';
import { createRule } from '@/modules/automation/service/rules';
import { LEAD_STAGES, leads, lostReasons, pipelines, stages } from '../schema';
import { consolidateLeadPipeline, createLead, moveLead } from '../service';

loadDevEnv();

vi.mock('@/modules/chatter/service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/chatter/service')>()),
  postMessage: vi.fn(async () => ({ ok: true, value: { id: '00000000-0000-4000-8000-000000000001' } })),
}));

const PERMS = new Set(['crm.lead.read', 'crm.lead.write', 'crm.pipeline.manage', 'crm.leads.assign']);
const STEP_NAMES = LEAD_STAGES.map((s) => s.names.fr);
const FIVE_DAYS_AGO = new Date(Date.now() - 5 * 86_400_000);

// The earlier four-stage default pipeline, as a company created in each language stored it.
const LEGACY: Record<'fr' | 'en' | 'ar', [string, string, string, string]> = {
  fr: ['Nouveau', 'Qualifié', 'Proposition', 'Gagné'],
  en: ['New', 'Qualified', 'Proposal', 'Won'],
  ar: ['جديد', 'مؤهل', 'عرض', 'مربوح'],
};

async function seedCompany(locale: 'fr' | 'en' | 'ar') {
  const userId = randomUUID();
  const companyId = randomUUID();
  const db = getDb();
  await db.insert(users).values({ id: userId, name: 'Lead steps', email: `lead-steps-${userId}@test.invalid` });
  await db.insert(companies).values({ id: companyId, legalName: `Lead steps ${locale}`, displayName: 'Lead steps' });
  const args: TenantArgs = { userId, companyId, dealerId: null, perms: PERMS, locale };

  const ids = await withTenant(args, async (ctx) => {
    const insertPipeline = async (name: string, isDefault: boolean, stageNames: string[], wonIndex: number) => {
      const [p] = await ctx.tx.insert(pipelines).values({ companyId, name, isDefault, createdBy: userId }).returning({ id: pipelines.id });
      const rows = await ctx.tx
        .insert(stages)
        .values(stageNames.map((n, position) => ({ companyId, pipelineId: p!.id, name: n, position, probability: 10, isWon: position === wonIndex, createdBy: userId })))
        .returning({ id: stages.id, name: stages.name });
      return { pipelineId: p!.id, stage: new Map(rows.map((r) => [r.name, r.id])) };
    };
    const [newName, qualifiedName, proposalName, wonName] = LEGACY[locale];
    const sales = await insertPipeline('Sales', true, LEGACY[locale], 3);
    const mourabaha = await insertPipeline('Mourabaha', false, ['Nouveau Lead', 'Qualifié', 'Pas intéressé', 'Transmis BO'], 3);

    const lead = async (name: string, pipelineId: string, stageId: string) => {
      const created = await createLead(ctx, { type: 'opportunity', name, pipelineId, stageId });
      if (!created.ok) throw new Error(created.error.message);
      return created.value.id;
    };
    const out = {
      salesNewStage: sales.stage.get(newName)!,
      mourabahaPipeline: mourabaha.pipelineId,
      newLead: await lead('new', sales.pipelineId, sales.stage.get(newName)!),
      qualifiedLead: await lead('qualified', sales.pipelineId, sales.stage.get(qualifiedName)!),
      proposalLead: await lead('proposal', sales.pipelineId, sales.stage.get(proposalName)!),
      wonLead: await lead('won', sales.pipelineId, sales.stage.get(proposalName)!),
      mQualifiedLead: await lead('m-qualified', mourabaha.pipelineId, mourabaha.stage.get('Qualifié')!),
      mExitLead: await lead('m-exit', mourabaha.pipelineId, mourabaha.stage.get('Pas intéressé')!),
      ruleId: '',
    };
    const won = await moveLead(ctx, out.wonLead, sales.stage.get(wonName)!);
    if (!won.ok) throw new Error('won');
    await ctx.tx.update(leads).set({ stageEnteredAt: FIVE_DAYS_AGO }).where(eq(leads.companyId, companyId));

    const rule = await createRule(ctx, {
      kind: 'event',
      name: 'Mourabaha: Qualifié',
      triggerEvent: 'crm.lead.stage_changed',
      conditions: [{ field: 'toStageId', op: 'eq', value: mourabaha.stage.get('Qualifié')! }],
      action: 'cancel_activity_plans',
      actionConfig: { entity: 'crm.lead', recordIdField: 'leadId' },
      active: true,
    });
    if (!rule.ok) throw new Error('rule');
    out.ruleId = rule.value.id;
    return out;
  });
  return { args, companyId, ids };
}

async function snapshot(args: TenantArgs, companyId: string) {
  return withTenant(args, async (ctx) => {
    const ps = await ctx.tx.select({ id: pipelines.id, isDefault: pipelines.isDefault }).from(pipelines).where(eq(pipelines.companyId, companyId));
    const ss = await ctx.tx
      .select({ id: stages.id, name: stages.name, position: stages.position, isWon: stages.isWon, pipelineId: stages.pipelineId })
      .from(stages)
      .where(eq(stages.companyId, companyId));
    const ls = await ctx.tx
      .select({ id: leads.id, pipelineId: leads.pipelineId, stageId: leads.stageId, status: leads.status, wonAt: leads.wonAt, stageEnteredAt: leads.stageEnteredAt, lostReasonId: leads.lostReasonId })
      .from(leads)
      .where(eq(leads.companyId, companyId));
    const rs = await ctx.tx.select({ id: lostReasons.id, name: lostReasons.name }).from(lostReasons).where(eq(lostReasons.companyId, companyId));
    const rules = await ctx.tx.select({ id: automationRules.id, active: automationRules.active }).from(automationRules).where(eq(automationRules.companyId, companyId));
    return { ps, ss, ls, rs, rules };
  });
}

describe.each(['fr', 'en', 'ar'] as const)('consolidateLeadPipeline on an existing %s company', (locale) => {
  it('keeps one pipeline on the ten steps and keeps every lead where it belongs', { timeout: 120_000 }, async () => {
    const { args, companyId, ids } = await seedCompany(locale);

    const result = await withTenant(args, (ctx) => consolidateLeadPipeline(ctx, { requirements: false }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { ps, ss, ls, rs, rules } = await snapshot(args, companyId);

    expect(ps).toEqual([{ id: result.value.pipelineId, isDefault: true }]);
    const ordered = ss.filter((s) => s.pipelineId === result.value.pipelineId).sort((a, b) => a.position - b.position);
    expect(ordered.map((s) => s.name)).toEqual(STEP_NAMES);
    expect(ordered.filter((s) => s.isWon).map((s) => s.name)).toEqual(['Livré']);
    // The old "New" stage is renamed in place.
    expect(ordered[0]!.id).toBe(ids.salesNewStage);

    const stageName = new Map(ss.map((s) => [s.id, s.name]));
    const lead = (id: string) => ls.find((l) => l.id === id)!;
    expect(ls).toHaveLength(6);
    expect(ls.every((l) => l.pipelineId === result.value.pipelineId)).toBe(true);
    expect(stageName.get(lead(ids.newLead).stageId)).toBe('Nouveau lead');
    expect(stageName.get(lead(ids.qualifiedLead).stageId)).toBe('Qualifié');
    expect(stageName.get(lead(ids.proposalLead).stageId)).toBe('Intéressé');
    expect(stageName.get(lead(ids.wonLead).stageId)).toBe('Livré');
    expect(lead(ids.wonLead).status).toBe('won');
    expect(lead(ids.wonLead).wonAt).not.toBeNull();
    expect(stageName.get(lead(ids.mQualifiedLead).stageId)).toBe('Qualifié');
    // Days in stage survive a rename and a move to the same step in the kept pipeline.
    expect(lead(ids.newLead).stageEnteredAt).toEqual(FIVE_DAYS_AGO);
    expect(lead(ids.mQualifiedLead).stageEnteredAt).toEqual(FIVE_DAYS_AGO);
    // Proposal is a different step, so its clock restarts.
    expect(lead(ids.proposalLead).stageEnteredAt.getTime()).toBeGreaterThan(FIVE_DAYS_AGO.getTime());
    // Exit stages become a lost reason.
    expect(lead(ids.mExitLead).status).toBe('lost');
    expect(rs.find((r) => r.id === lead(ids.mExitLead).lostReasonId)?.name).toBe('Pas intéressé');
    // The rule on the deleted pipeline's stage is switched off.
    expect(rules.find((r) => r.id === ids.ruleId)?.active).toBe(false);

    // A second run changes nothing.
    const again = await withTenant(args, (ctx) => consolidateLeadPipeline(ctx, { requirements: false }));
    expect(again.ok && again.value.merged).toEqual([]);
    const after = await snapshot(args, companyId);
    expect(after.ss.map((s) => [s.id, s.name, s.position]).sort()).toEqual(ss.map((s) => [s.id, s.name, s.position]).sort());
    expect(after.ls.map((l) => [l.id, l.stageId, l.status, l.stageEnteredAt.getTime()]).sort()).toEqual(
      ls.map((l) => [l.id, l.stageId, l.status, l.stageEnteredAt.getTime()]).sort(),
    );
  });
});
