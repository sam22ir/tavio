import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/core/db/client';
import { companies, users } from '@/core/db/schema';
import { companyModules } from '@/core/db/schema/tenancy';
import { MODULE_VERSION } from '@/core/tenancy/service';
import { createRule, listRules } from '@/modules/automation/service/rules';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { activityPlans } from '@/modules/chatter/schema';
import { leads, lostReasons, pipelines } from '../schema';
import { createLead, createLostReason, createPipeline, listStages, markLost, moveLead, saveStage } from '../service';
import { applyMourabahaTemplate } from './apply-mourabaha';
import { MOURABAHA_STAGES } from './mourabaha';

loadDevEnv();

vi.mock('@/modules/chatter/service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/chatter/service')>()),
  postMessage: vi.fn(async () => ({ ok: true, value: { id: '00000000-0000-4000-8000-000000000001' } })),
}));

const userId = randomUUID();
const companyId = randomUUID();
const PERMS = new Set(['crm.lead.read', 'crm.lead.write', 'crm.pipeline.manage', 'crm.leads.assign']);
const args: TenantArgs = { userId, companyId, dealerId: null, perms: PERMS, locale: 'fr' };

// The 13 stages of the earlier template: name, probability, won, folded.
const OLD_STAGES: [string, number, boolean, boolean][] = [
  ['Nouveau Lead', 10, false, false],
  ['Déjà contacté', 10, false, false],
  ['Ne répond pas', 5, false, false],
  ['Injoignable', 5, false, false],
  ["Demande d'information", 20, false, false],
  ['Qualifié', 30, false, false],
  ['Intéressé', 50, false, false],
  ['Orienté showroom', 50, false, false],
  ["En attente de l'envoi du dossier", 60, false, false],
  ['Dossier reçu', 80, false, false],
  ['Transmis BO', 100, true, false],
  ['Pas intéressé', 0, false, true],
  ['Non qualifié', 0, false, true],
];

const leadIds: Record<string, string> = {};

beforeAll(async () => {
  const db = getDb();
  await db.insert(users).values({ id: userId, name: 'Mourabaha Test', email: `mourabaha-${userId}@test.invalid` });
  await db.insert(companies).values({ id: companyId, legalName: 'Mourabaha Test', displayName: 'Mourabaha' });
  // Automation on, so the applier also writes its stage rules.
  await db.insert(companyModules).values({ companyId, moduleId: 'automation', version: MODULE_VERSION, enabled: true, enabledAt: new Date() });

  await withTenant(args, async (ctx) => {
    const pipeline = await createPipeline(ctx, 'Mourabaha');
    if (!pipeline.ok) throw new Error('pipeline');
    const ids = new Map<string, string>();
    for (const [position, [name, probability, isWon, fold]] of OLD_STAGES.entries()) {
      const saved = await saveStage(ctx, { pipelineId: pipeline.value.id, name, position, probability, isWon, fold, requirements: null });
      if (!saved.ok) throw new Error(`stage ${name}`);
      ids.set(name, saved.value.id);
    }
    // Rules of the earlier template: one for a renamed stage, one for a merged stage.
    for (const name of ['Transmis BO', 'Orienté showroom']) {
      const rule = await createRule(ctx, {
        kind: 'event',
        name: `Mourabaha: ${name}`,
        triggerEvent: 'crm.lead.stage_changed',
        conditions: [{ field: 'toStageId', op: 'eq', value: ids.get(name)! }],
        action: 'cancel_activity_plans',
        actionConfig: { entity: 'crm.lead', recordIdField: 'leadId' },
        active: true,
      });
      if (!rule.ok) throw new Error(`rule ${name}`);
    }
    const nonQualified = await createLostReason(ctx, { name: 'Non qualifié' });
    if (!nonQualified.ok) throw new Error('reason');

    const seed = async (key: string, stageName: string) => {
      const created = await createLead(ctx, { type: 'opportunity', name: key, pipelineId: pipeline.value.id, stageId: ids.get(stageName) });
      if (!created.ok) throw new Error(`lead ${key}`);
      leadIds[key] = created.value.id;
    };
    await seed('new', 'Nouveau Lead');
    await seed('contacted', 'Déjà contacté');
    await seed('showroom', 'Orienté showroom');
    await seed('waiting', "En attente de l'envoi du dossier");
    await seed('received', 'Dossier reçu');
    await seed('notInterested', 'Pas intéressé');
    await seed('nonQualifiedLost', 'Non qualifié');
    await seed('bo', 'Dossier reçu');
    const won = await moveLead(ctx, leadIds.bo!, ids.get('Transmis BO')!);
    if (!won.ok) throw new Error('won');
    const lost = await markLost(ctx, leadIds.nonQualifiedLost!, nonQualified.value.id);
    if (!lost.ok) throw new Error('lost');
  });
});

async function state() {
  return withTenant(args, async (ctx) => {
    const rows = await ctx.tx
      .select({ id: leads.id, name: leads.name, stageId: leads.stageId, status: leads.status, probability: leads.probability, lostReasonId: leads.lostReasonId, wonAt: leads.wonAt })
      .from(leads)
      .where(eq(leads.companyId, companyId));
    const reasons = await ctx.tx.select({ id: lostReasons.id, name: lostReasons.name }).from(lostReasons).where(eq(lostReasons.companyId, companyId));
    return { rows, reasons };
  });
}

describe('applyMourabahaTemplate on the earlier 13-stage template', { timeout: 180_000 }, () => {
  it('replaces the stages with the ten lead steps and moves every lead', async () => {
    const applied = await withTenant(args, (ctx) => applyMourabahaTemplate(ctx));
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const stages = await withTenant(args, (ctx) => listStages(ctx, applied.value.pipelineId));
    expect(stages.ok).toBe(true);
    if (!stages.ok) return;
    expect(stages.value.map((s) => s.name)).toEqual(MOURABAHA_STAGES.map((s) => s.name));
    expect(stages.value.filter((s) => s.isWon).map((s) => s.name)).toEqual(['Livré']);
    // The company is left with one pipeline: the Mourabaha one was merged into the default.
    const ps = await withTenant(args, (ctx) => ctx.tx.select({ id: pipelines.id }).from(pipelines).where(eq(pipelines.companyId, companyId)));
    expect(ps.map((p) => p.id)).toEqual([applied.value.pipelineId]);
    const stageName = new Map(stages.value.map((s) => [s.id, s.name]));

    const { rows, reasons } = await state();
    const reasonName = new Map(reasons.map((r) => [r.id, r.name]));
    const byName = new Map(rows.map((r) => [r.name, r]));
    const at = (key: string) => stageName.get(byName.get(key)!.stageId);

    expect(rows).toHaveLength(8);
    expect(at('new')).toBe('Nouveau lead');
    expect(at('contacted')).toBe('Nouveau lead');
    expect(at('showroom')).toBe('Intéressé');
    expect(at('waiting')).toBe('Préparation du dossier');
    expect(at('received')).toBe('Préparation du dossier');
    // Transmis BO is renamed and is no longer won: its lead is open again.
    expect(at('bo')).toBe('Dossier envoyé au back-office');
    expect(byName.get('bo')).toMatchObject({ status: 'open', wonAt: null, probability: 75 });
    // Exit stages become lost reasons.
    expect(byName.get('notInterested')?.status).toBe('lost');
    expect(reasonName.get(byName.get('notInterested')!.lostReasonId!)).toBe('Pas intéressé');
    expect(at('notInterested')).toBe('Nouveau lead');
    expect(byName.get('nonQualifiedLost')?.status).toBe('lost');
    expect(reasonName.get(byName.get('nonQualifiedLost')!.lostReasonId!)).toBe('Non qualifié');

    // One active rule per lead step, none left on an old stage name, and the back-office step launches the BO plan.
    const rules = await withTenant(args, (ctx) => listRules(ctx));
    const active = rules.filter((r) => r.active && r.name.startsWith('Mourabaha: ') && r.name !== 'Mourabaha: client answered');
    expect(active.map((r) => r.name).sort()).toEqual(MOURABAHA_STAGES.map((s) => `Mourabaha: ${s.name}`).sort());
    expect(rules.filter((r) => r.name === 'Mourabaha: Orienté showroom').every((r) => !r.active)).toBe(true);
    expect(rules.some((r) => r.name === 'Mourabaha: Transmis BO')).toBe(false);
    const boRule = active.find((r) => r.name === 'Mourabaha: Dossier envoyé au back-office');
    const boPlan = await withTenant(args, (ctx) =>
      ctx.tx.select({ id: activityPlans.id }).from(activityPlans).where(and(eq(activityPlans.companyId, companyId), eq(activityPlans.name, 'BO - Suivi back-office'))),
    );
    expect(JSON.stringify(boRule?.actionConfig)).toContain(boPlan[0]!.id);
    expect(JSON.stringify(boRule?.conditions)).toContain(byName.get('bo')!.stageId);

    const show = await withTenant(args, (ctx) =>
      ctx.tx.select({ active: activityPlans.active }).from(activityPlans).where(and(eq(activityPlans.companyId, companyId), eq(activityPlans.name, 'SHOW - Showroom'))),
    );
    expect(show.every((p) => !p.active)).toBe(true);
  });

  it('is a no-op on a second run', async () => {
    const before = await state();
    const rulesBefore = await withTenant(args, (ctx) => listRules(ctx));
    const again = await withTenant(args, (ctx) => applyMourabahaTemplate(ctx));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    const stages = await withTenant(args, (ctx) => listStages(ctx, again.value.pipelineId));
    expect(stages.ok && stages.value.map((s) => s.name)).toEqual(MOURABAHA_STAGES.map((s) => s.name));
    const after = await state();
    expect(after.rows.map((r) => [r.id, r.stageId, r.status]).sort()).toEqual(before.rows.map((r) => [r.id, r.stageId, r.status]).sort());
    const rulesAfter = await withTenant(args, (ctx) => listRules(ctx));
    expect(rulesAfter.map((r) => [r.id, r.name, r.active]).sort()).toEqual(rulesBefore.map((r) => [r.id, r.name, r.active]).sort());
  });
});
