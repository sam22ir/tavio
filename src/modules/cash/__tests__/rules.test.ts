import { describe, expect, it } from 'vitest';
import {
  COLLECTION_STATES,
  assertSplitSums,
  bankBalance,
  cashDeskBalance,
  collectionActionAllowed,
  courierCustody,
  dealerBalances,
  discrepancy,
  parseCents,
  remittanceViolation,
  roundHalfUp,
  settlementViolation,
  splitAmount,
  type CollectionAction,
  type CollectionMethod,
  type CollectionState,
} from '../service/rules';

// Deterministic pseudo-random generator so the property checks are reproducible.
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('split math', () => {
  it('commission + payable always equals the amount, for random amounts and rates', () => {
    const rnd = lcg(42);
    for (let i = 0; i < 2000; i++) {
      const amount = BigInt(Math.floor(rnd() * 1e12));
      const bps = Math.floor(rnd() * 10001);
      const split = splitAmount(amount, bps);
      expect(split.commissionCents + split.payableCents).toBe(amount);
      expect(() => assertSplitSums(amount, split)).not.toThrow();
    }
  });

  it('rate 0 gives no commission and rate 10000 gives the whole amount to Revora', () => {
    const amount = 1_250_000n;
    expect(splitAmount(amount, 0)).toEqual({ commissionCents: 0n, payableCents: amount });
    expect(splitAmount(amount, 10000)).toEqual({ commissionCents: amount, payableCents: 0n });
  });

  it('rounds half up', () => {
    expect(roundHalfUp(5n, 1000)).toBe(1n); // 0.5 -> 1
    expect(roundHalfUp(4n, 1000)).toBe(0n); // 0.4 -> 0
    expect(roundHalfUp(15n, 1000)).toBe(2n); // 1.5 -> 2
    expect(roundHalfUp(1n, 5000)).toBe(1n); // 0.5 -> 1
    expect(roundHalfUp(1250000n, 1000)).toBe(125000n); // exact
  });

  it('refuses malformed inputs', () => {
    expect(() => roundHalfUp(-1n, 100)).toThrow();
    expect(() => roundHalfUp(1n, 10001)).toThrow();
    expect(() => roundHalfUp(1n, 1.5)).toThrow();
    expect(() => assertSplitSums(10n, { commissionCents: 3n, payableCents: 6n })).toThrow();
  });
});

describe('parseCents', () => {
  it('accepts decimal strings of integer cents', () => {
    expect(parseCents('0')).toBe(0n);
    expect(parseCents('1250000')).toBe(1250000n);
    expect(parseCents('999999999999999999')).toBe(999999999999999999n); // 18 digits
  });

  it('refuses numbers, signs, separators, leading zeros and oversize values', () => {
    for (const bad of ['', ' 1', '1 ', '01', '-1', '1.5', '1,000', '1e3', '1000000000000000000', 'abc']) {
      expect(parseCents(bad)).toBeNull();
    }
    expect(parseCents(1250000)).toBeNull();
    expect(parseCents(undefined)).toBeNull();
  });
});

describe('collection state guards', () => {
  // Expected matrix, written out by hand from the contract. Any change must be deliberate.
  const allowed: Record<CollectionAction, Array<[CollectionMethod, CollectionState]>> = {
    assign: [
      ['cod', 'expected'],
      ['cod', 'assigned'],
    ],
    collect: [['cod', 'assigned']],
    fail: [['cod', 'assigned']],
    cancel: [
      ['cod', 'expected'],
      ['cod', 'assigned'],
      ['transfer', 'expected'],
    ],
    receive: [['transfer', 'expected']],
  };
  const methods: CollectionMethod[] = ['cod', 'transfer'];
  const actions: CollectionAction[] = ['assign', 'collect', 'fail', 'cancel', 'receive'];

  // Reachable (method, state) pairs. A transfer never gets assigned, collected, remitted or failed.
  const reachable = (method: CollectionMethod, state: CollectionState): boolean =>
    method === 'cod'
      ? ['expected', 'assigned', 'collected', 'remitted', 'failed', 'cancelled'].includes(state)
      : ['expected', 'received', 'cancelled'].includes(state);

  for (const action of actions) {
    for (const method of methods) {
      for (const state of COLLECTION_STATES.filter((s) => reachable(method, s))) {
        const shouldAllow = allowed[action].some(([m, s]) => m === method && s === state);
        it(`${action} on a ${method} collection in ${state} is ${shouldAllow ? 'allowed' : 'refused with STATE'}`, () => {
          const result = collectionActionAllowed(action, method, state);
          if (shouldAllow) {
            expect(result).toEqual({ ok: true });
          } else {
            expect(result.ok).toBe(false);
            if (!result.ok) expect(result.code).toBe('STATE');
          }
        });
      }
    }
  }

  it('uses the message shape the fixtures expect', () => {
    expect(collectionActionAllowed('collect', 'cod', 'remitted')).toEqual({
      ok: false,
      code: 'STATE',
      message: 'Cannot collect a collection in state remitted',
    });
  });
});

describe('remittance rules', () => {
  const base = {
    courierId: '00000000-0000-4000-8000-000000000002',
    confirmedBy: '00000000-0000-4000-8000-000000000003',
    countedCents: 1000n,
    declaredCents: 1000n,
    collectionCount: 1,
    discrepancyNote: null,
  };

  it('accepts a matching remittance with no note', () => {
    expect(remittanceViolation(base)).toEqual({ ok: true });
  });

  it('refuses a confirmer equal to the courier with FORBIDDEN', () => {
    const r = remittanceViolation({ ...base, confirmedBy: base.courierId });
    expect(r).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });

  it('requires a note when the count differs from the declared amount', () => {
    const r = remittanceViolation({ ...base, countedCents: 900n });
    expect(r).toMatchObject({ ok: false, code: 'VALIDATION' });
    expect(remittanceViolation({ ...base, countedCents: 900n, discrepancyNote: 'short 100' })).toEqual({ ok: true });
  });

  it('requires a note for an empty-list settlement, and refuses a zero settlement', () => {
    const settle = { ...base, declaredCents: 0n, collectionCount: 0, countedCents: 500n };
    expect(remittanceViolation(settle)).toMatchObject({ ok: false, code: 'VALIDATION' });
    expect(remittanceViolation({ ...settle, discrepancyNote: 'settles remittance X' })).toEqual({ ok: true });
    expect(remittanceViolation({ ...settle, countedCents: 0n, discrepancyNote: 'x' })).toMatchObject({
      ok: false,
      code: 'VALIDATION',
    });
  });

  it('allows a zero count against a non-empty list (the courier paid nothing) when the note explains it', () => {
    const r = remittanceViolation({ ...base, countedCents: 0n, discrepancyNote: 'nothing handed over' });
    expect(r).toEqual({ ok: true });
  });
});

describe('balance formulas', () => {
  it('discrepancy is declared minus counted', () => {
    expect(discrepancy(800000n, 700000n)).toBe(100000n);
    expect(discrepancy(700000n, 800000n)).toBe(-100000n);
  });

  it('custody returns to 0 after a short remittance followed by an empty-list settlement', () => {
    // Collected 800 000, remitted with 700 000 counted: the courier is short 100 000.
    const afterShortRemittance = courierCustody(0n, discrepancy(800000n, 700000n));
    expect(afterShortRemittance).toBe(100000n);
    // Settlement: declared 0, counted 100 000, discrepancy -100 000.
    const settlementDiscrepancy = discrepancy(0n, 100000n);
    expect(courierCustody(0n, afterShortRemittance + settlementDiscrepancy)).toBe(0n);
  });

  it('cash desk = counted - posted deposits - posted cash payouts', () => {
    expect(cashDeskBalance(1000000n, 300000n, 200000n)).toBe(500000n);
  });

  it('bank = received + posted deposits - posted bank payouts', () => {
    expect(bankBalance(432000n, 300000n, 100000n)).toBe(632000n);
  });

  it('dealer balances match the statement fixture (accrued 1 557 000, paid 1 125 000)', () => {
    expect(dealerBalances({ accrued: 1557000n, payableOnSettled: 1557000n, paid: 1125000n })).toEqual({
      accruedCents: 1557000n,
      eligibleCents: 432000n,
      paidCents: 1125000n,
      balanceCents: 432000n,
    });
  });
});

describe('settlementViolation', () => {
  it('refuses when nothing is owed', () => {
    expect(settlementViolation(0n, 100n)).toMatchObject({ ok: false, code: 'EXCEEDS_BALANCE' });
    expect(settlementViolation(-500n, 100n)).toMatchObject({ ok: false, code: 'EXCEEDS_BALANCE' });
  });
  it('refuses more than the shortage', () => {
    expect(settlementViolation(1000n, 1001n)).toMatchObject({ ok: false, code: 'EXCEEDS_BALANCE' });
  });
  it('accepts up to and including the shortage', () => {
    expect(settlementViolation(1000n, 400n)).toEqual({ ok: true });
    expect(settlementViolation(1000n, 1000n)).toEqual({ ok: true });
  });
});
