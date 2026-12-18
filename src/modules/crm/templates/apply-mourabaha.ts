import { and, eq, inArray } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import * as chatter from '@/modules/chatter/service';
import type { RuleInput } from '@/modules/automation/service/rules';
import { companyModules } from '@/core/db/schema/tenancy';
import { audit } from '@/core/audit';
import { listDocumentRequirements, saveDocumentRequirement } from '@/modules/credit_sales/service/documents';
import { activityPlans } from '@/modules/chatter/schema';
import { LEAD_STAGE_ALIASES } from '../lead-steps';
import { stages, type LeadStageKey } from '../schema';
import * as crm from '../service';
import {
  MOURABAHA_ACTIVITY_TYPES,
  MOURABAHA_DOCUMENT_REQUIREMENTS,
  MOURABAHA_LOST_REASONS,
  MOURABAHA_PLANS,
  MOURABAHA_RETIRED_PLANS,
  MOURABAHA_STAGES,
} from './mourabaha';

const LEAD_ENTITY = 'crm.lead';
const CANCEL_ACTION = { entity: LEAD_ENTITY, recordIdField: 'leadId' } as const;

export type MourabahaSkippedStep = 'automation' | 'documents';

export interface MourabahaTemplateResult {
  pipelineId: string;
  stages: number;
  plans: number;
  rules: number;
  /** Steps that were skipped because of a missing permission or a disabled module. */
  skipped: MourabahaSkippedStep[];
}

/**
 * Puts the company's single pipeline on the ten lead steps and creates the lost reasons, activity types, activity plans, automation rules and
 * default document requirements. Safe to run again: every record is found by name and updated in place.
 */
export async function applyMourabahaTemplate(ctx: Ctx): Promise<Result<MourabahaTemplateResult>> {
  const perm = requirePerm(ctx, 'crm.leads.assign');
  if (!perm.ok) return perm;

  // The company keeps one pipeline, on the ten lead steps, with the template's requirement hints.
  const consolidated = await crm.consolidateLeadPipeline(ctx, { requirements: true });
  if (!consolidated.ok) return consolidated;
  const pipelineId = consolidated.value.pipelineId;
  const stageRows = await ctx.tx
    .select({ id: stages.id, name: stages.name })
    .from(stages)
    .where(and(eq(stages.companyId, ctx.companyId), eq(stages.pipelineId, pipelineId)));
  const stageIds = new Map<LeadStageKey, string>();
  for (const tpl of MOURABAHA_STAGES) {
    const found = stageRows.find((s) => s.name === tpl.name);
    if (!found) return err('INTERNAL', `Missing stage ${tpl.name}`);
    stageIds.set(tpl.key, found.id);
  }

  for (const name of MOURABAHA_LOST_REASONS) {
    const reason = await crm.ensureLostReason(ctx, name);
    if (!reason.ok) return reason;
  }

  const activityTypes = await chatter.listActivityTypes(ctx);
  const typeIds = new Map<string, string>();
  for (const t of MOURABAHA_ACTIVITY_TYPES) {
    const found = activityTypes.find((x) => x.name === t.name);
    if (found) {
      typeIds.set(t.key, found.id);
      continue;
    }
    const saved = await chatter.saveActivityType(ctx, {
      name: t.name,
      entity: LEAD_ENTITY,
      icon: null,
      delayCount: t.delayCount,
      delayUnit: 'days',
      category: t.category,
      chainingType: 'suggest',
      nextTypeId: null,
      defaultUserId: null,
      requireResult: t.requireResult,
      active: true,
    });
    if (!saved.ok) return saved;
    typeIds.set(t.key, saved.value.id);
  }

  const existingPlans = await chatter.listPlans(ctx);
  const planIds = new Map<string, string>();
  for (const p of MOURABAHA_PLANS) {
    const steps = [];
    for (const s of p.steps) {
      const activityTypeId = typeIds.get(s.activityTypeKey);
      if (!activityTypeId) return err('INTERNAL', `Missing activity type ${s.activityTypeKey}`);
      steps.push({ activityTypeId, summary: s.summary, offsetDays: s.offsetDays, responsible: 'record_owner' as const, userId: null });
    }
    const found = existingPlans.find((x) => x.plan.name === p.name);
    const saved = await chatter.savePlan(ctx, { id: found?.plan.id, name: p.name, entity: LEAD_ENTITY, active: true, steps });
    if (!saved.ok) return saved;
    planIds.set(p.code, saved.value.id);
  }
  // Plans whose stage no longer exists are switched off; runs already launched are left alone.
  for (const name of MOURABAHA_RETIRED_PLANS) {
    const found = existingPlans.find((x) => x.plan.name === name);
    if (!found?.plan.active) continue;
    await ctx.tx.update(activityPlans).set({ active: false }).where(eq(activityPlans.id, found.plan.id));
    await audit(ctx, { entity: 'chatter.activity_plan', recordId: found.plan.id, action: 'update', before: { active: true }, after: { active: false } });
  }

  const skipped: MourabahaSkippedStep[] = [];

  // Document requirements: all or nothing. The credit_sales read and write permissions are checked
  // before anything is written; without them the whole step is skipped and reported.
  const canReadDocs = requirePerm(ctx, 'credit_sales.contract.read').ok;
  const canWriteDocs = requirePerm(ctx, 'credit_sales.contract.write').ok;
  if (!canReadDocs || !canWriteDocs) {
    skipped.push('documents');
  } else {
    const docs = await listDocumentRequirements(ctx);
    if (!docs.ok) return docs;
    for (const name of MOURABAHA_DOCUMENT_REQUIREMENTS) {
      const found = docs.value.find((d) => d.name === name);
      if (found?.required && found.active) continue;
      const saved = await saveDocumentRequirement(ctx, { id: found?.id, name, required: true, active: true });
      if (!saved.ok) return saved;
    }
  }

  // Automation rules run only when the automation module is enabled for the company.
  // Loaded dynamically so CRM does not depend on automation.
  const [automationRow] = await ctx.tx
    .select({ enabled: companyModules.enabled })
    .from(companyModules)
    .where(and(eq(companyModules.companyId, ctx.companyId), eq(companyModules.moduleId, 'automation')))
    .limit(1);
  if (!automationRow?.enabled) {
    skipped.push('automation');
  } else {
    const rules = await applyRules(ctx, stageIds, planIds);
    if (!rules.ok) return rules;
    return ok({ pipelineId, stages: MOURABAHA_STAGES.length, plans: MOURABAHA_PLANS.length, rules: rules.value, skipped });
  }

  return ok({ pipelineId, stages: MOURABAHA_STAGES.length, plans: MOURABAHA_PLANS.length, rules: 0, skipped });
}

async function applyRules(
  ctx: Ctx,
  stageIds: ReadonlyMap<LeadStageKey, string>,
  planIds: ReadonlyMap<string, string>,
): Promise<Result<number>> {
  const { createRule, listRules, updateRule } = await import('@/modules/automation/service/rules');
  const { automationRules } = await import('@/modules/automation/schema');
  // Conditions are ANDed, so each stage gets its own rule on toStageId.
  const existingRules = await listRules(ctx);
  const ruleName = (stageName: string) => `Mourabaha: ${stageName}`;
  // A renamed stage keeps its rule: it is found under the old name and saved under the new one.
  const formerNames = new Map<string, string>();
  for (const r of LEAD_STAGE_ALIASES) {
    if (r.kind !== 'rename') continue;
    const newName = MOURABAHA_STAGES.find((s) => s.key === r.to)?.name;
    if (newName) formerNames.set(ruleName(newName), ruleName(r.name));
  }
  const upsertRule = async (name: string, raw: RuleInput): Promise<Result<{ id: string }>> => {
    const former = formerNames.get(name);
    const found = existingRules.find((r) => r.name === name) ?? (former ? existingRules.find((r) => r.name === former) : undefined);
    return found ? updateRule(ctx, found.id, raw) : createRule(ctx, raw);
  };

  let rules = 0;
  for (const tpl of MOURABAHA_STAGES) {
    const toStageId = stageIds.get(tpl.key);
    if (!toStageId) return err('INTERNAL', `Missing stage ${tpl.name}`);
    const planCode = MOURABAHA_PLANS.find((p) => p.stage === tpl.key)?.code;
    const planId = planCode ? planIds.get(planCode) : undefined;
    const common = {
      kind: 'event' as const,
      triggerEvent: 'crm.lead.stage_changed' as const,
      conditions: [{ field: 'toStageId', op: 'eq' as const, value: toStageId }],
      active: true,
    };
    const raw: RuleInput = planId
      ? {
          ...common,
          name: ruleName(tpl.name),
          action: 'multi',
          actionConfig: {
            actions: [
              { action: 'cancel_activity_plans' as const, config: CANCEL_ACTION },
              { action: 'launch_activity_plan' as const, config: { ...CANCEL_ACTION, planId, cancelPrevious: true } },
            ],
          },
        }
      : { ...common, name: ruleName(tpl.name), action: 'cancel_activity_plans', actionConfig: CANCEL_ACTION };
    const saved = await upsertRule(raw.name, raw);
    if (!saved.ok) return saved;
    rules += 1;
  }

  // Rules of merged and exit stages pointed at stages that are gone: switch them off.
  const retiredRuleNames = LEAD_STAGE_ALIASES.filter((r) => r.kind !== 'rename').map((r) => ruleName(r.name));
  const stale = existingRules.filter((r) => r.active && retiredRuleNames.includes(r.name));
  if (stale.length > 0) {
    await ctx.tx.update(automationRules).set({ active: false }).where(inArray(automationRules.id, stale.map((r) => r.id)));
    for (const r of stale) {
      await audit(ctx, { entity: 'automation.rule', recordId: r.id, action: 'update', before: { active: true }, after: { active: false } });
    }
  }

  const answered: RuleInput = {
    kind: 'event',
    name: 'Mourabaha: client answered',
    triggerEvent: 'chatter.activity.done',
    conditions: [
      { field: 'result', op: 'eq', value: 'answered' },
      { field: 'entity', op: 'eq', value: LEAD_ENTITY },
    ],
    action: 'cancel_activity_plans',
    actionConfig: { entity: LEAD_ENTITY, recordIdField: 'recordId' },
    active: true,
  };
  const savedAnswered = await upsertRule(answered.name, answered);
  if (!savedAnswered.ok) return savedAnswered;
  rules += 1;

  return ok(rules);
}
