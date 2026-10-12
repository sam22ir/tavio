import { and, asc, eq, sql } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { leads, pipelines, stages, tagLinks, tags } from '../schema';
import { checkSingleWon, moveStage, normalisePositions, planStageArchive, type StageRow } from './stage-order';

const WRITE = 'crm.lead.write';

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'code' in e && (e as { code?: string }).code === '23505';
}

async function loadStages(ctx: Ctx, pipelineId: string): Promise<Result<StageRow[] & { all: typeof stages.$inferSelect[] }>> {
  const rows = await ctx.tx
    .select()
    .from(stages)
    .where(and(eq(stages.companyId, ctx.companyId), eq(stages.pipelineId, pipelineId)))
    .orderBy(asc(stages.position));
  if (rows.length === 0) return err('NOT_FOUND', 'Pipeline not found');
  const list = rows.map((r) => ({ id: r.id, position: r.position, isWon: r.isWon, archived: r.archived }));
  return ok(Object.assign(list, { all: rows }));
}

/** Creates a pipeline. Stage-less; add stages afterwards. */
export async function renamePipeline(ctx: Ctx, pipelineId: string, name: string): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 120) return err('VALIDATION', 'Name must be 1 to 120 characters');
  try {
    const [row] = await ctx.tx
      .update(pipelines)
      .set({ name: trimmed, updatedAt: new Date() })
      .where(and(eq(pipelines.id, pipelineId), eq(pipelines.companyId, ctx.companyId)))
      .returning({ id: pipelines.id });
    if (!row) return err('NOT_FOUND', 'Pipeline not found');
    await audit(ctx, { entity: 'crm.pipeline', recordId: pipelineId, action: 'rename', after: { name: trimmed } });
    return ok({ id: row.id });
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'Name already used', { messageKey: 'crm.pipelines.errors.name_taken' });
    throw e;
  }
}

/** Archives a pipeline. The default pipeline cannot be archived. */
export async function archivePipeline(ctx: Ctx, pipelineId: string): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const [p] = await ctx.tx
    .select()
    .from(pipelines)
    .where(and(eq(pipelines.id, pipelineId), eq(pipelines.companyId, ctx.companyId)))
    .for('update');
  if (!p) return err('NOT_FOUND', 'Pipeline not found');
  if (p.isDefault) return err('CONFLICT', 'The default pipeline cannot be archived', { messageKey: 'crm.pipelines.errors.default' });
  await ctx.tx.update(pipelines).set({ active: false, updatedAt: new Date() }).where(eq(pipelines.id, pipelineId));
  await audit(ctx, { entity: 'crm.pipeline', recordId: pipelineId, action: 'archive', before: p });
  return ok({ id: pipelineId });
}

export interface StageEdit {
  pipelineId: string;
  name: string;
  probability: number;
  isWon: boolean;
  fold: boolean;
  requirements: string | null;
}

/** Adds a stage at the end of the pipeline, or updates name, probability and flags when stageId is given. */
export async function saveStage(
  ctx: Ctx,
  input: StageEdit & { stageId?: string },
): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  if (input.probability < 0 || input.probability > 100) return err('VALIDATION', 'Probability must be 0 to 100');
  const loaded = await loadStages(ctx, input.pipelineId);
  if (!loaded.ok) return loaded;
  const current = loaded.value.all;

  if (input.stageId) {
    const target = current.find((s) => s.id === input.stageId);
    if (!target) return err('NOT_FOUND', 'Stage not found');
    const nextList = current.map((s) => ({ id: s.id, position: s.position, isWon: s.id === input.stageId ? input.isWon : s.isWon, archived: s.archived }));
    const single = checkSingleWon(nextList);
    if (!single.ok) return single;
    try {
      await ctx.tx
        .update(stages)
        .set({ name: input.name, probability: input.probability, isWon: input.isWon, fold: input.fold, requirements: input.requirements })
        .where(eq(stages.id, target.id));
    } catch (e) {
      if (isUniqueViolation(e)) return err('CONFLICT', 'Name already used', { messageKey: 'crm.pipelines.errors.name_taken' });
      throw e;
    }
    await audit(ctx, { entity: 'crm.stage', recordId: target.id, action: 'update', before: target, after: input });
    return ok({ id: target.id });
  }

  const position = Math.max(-1, ...current.filter((s) => !s.archived).map((s) => s.position)) + 1;
  const activeWon = current.filter((s) => s.isWon && !s.archived).length;
  if (input.isWon && activeWon > 0) {
    return err('CONFLICT', 'A pipeline has only one won stage', { messageKey: 'crm.pipelines.errors.single_won' });
  }
  try {
    const [row] = await ctx.tx
      .insert(stages)
      .values({ companyId: ctx.companyId, pipelineId: input.pipelineId, name: input.name, position, probability: input.probability, isWon: input.isWon, fold: input.fold, requirements: input.requirements, createdBy: ctx.userId })
      .returning({ id: stages.id });
    if (!row) return err('INTERNAL', 'Insert returned no row');
    await audit(ctx, { entity: 'crm.stage', recordId: row.id, action: 'create', after: input });
    return ok({ id: row.id });
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'Name already used', { messageKey: 'crm.pipelines.errors.name_taken' });
    throw e;
  }
}

/** Swaps a stage with its neighbour. Positions are rewritten 0..n-1 in one transaction. */
export async function reorderStage(ctx: Ctx, pipelineId: string, stageId: string, direction: 'up' | 'down'): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const loaded = await loadStages(ctx, pipelineId);
  if (!loaded.ok) return loaded;
  const next = moveStage(loaded.value, stageId, direction);
  if (!next) return err('CONFLICT', 'Stage cannot move that way', { messageKey: 'crm.pipelines.errors.move_edge' });
  // Two-step write avoids the unique (pipeline_id, position) index colliding mid-update.
  await ctx.tx.update(stages).set({ position: sql`${stages.position} + 100000` }).where(eq(stages.pipelineId, pipelineId));
  for (const s of next) {
    await ctx.tx.update(stages).set({ position: s.position }).where(eq(stages.id, s.id));
  }
  await audit(ctx, { entity: 'crm.stage', recordId: stageId, action: 'reorder', after: { direction } });
  return ok({ id: stageId });
}

/**
 * Archives a stage. Leads in it move to `moveLeadsTo` (required when the stage has leads).
 * The won stage cannot be archived while it is the only won stage.
 */
export async function archiveStage(ctx: Ctx, pipelineId: string, stageId: string, moveLeadsTo: string | null): Promise<Result<{ id: string; moved: number }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const loaded = await loadStages(ctx, pipelineId);
  if (!loaded.ok) return loaded;
  const [countRow] = await ctx.tx
    .select({ n: sql<number>`count(*)::int` })
    .from(leads)
    .where(and(eq(leads.companyId, ctx.companyId), eq(leads.stageId, stageId)));
  const leadCount = countRow?.n ?? 0;
  const plan = planStageArchive(loaded.value, stageId, moveLeadsTo, leadCount);
  if (!plan.ok) return plan;
  let moved = 0;
  if (plan.value.moveLeadsTo) {
    const res = await ctx.tx
      .update(leads)
      .set({ stageId: plan.value.moveLeadsTo, stageEnteredAt: new Date(), updatedAt: new Date() })
      .where(and(eq(leads.companyId, ctx.companyId), eq(leads.stageId, stageId)));
    moved = res.rowCount ?? leadCount;
  }
  await ctx.tx.update(stages).set({ archived: true }).where(eq(stages.id, stageId));
  const remaining = normalisePositions(loaded.value.map((s) => (s.id === stageId ? { ...s, archived: true } : s)));
  await ctx.tx.update(stages).set({ position: sql`${stages.position} + 100000` }).where(eq(stages.pipelineId, pipelineId));
  for (const s of remaining) await ctx.tx.update(stages).set({ position: s.position }).where(eq(stages.id, s.id));
  await audit(ctx, { entity: 'crm.stage', recordId: stageId, action: 'archive', after: { moved, moveLeadsTo: plan.value.moveLeadsTo } });
  return ok({ id: stageId, moved });
}

/** Creates a tag, or returns the existing one with the same name. */
export async function createTag(ctx: Ctx, name: string, color: string | null): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 60) return err('VALIDATION', 'Tag name must be 1 to 60 characters');
  const [existing] = await ctx.tx.select({ id: tags.id }).from(tags).where(and(eq(tags.companyId, ctx.companyId), eq(tags.name, trimmed))).limit(1);
  if (existing) return ok({ id: existing.id });
  const [row] = await ctx.tx.insert(tags).values({ companyId: ctx.companyId, name: trimmed, color, createdBy: ctx.userId }).returning({ id: tags.id });
  if (!row) return err('INTERNAL', 'Insert returned no row');
  await audit(ctx, { entity: 'crm.tag', recordId: row.id, action: 'create', after: { name: trimmed, color } });
  return ok({ id: row.id });
}

/** Renames a tag. Links stay in place because they point at the tag id. */
export async function renameTag(ctx: Ctx, tagId: string, name: string, color: string | null): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 60) return err('VALIDATION', 'Tag name must be 1 to 60 characters');
  try {
    const [row] = await ctx.tx.update(tags).set({ name: trimmed, color, updatedAt: new Date() }).where(and(eq(tags.id, tagId), eq(tags.companyId, ctx.companyId))).returning({ id: tags.id });
    if (!row) return err('NOT_FOUND', 'Tag not found');
    await audit(ctx, { entity: 'crm.tag', recordId: tagId, action: 'rename', after: { name: trimmed, color } });
    return ok({ id: row.id });
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'Name already used', { messageKey: 'crm.pipelines.errors.name_taken' });
    throw e;
  }
}

/** Deletes a tag and its links. Tags have no archive state, so removal is the only option. */
export async function deleteTag(ctx: Ctx, tagId: string): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const [row] = await ctx.tx.delete(tags).where(and(eq(tags.id, tagId), eq(tags.companyId, ctx.companyId))).returning({ id: tags.id });
  if (!row) return err('NOT_FOUND', 'Tag not found');
  await ctx.tx.delete(tagLinks).where(and(eq(tagLinks.tagId, tagId), eq(tagLinks.companyId, ctx.companyId)));
  await audit(ctx, { entity: 'crm.tag', recordId: tagId, action: 'delete' });
  return ok({ id: tagId });
}

/** Creates a named pipeline with no stages. Stages are added on the settings page. */
export async function createPipelineNamed(ctx: Ctx, name: string): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 120) return err('VALIDATION', 'Name must be 1 to 120 characters');
  try {
    const [row] = await ctx.tx
      .insert(pipelines)
      .values({ companyId: ctx.companyId, name: trimmed, createdBy: ctx.userId })
      .returning({ id: pipelines.id });
    if (!row) return err('INTERNAL', 'Insert returned no row');
    await audit(ctx, { entity: 'crm.pipeline', recordId: row.id, action: 'create', after: { name: trimmed } });
    return ok({ id: row.id });
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'Name already used', { messageKey: 'crm.pipelines.errors.name_taken' });
    throw e;
  }
}

export interface AdminStage {
  id: string;
  name: string;
  position: number;
  probability: number;
  isWon: boolean;
  fold: boolean;
  requirements: string | null;
  leadCount: number;
}

/** Active stages of a pipeline with their lead counts, for the settings page. */
export async function listAdminStages(ctx: Ctx, pipelineId: string): Promise<Result<AdminStage[]>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const rows = await ctx.tx
    .select({
      id: stages.id,
      name: stages.name,
      position: stages.position,
      probability: stages.probability,
      isWon: stages.isWon,
      fold: stages.fold,
      requirements: stages.requirements,
      leadCount: sql<number>`(select count(*)::int from ${leads} where ${leads.stageId} = ${stages.id})`,
    })
    .from(stages)
    .where(and(eq(stages.companyId, ctx.companyId), eq(stages.pipelineId, pipelineId), eq(stages.archived, false)))
    .orderBy(asc(stages.position));
  return ok(rows);
}

export interface AdminTag {
  id: string;
  name: string;
  color: string | null;
}

/** All tags of the company, sorted by name. */
export async function listAdminTags(ctx: Ctx): Promise<Result<AdminTag[]>> {
  const perm = requirePerm(ctx, WRITE);
  if (!perm.ok) return perm;
  const rows = await ctx.tx
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(tags)
    .where(eq(tags.companyId, ctx.companyId))
    .orderBy(asc(tags.name));
  return ok(rows);
}
