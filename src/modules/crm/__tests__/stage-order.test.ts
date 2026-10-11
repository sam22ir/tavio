import { describe, expect, it } from 'vitest';
import { checkSingleWon, moveStage, planStageArchive, type StageRow } from '../service/stage-order';

const stages = (): StageRow[] => [
  { id: 'a', position: 0, isWon: false },
  { id: 'b', position: 1, isWon: false },
  { id: 'c', position: 2, isWon: true },
];

describe('moveStage', () => {
  it('swaps a stage with its neighbour and rewrites positions', () => {
    const next = moveStage(stages(), 'b', 'up');
    expect(next?.map((s) => s.id)).toEqual(['b', 'a', 'c']);
    expect(next?.map((s) => s.position)).toEqual([0, 1, 2]);
  });

  it('returns null at the edges and for unknown ids', () => {
    expect(moveStage(stages(), 'a', 'up')).toBeNull();
    expect(moveStage(stages(), 'c', 'down')).toBeNull();
    expect(moveStage(stages(), 'zzz', 'down')).toBeNull();
  });

  it('orders by position before moving', () => {
    const shuffled: StageRow[] = [
      { id: 'c', position: 9, isWon: true },
      { id: 'a', position: 1, isWon: false },
      { id: 'b', position: 5, isWon: false },
    ];
    expect(moveStage(shuffled, 'c', 'up')?.map((s) => s.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('single won rule', () => {
  it('accepts exactly one won stage', () => {
    expect(checkSingleWon(stages()).ok).toBe(true);
  });

  it('rejects zero or two won stages', () => {
    expect(checkSingleWon(stages().map((s) => ({ ...s, isWon: false }))).ok).toBe(false);
    expect(checkSingleWon(stages().map((s) => ({ ...s, isWon: true }))).ok).toBe(false);
  });

  it('ignores archived stages', () => {
    const list = [...stages(), { id: 'd', position: 3, isWon: true, archived: true }];
    expect(checkSingleWon(list).ok).toBe(true);
  });
});

describe('planStageArchive', () => {
  it('requires a target when the stage has leads', () => {
    const r = planStageArchive(stages(), 'b', null, 3);
    expect(r.ok).toBe(false);
  });

  it('rejects a target equal to the archived stage or unknown', () => {
    expect(planStageArchive(stages(), 'b', 'b', 1).ok).toBe(false);
    expect(planStageArchive(stages(), 'b', 'zzz', 1).ok).toBe(false);
  });

  it('plans the move to the chosen target', () => {
    expect(planStageArchive(stages(), 'b', 'a', 4)).toEqual({ ok: true, value: { moveLeadsTo: 'a' } });
  });

  it('allows an empty stage to be archived without a target', () => {
    expect(planStageArchive(stages(), 'b', null, 0)).toEqual({ ok: true, value: { moveLeadsTo: null } });
  });

  it('refuses to archive the only won stage', () => {
    expect(planStageArchive(stages(), 'c', null, 0).ok).toBe(false);
  });
});
