import { describe, expect, it } from 'vitest';
import { slotsFor, splitEvenly, type AssignTargets } from '../service/lead-assign';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const T1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const T2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const dir: AssignTargets = {
  members: [
    { userId: U1, name: 'Ammar' },
    { userId: U2, name: 'Baha' },
    { userId: U3, name: 'Samir' },
  ],
  teams: [
    { id: T1, name: 'Nord', memberIds: [U1, U2] },
    { id: T2, name: 'Vide', memberIds: [] },
  ],
};
const teamOfUser = new Map([[U1, T1], [U2, T1]]);

describe('splitEvenly', () => {
  it('spreads leads as evenly as possible, extras to the first slots', () => {
    expect(splitEvenly(68, 3)).toEqual([23, 23, 22]);
    expect(splitEvenly(10, 4)).toEqual([3, 3, 2, 2]);
    expect(splitEvenly(2, 5)).toEqual([1, 1, 0, 0, 0]);
    expect(splitEvenly(0, 3)).toEqual([0, 0, 0]);
    expect(splitEvenly(5, 0)).toEqual([]);
  });
  it('always adds up', () => {
    for (const [n, k] of [[68, 7], [1, 1], [500, 13]] as const) {
      expect(splitEvenly(n, k).reduce((a, b) => a + b, 0)).toBe(n);
    }
  });
});

describe('slotsFor', () => {
  it('gives a person their own team', () => {
    const r = slotsFor([`user:${U1}`, `user:${U3}`], dir, teamOfUser);
    expect(r.ok && r.value).toEqual([
      { userId: U1, teamId: T1, label: 'Ammar' },
      { userId: U3, teamId: null, label: 'Samir' },
    ]);
  });
  it('spreads a team over its members, each carrying that team', () => {
    const r = slotsFor([`team:${T1}`], dir, teamOfUser);
    expect(r.ok && r.value.map((s) => [s.userId, s.teamId])).toEqual([[U1, T1], [U2, T1]]);
  });
  it('sets only the team when it has no members', () => {
    const r = slotsFor([`team:${T2}`], dir, teamOfUser);
    expect(r.ok && r.value).toEqual([{ userId: null, teamId: T2, label: 'Vide' }]);
  });
  it('does not list someone twice when picked as a person and through their team', () => {
    const r = slotsFor([`user:${U1}`, `team:${T1}`], dir, teamOfUser);
    expect(r.ok && r.value.map((s) => s.userId)).toEqual([U1, U2]);
  });
  it('clears the assignment only when it is the sole target', () => {
    const r = slotsFor(['none'], dir, teamOfUser);
    expect(r.ok && r.value).toEqual([{ userId: null, teamId: null, label: '' }]);
    expect(slotsFor(['none', `user:${U1}`], dir, teamOfUser).ok).toBe(false);
  });
  it('rejects people and teams that are not in the directory', () => {
    expect(slotsFor([`user:${T1}`], dir, teamOfUser).ok).toBe(false);
    expect(slotsFor([`team:${U1}`], dir, teamOfUser).ok).toBe(false);
  });
});

describe('splitByShares / dealOut', () => {
  it('always adds up to n and follows the shares', async () => {
    const { splitByShares, dealOut } = await import('../service/split');
    expect(splitByShares(10, [50, 30, 20])).toEqual([5, 3, 2]);
    expect(splitByShares(10, [34, 33, 33])).toEqual([4, 3, 3]);
    expect(splitByShares(7, [0, 100])).toEqual([0, 7]);
    for (const n of [0, 1, 7, 68, 500]) expect(splitByShares(n, [50, 25, 25]).reduce((a, b) => a + b, 0)).toBe(n);
    const order = dealOut([3, 1, 2]);
    expect(order).toHaveLength(6);
    expect([0, 1, 2].map((i) => order.filter((x) => x === i).length)).toEqual([3, 1, 2]);
  });
});
