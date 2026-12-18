import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { audit } from '@/core/audit';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { postMessage } from '@/modules/chatter/service';
import { LEAD_STAGE_ALIASES, stepName, type StageAlias } from '../lead-steps';
import { LEAD_STAGES, leads, lostReasons, pipelines, stages, type LeadStageKey } from '../schema';
import { createLostReason } from './lost-reasons';
import { deleteStage, ensureDefaultPipeline, saveStage } from './pipeline';
import { PIPELINE_PERM } from './teams';

const LEAD_ENTITY = 'crm.lead';
// Temporary stage positions while a pipeline is rewritten. Above any real position.
const TEMP_POSITION_BASE = 5000;
const WON_NAME = stepName('delivered');
const FIRST_KEY: LeadStageKey = 'new';

export interface LeadStepsReport {
  /** Stage renamed in place: old name to new name. */
  renamed: { from: string; to: string }[];
  /** Stage deleted after its leads moved: merges go to a step, exits go to the first step as lost. */
  retired: { from: string; to: string; leads: number; lost: number }[];
  /** Won leads reopened because their stage is no longer the won stage. */
  reopened: number;
  /** Stages that are not lead steps. They stay, after the ten steps. */
  custom: string[];
}

export interface ConsolidateReport {
  pipelineId: string;
  steps: LeadStepsReport;
  /** Pipelines merged into the kept one and deleted. */
  merged: { name: string; leads: number; steps: LeadStepsReport; teamUserIds: number }[];
  rulesDeactivated: number;
}

/** Finds a lost reason by name (reactivating it) or creates it. */
export async function ensureLostReason(ctx: Ctx, name: string): Promise<Result<{ id: string }>> {
  const [found] = await ctx.tx
    .select({ id: lostReasons.id, active: lostReasons.active })
    .from(lostReasons)
    .where(and(eq(lostReasons.companyId, ctx.companyId), eq(lostReasons.name, name)))
    .limit(1);
  if (!found) return createLostReason(ctx, { name });
  if (!found.active) {
    await ctx.tx.update(lostReasons).set({ active: true }).where(eq(lostReasons.id, found.id));
    await audit(ctx, { entity: 'crm.lost_reason', recordId: found.id, action: 'update', before: { active: false }, after: { active: true } });
  }
  return ok({ id: found.id });
}

/**
 * Rewrites one pipeline's stages to the ten lead steps, in order, with Livré as the only won stage.
 * Known older names are renamed, merged or turned into lost reasons (LEAD_STAGE_ALIASES); custom stages stay
 * after the steps. Leads are written directly with an audit row and no events, so no automation fires.
 * With requirements = false, the stages keep the requirement hints they already have.
 * Safe to run again: a pipeline already on the ten steps is left as it is.
 */
export async function syncLeadSteps(
  ctx: Ctx,
  pipelineId: string,
  opts: { requirements: boolean },
): Promise<Result<{ stageIds: Map<LeadStageKey, string>; report: LeadStepsReport }>> {
  const perm = requirePerm(ctx, PIPELINE_PERM);
  if (!perm.ok) return perm;
  const report: LeadStepsReport = { renamed: [], retired: [], reopened: 0, custom: [] };

  const load = () =>
    ctx.tx
      .select({ id: stages.id, name: stages.name, isWon: stages.isWon, requirements: stages.requirements })
      .from(stages)
      .where(and(eq(stages.companyId, ctx.companyId), eq(stages.pipelineId, pipelineId)))
      .orderBy(asc(stages.position));

  // Renames first, so the passes below match by the French step name. A rename onto a name already taken
  // becomes a merge into that stage.
  const before = await load();
  const names = new Set(before.map((s) => s.name));
  const toRetire: { id: string; name: string; alias: StageAlias }[] = [];
  for (const alias of LEAD_STAGE_ALIASES) {
    const found = before.find((s) => s.name === alias.name);
    if (!found) continue;
    if (alias.kind !== 'rename') {
      toRetire.push({ id: found.id, name: found.name, alias });
      continue;
    }
    const newName = stepName(alias.to);
    if (names.has(newName)) {
      toRetire.push({ id: found.id, name: found.name, alias: { name: alias.name, kind: 'merge', to: alias.to } });
      continue;
    }
    await ctx.tx.update(stages).set({ name: newName, updatedAt: new Date() }).where(eq(stages.id, found.id));
    await audit(ctx, { entity: 'crm.stage', recordId: found.id, action: 'update', before: { name: found.name }, after: { name: newName } });
    names.delete(found.name);
    names.add(newName);
    report.renamed.push({ from: found.name, to: newName });
  }

  // Pass 1 moves every stage to a temporary position and clears is_won, so the final positions and the
  // single won stage never collide with what is already there.
  const current = await load();
  const demoted: { id: string; name: string }[] = [];
  for (const [index, s] of current.entries()) {
    await ctx.tx.update(stages).set({ position: TEMP_POSITION_BASE + index, isWon: false }).where(eq(stages.id, s.id));
    if (s.isWon && s.name !== WON_NAME) {
      demoted.push({ id: s.id, name: before.find((b) => b.id === s.id)?.name ?? s.name });
    }
  }

  // Pass 2 writes the ten steps in order, matched by name.
  const stageIds = new Map<LeadStageKey, string>();
  for (const [position, step] of LEAD_STAGES.entries()) {
    const found = current.find((s) => s.name === step.names.fr);
    const saved = await saveStage(ctx, {
      pipelineId,
      id: found?.id,
      name: step.names.fr,
      position,
      probability: step.probability,
      isWon: step.isWon,
      fold: false,
      requirements: opts.requirements ? step.requirements : (found?.requirements ?? null),
    });
    if (!saved.ok) return saved;
    stageIds.set(step.key, saved.value.id);
  }

  for (const d of demoted) {
    const reopened = await reopenWonLeads(ctx, d.id, d.name);
    if (!reopened.ok) return reopened;
    report.reopened += reopened.value;
  }

  const firstId = stageIds.get(FIRST_KEY);
  if (!firstId) return err('INTERNAL', 'Missing first step');
  for (const { id, name, alias } of toRetire) {
    let moved: Result<{ leads: number; lost: number }>;
    let to: string;
    if (alias.kind === 'exit') {
      const reason = await ensureLostReason(ctx, alias.lostReason);
      if (!reason.ok) return reason;
      moved = await handOverLeads(ctx, id, name, { stageId: firstId, lostReasonId: reason.value.id });
      to = stepName(FIRST_KEY);
    } else {
      const targetId = stageIds.get(alias.to);
      if (!targetId) return err('INTERNAL', `Missing step ${alias.to}`);
      moved = await handOverLeads(ctx, id, name, { stageId: targetId });
      to = stepName(alias.to);
    }
    if (!moved.ok) return moved;
    const deleted = await deleteStage(ctx, pipelineId, id);
    if (!deleted.ok) return deleted;
    report.retired.push({ from: name, to, leads: moved.value.leads, lost: moved.value.lost });
  }

  // Custom stages stay, after the ten steps.
  const stepIds = new Set(stageIds.values());
  let next = LEAD_STAGES.length;
  for (const s of await load()) {
    if (stepIds.has(s.id)) continue;
    await ctx.tx.update(stages).set({ position: next }).where(eq(stages.id, s.id));
    next += 1;
    report.custom.push(s.name);
  }

  return ok({ stageIds, report });
}

/**
 * Leaves the company with one pipeline on the ten lead steps: the default one. Every other pipeline's leads
 * move to the same step of the default pipeline (custom stages to the first step), automation rules on its
 * stages are switched off, and it is deleted. Leads keep their status, won date and days in stage when the
 * step is the same. Safe to run again.
 */
export async function consolidateLeadPipeline(ctx: Ctx, opts: { requirements: boolean }): Promise<Result<ConsolidateReport>> {
  const perm = requirePerm(ctx, PIPELINE_PERM);
  if (!perm.ok) return perm;

  const main = await ensureDefaultPipeline(ctx);
  if (!main.ok) return main;
  const pipelineId = main.value.id;
  const synced = await syncLeadSteps(ctx, pipelineId, opts);
  if (!synced.ok) return synced;
  const report: ConsolidateReport = { pipelineId, steps: synced.value.report, merged: [], rulesDeactivated: 0 };

  const mainStages = await ctx.tx
    .select({ id: stages.id, name: stages.name, probability: stages.probability })
    .from(stages)
    .where(and(eq(stages.companyId, ctx.companyId), eq(stages.pipelineId, pipelineId)));
  const firstId = synced.value.stageIds.get(FIRST_KEY);
  const first = mainStages.find((s) => s.id === firstId);
  if (!first) return err('INTERNAL', 'Missing first step');

  const [mainRow] = await ctx.tx
    .select({ teamUserIds: pipelines.teamUserIds })
    .from(pipelines)
    .where(eq(pipelines.id, pipelineId))
    .limit(1);
  let mainTeam = mainRow?.teamUserIds ?? null;

  const others = await ctx.tx
    .select({ id: pipelines.id, name: pipelines.name, teamUserIds: pipelines.teamUserIds })
    .from(pipelines)
    .where(and(eq(pipelines.companyId, ctx.companyId), ne(pipelines.id, pipelineId)));
  const retiredStageIds: string[] = [];
  for (const other of others) {
    const otherSync = await syncLeadSteps(ctx, other.id, { requirements: false });
    if (!otherSync.ok) return otherSync;
    const otherStages = await ctx.tx
      .select({ id: stages.id, name: stages.name })
      .from(stages)
      .where(and(eq(stages.companyId, ctx.companyId), eq(stages.pipelineId, other.id)));
    retiredStageIds.push(...otherStages.map((s) => s.id));

    let moved = 0;
    const now = new Date();
    for (const s of otherStages) {
      const same = mainStages.find((m) => m.name === s.name);
      const target = same ?? first;
      const rows = await ctx.tx
        .select({ id: leads.id, status: leads.status })
        .from(leads)
        .where(and(eq(leads.companyId, ctx.companyId), eq(leads.stageId, s.id)));
      for (const row of rows) {
        // Same step: only the pipeline changes. A custom stage lands on the first step, as a new stage entry.
        const patch = same
          ? { pipelineId, stageId: target.id, updatedAt: now }
          : row.status === 'open'
            ? { pipelineId, stageId: target.id, stageEnteredAt: now, probability: target.probability, updatedAt: now }
            : { pipelineId, stageId: target.id, stageEnteredAt: now, updatedAt: now };
        await ctx.tx.update(leads).set(patch).where(eq(leads.id, row.id));
        await audit(ctx, {
          entity: LEAD_ENTITY,
          recordId: row.id,
          action: 'update',
          before: { pipelineId: other.id, stageId: s.id },
          after: { pipelineId, stageId: target.id },
        });
        if (!same) {
          const posted = await postMessage(ctx, {
            entity: LEAD_ENTITY,
            recordId: row.id,
            kind: 'system',
            body: `Lead steps updated: ${other.name} / ${s.name} -> ${target.name}`,
          });
          if (!posted.ok) return posted;
        }
        moved += 1;
      }
    }

    // The kept pipeline takes over the website lead assignees when it has none.
    const team = other.teamUserIds ?? [];
    if ((!mainTeam || mainTeam.length === 0) && team.length > 0) {
      await ctx.tx.update(pipelines).set({ teamUserIds: team, updatedAt: now }).where(eq(pipelines.id, pipelineId));
      await audit(ctx, { entity: 'crm.pipeline', recordId: pipelineId, action: 'update', before: { teamUserIds: mainTeam }, after: { teamUserIds: team } });
      mainTeam = team;
    }

    // Stages cascade with the pipeline; no lead points at them any more.
    await ctx.tx.delete(pipelines).where(eq(pipelines.id, other.id));
    await audit(ctx, { entity: 'crm.pipeline', recordId: other.id, action: 'delete', before: { name: other.name } });
    report.merged.push({ name: other.name, leads: moved, steps: otherSync.value.report, teamUserIds: team.length });
  }

  if (retiredStageIds.length > 0) {
    const deactivated = await deactivateRulesOnStages(ctx, retiredStageIds);
    if (!deactivated.ok) return deactivated;
    report.rulesDeactivated = deactivated.value;
  }
  return ok(report);
}

/** Switches off automation rules whose conditions name one of the stages. Loaded lazily: CRM does not depend on automation. */
async function deactivateRulesOnStages(ctx: Ctx, stageIds: readonly string[]): Promise<Result<number>> {
  const { automationRules } = await import('@/modules/automation/schema');
  const rules = await ctx.tx
    .select({ id: automationRules.id, conditions: automationRules.conditions })
    .from(automationRules)
    .where(and(eq(automationRules.companyId, ctx.companyId), eq(automationRules.active, true)));
  const stale = rules.filter((r) => {
    const text = JSON.stringify(r.conditions ?? []);
    return stageIds.some((id) => text.includes(id));
  });
  if (stale.length === 0) return ok(0);
  await ctx.tx.update(automationRules).set({ active: false }).where(inArray(automationRules.id, stale.map((r) => r.id)));
  for (const r of stale) {
    await audit(ctx, { entity: 'automation.rule', recordId: r.id, action: 'update', before: { active: true }, after: { active: false } });
  }
  return ok(stale.length);
}

/**
 * Reopens the won leads of a stage that is no longer the won stage, at that stage's probability. Written
 * directly, with an audit row and a chatter note per lead and no events.
 */
async function reopenWonLeads(ctx: Ctx, stageId: string, stageName: string): Promise<Result<number>> {
  const rows = await ctx.tx
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.companyId, ctx.companyId), eq(leads.stageId, stageId), eq(leads.status, 'won')));
  if (rows.length === 0) return ok(0);
  const [stage] = await ctx.tx
    .select({ probability: stages.probability })
    .from(stages)
    .where(and(eq(stages.companyId, ctx.companyId), eq(stages.id, stageId)))
    .limit(1);
  if (!stage) return err('NOT_FOUND', 'Stage not found');
  const now = new Date();
  await ctx.tx
    .update(leads)
    .set({ status: 'open', wonAt: null, probability: stage.probability, updatedAt: now })
    .where(inArray(leads.id, rows.map((r) => r.id)));
  for (const r of rows) {
    await audit(ctx, { entity: LEAD_ENTITY, recordId: r.id, action: 'update', before: { status: 'won' }, after: { status: 'open' } });
    const posted = await postMessage(ctx, {
      entity: LEAD_ENTITY,
      recordId: r.id,
      kind: 'system',
      body: `Lead steps updated: ${stageName} is no longer the won stage. The lead is open until it is delivered.`,
    });
    if (!posted.ok) return posted;
  }
  return ok(rows.length);
}

/**
 * Moves every lead of a retired stage to another step of the same pipeline. With a lost reason (exit stages),
 * open leads are marked lost with that reason. Written directly, with an audit row and a chatter note per lead.
 */
async function handOverLeads(
  ctx: Ctx,
  fromStageId: string,
  fromStageName: string,
  to: { stageId: string; lostReasonId?: string },
): Promise<Result<{ leads: number; lost: number }>> {
  const rows = await ctx.tx
    .select({ id: leads.id, status: leads.status })
    .from(leads)
    .where(and(eq(leads.companyId, ctx.companyId), eq(leads.stageId, fromStageId)));
  if (rows.length === 0) return ok({ leads: 0, lost: 0 });
  const [target] = await ctx.tx
    .select({ name: stages.name, probability: stages.probability })
    .from(stages)
    .where(and(eq(stages.companyId, ctx.companyId), eq(stages.id, to.stageId)))
    .limit(1);
  if (!target) return err('NOT_FOUND', 'Stage not found');

  const now = new Date();
  let lost = 0;
  for (const row of rows) {
    const markLost = Boolean(to.lostReasonId) && row.status === 'open';
    const patch = markLost
      ? { stageId: to.stageId, stageEnteredAt: now, status: 'lost', lostReasonId: to.lostReasonId, lostAt: now, probability: 0, updatedAt: now }
      : row.status === 'open'
        ? { stageId: to.stageId, stageEnteredAt: now, probability: target.probability, updatedAt: now }
        : { stageId: to.stageId, stageEnteredAt: now, updatedAt: now };
    await ctx.tx.update(leads).set(patch).where(eq(leads.id, row.id));
    await audit(ctx, {
      entity: LEAD_ENTITY,
      recordId: row.id,
      action: 'update',
      before: { stageId: fromStageId, status: row.status },
      after: { stageId: to.stageId, status: markLost ? 'lost' : row.status },
    });
    const posted = await postMessage(ctx, {
      entity: LEAD_ENTITY,
      recordId: row.id,
      kind: 'system',
      body: markLost
        ? `Lead steps updated: ${fromStageName} is now a lost reason. The lead is marked lost (${fromStageName}).`
        : `Lead steps updated: ${fromStageName} -> ${target.name}`,
    });
    if (!posted.ok) return posted;
    if (markLost) lost += 1;
  }
  return ok({ leads: rows.length, lost });
}
