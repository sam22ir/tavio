// Pure rules for pipeline stages: ordering, the single-won rule and archive targets. No database access.
import { err, ok, type Result } from '@/core/result';

export interface StageRow {
  id: string;
  position: number;
  isWon: boolean;
  archived?: boolean;
}

/** Exactly one active stage must be a won stage. */
export function checkSingleWon(stages: readonly StageRow[]): Result<true> {
  const won = stages.filter((s) => s.isWon && !s.archived).length;
  if (won === 1) return ok(true);
  return err('VALIDATION', 'A pipeline needs exactly one won stage', { messageKey: 'crm.pipelines.errors.single_won' });
}

/** Active stages sorted by position, with positions rewritten as 0..n-1. */
export function normalisePositions(stages: readonly StageRow[]): StageRow[] {
  return stages
    .filter((s) => !s.archived)
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((s, i) => ({ ...s, position: i }));
}

/**
 * Moves one stage up or down by swapping it with its neighbour. Returns the new order
 * (positions rewritten), or null when the stage is already at that edge or unknown.
 */
export function moveStage(
  stages: readonly StageRow[],
  stageId: string,
  direction: 'up' | 'down',
): StageRow[] | null {
  const ordered = normalisePositions(stages);
  const idx = ordered.findIndex((s) => s.id === stageId);
  if (idx < 0) return null;
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= ordered.length) return null;
  const next = ordered.slice();
  const a = next[idx];
  const b = next[target];
  if (!a || !b) return null;
  next[idx] = b;
  next[target] = a;
  return next.map((s, i) => ({ ...s, position: i }));
}

/**
 * Plans archiving a stage that has leads. The leads move to `targetStageId`, which must be another
 * active stage of the same pipeline. Archiving the only won stage is refused by the single-won rule.
 */
export function planStageArchive(
  stages: readonly StageRow[],
  stageId: string,
  targetStageId: string | null,
  leadCount: number,
): Result<{ moveLeadsTo: string | null }> {
  const stage = stages.find((s) => s.id === stageId && !s.archived);
  if (!stage) return err('NOT_FOUND', 'Stage not found');
  if (leadCount > 0) {
    if (!targetStageId) return err('VALIDATION', 'Choose where to move the leads', { messageKey: 'crm.pipelines.errors.move_target' });
    if (targetStageId === stageId) return err('VALIDATION', 'Target must be another stage', { messageKey: 'crm.pipelines.errors.move_target' });
    const target = stages.find((s) => s.id === targetStageId && !s.archived);
    if (!target) return err('VALIDATION', 'Target stage not found', { messageKey: 'crm.pipelines.errors.move_target' });
  }
  const remaining = stages.map((s) => (s.id === stageId ? { ...s, archived: true } : s));
  const single = checkSingleWon(remaining);
  if (!single.ok) return single;
  return ok({ moveLeadsTo: leadCount > 0 ? targetStageId : null });
}
