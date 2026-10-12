import { describe, expect, it } from 'vitest';
import { computePayoff, markupShares, type PayoffInstallment } from '../service/payoff-math';
import { rescheduleBalance } from '../service/reschedule-math';
import { latePenaltyCents, penaltyDue, parseRateScaled } from '../service/penalty-math';
import { planPaymentReversal } from '../service/reversal-math';

const b = (s: string): bigint => BigInt(s);

// Two installments of 1500 each: cash 2500, markup 1000 on 3000 financed (no down payment).
const twoInstallments = (paid0 = b('0'), paid1 = b('0')): PayoffInstallment[] => [
  { dueDate: '2026-02-01', scheduledCents: b('1500'), penaltyCents: b('0'), paidCents: paid0 },
  { dueDate: '2026-03-01', scheduledCents: b('1500'), penaltyCents: b('0'), paidCents: paid1 },
];

describe('computePayoff', () => {
  it('rebates the markup of future installments under the proportional rule', () => {
    const q = computePayoff({
      today: '2026-01-15',
      rebateRule: 'proportional',
      financedCents: b('3000'),
      markupCents: b('1000'),
      downPaymentOutstandingCents: b('0'),
      installments: twoInstallments(),
    });
    // Markup share per installment is 500, both fully open and not yet due: rebate 1000.
    expect(q.openCents).toBe(b('3000'));
    expect(q.rebateCents).toBe(b('1000'));
    expect(q.amountDueCents).toBe(b('2000'));
    expect(q.principalRemainingCents).toBe(b('2000'));
    expect(q.unearnedMarkupCents).toBe(b('1000'));
  });

  it('gives no rebate when the rule is none', () => {
    const q = computePayoff({
      today: '2026-01-15',
      rebateRule: 'none',
      financedCents: b('3000'),
      markupCents: b('1000'),
      downPaymentOutstandingCents: b('0'),
      installments: twoInstallments(),
    });
    expect(q.rebateCents).toBe(b('0'));
    expect(q.amountDueCents).toBe(b('3000'));
  });

  it('gives no rebate on overdue installments', () => {
    const q = computePayoff({
      today: '2026-02-10',
      rebateRule: 'proportional',
      financedCents: b('3000'),
      markupCents: b('1000'),
      downPaymentOutstandingCents: b('0'),
      installments: twoInstallments(),
    });
    // The first installment is overdue, so only the second (future) one is rebated.
    expect(q.rebateCents).toBe(b('500'));
    expect(q.amountDueCents).toBe(b('2500'));
  });

  it('counts only the open part of a partly paid future installment', () => {
    const q = computePayoff({
      today: '2026-01-15',
      rebateRule: 'proportional',
      financedCents: b('3000'),
      markupCents: b('1000'),
      downPaymentOutstandingCents: b('0'),
      installments: twoInstallments(b('1500'), b('0')),
    });
    expect(q.openCents).toBe(b('1500'));
    expect(q.rebateCents).toBe(b('500'));
    expect(q.amountDueCents).toBe(b('1000'));
  });

  it('adds an outstanding down payment with no rebate', () => {
    const q = computePayoff({
      today: '2026-01-15',
      rebateRule: 'proportional',
      financedCents: b('3000'),
      markupCents: b('1000'),
      downPaymentOutstandingCents: b('400'),
      installments: twoInstallments(),
    });
    expect(q.amountDueCents).toBe(b('2400'));
  });

  it('includes late penalties in the open amount', () => {
    const inst: PayoffInstallment[] = [
      { dueDate: '2026-04-01', scheduledCents: b('1500'), penaltyCents: b('100'), paidCents: b('0') },
    ];
    const q = computePayoff({
      today: '2026-01-15',
      rebateRule: 'none',
      financedCents: b('1500'),
      markupCents: b('0'),
      downPaymentOutstandingCents: b('0'),
      installments: inst,
    });
    expect(q.openCents).toBe(b('1600'));
  });
});

describe('markupShares', () => {
  it('sums exactly to the markup, with the remainder on the last installment', () => {
    const shares = markupShares(
      [
        { dueDate: 'a', scheduledCents: b('100'), penaltyCents: b('0'), paidCents: b('0') },
        { dueDate: 'b', scheduledCents: b('100'), penaltyCents: b('0'), paidCents: b('0') },
        { dueDate: 'c', scheduledCents: b('100'), penaltyCents: b('0'), paidCents: b('0') },
      ],
      b('100'),
    );
    expect(shares.reduce((s, x) => s + x, b('0'))).toBe(b('100'));
    expect(shares).toEqual([b('33'), b('33'), b('34')]);
  });
});

describe('rescheduleBalance', () => {
  it('new balance equals balance plus the extra markup', () => {
    const r = rescheduleBalance(b('300000'), '10');
    expect(r.extraMarkupCents).toBe(b('30000'));
    expect(r.newBalanceCents).toBe(b('330000'));
  });

  it('rounds the extra markup half-up to the centime', () => {
    // 1 cent at 50% is 0.5 cents, which rounds up to 1.
    expect(rescheduleBalance(b('1'), '50').extraMarkupCents).toBe(b('1'));
  });

  it('zero rate leaves the balance unchanged', () => {
    expect(rescheduleBalance(b('5000'), '0').newBalanceCents).toBe(b('5000'));
  });
});

describe('late penalty proration', () => {
  it('prorates the monthly rate by days late (15 of 30 days at 2.5%)', () => {
    expect(latePenaltyCents({ openCents: b('10000'), ratePercent: '2.5', daysLate: 15 })).toBe(b('125'));
  });

  it('caps the accrual at one month (30 days)', () => {
    expect(latePenaltyCents({ openCents: b('10000'), ratePercent: '2.5', daysLate: 90 })).toBe(b('250'));
  });

  it('returns zero for a zero rate, zero days or zero open amount', () => {
    expect(latePenaltyCents({ openCents: b('10000'), ratePercent: '0', daysLate: 10 })).toBe(b('0'));
    expect(latePenaltyCents({ openCents: b('10000'), ratePercent: '2.5', daysLate: 0 })).toBe(b('0'));
    expect(latePenaltyCents({ openCents: b('0'), ratePercent: '2.5', daysLate: 10 })).toBe(b('0'));
  });

  it('parses rates with up to four decimals and rejects junk', () => {
    expect(parseRateScaled('2.5')).toBe(b('25000'));
    expect(parseRateScaled('0.0001')).toBe(b('1'));
    expect(parseRateScaled('abc')).toBeNull();
    expect(parseRateScaled('1.23456')).toBeNull();
  });

  it('charges at most once per calendar month', () => {
    expect(penaltyDue(null, '2026-03-10')).toBe(true);
    expect(penaltyDue('2026-03', '2026-03-31')).toBe(false);
    expect(penaltyDue('2026-02', '2026-03-01')).toBe(true);
  });
});

describe('planPaymentReversal', () => {
  it('sums allocations per installment and the down payment', () => {
    const plan = planPaymentReversal(
      [
        { installmentId: 'i1', contractId: null, amountCents: b('700') },
        { installmentId: 'i1', contractId: null, amountCents: b('100') },
        { installmentId: 'i2', contractId: null, amountCents: b('200') },
        { installmentId: null, contractId: 'c1', amountCents: b('300') },
      ],
      new Map([
        ['i1', b('800')],
        ['i2', b('500')],
      ]),
      b('300'),
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.value.installmentDecrements.get('i1')).toBe(b('800'));
    expect(plan.value.installmentDecrements.get('i2')).toBe(b('200'));
    expect(plan.value.downPaymentDecrementCents).toBe(b('300'));
    expect(plan.value.totalCents).toBe(b('1300'));
  });

  it('refuses a reversal that would take an installment below zero paid', () => {
    const plan = planPaymentReversal(
      [{ installmentId: 'i1', contractId: null, amountCents: b('900') }],
      new Map([['i1', b('800')]]),
      b('0'),
    );
    expect(plan.ok).toBe(false);
  });

  it('refuses an allocation with no target', () => {
    const plan = planPaymentReversal([{ installmentId: null, contractId: null, amountCents: b('1') }], new Map(), b('0'));
    expect(plan.ok).toBe(false);
  });
});
