'use client';

import { useState } from 'react';
import { PricingCards, type PricingPlan } from '@/site/components/PricingCards';

export interface SeatPlan {
  code: string;
  name: string;
  /** Whole DZD per user per month. 0 for the free plan. */
  monthlyDzd: number;
  maxUsers: number;
}

const fmt = (n: number) => `${n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} DZD`;

/**
 * Monthly / yearly switch, the plan fields, and a seat calculator that reads the same seed prices:
 * pick a plan, set the team size, read the total. The calculator is the live part of the pricing page.
 */
export function PricingToggle({
  monthly,
  yearly,
  seatPlans,
  labels,
}: {
  monthly: PricingPlan[];
  yearly: PricingPlan[];
  seatPlans: SeatPlan[];
  labels: { monthly: string; yearly: string; badge: string; save: string; seats: string; free: string; perUserMonth: string; perUserYear: string };
}) {
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [planIdx, setPlanIdx] = useState(1);
  const [seats, setSeats] = useState(3);
  const plans = period === 'monthly' ? monthly : yearly;

  const plan = (seatPlans[planIdx] ?? seatPlans[0]) as SeatPlan;
  const seatCount = Math.min(Math.max(seats, 1), plan.maxUsers);
  const unit = plan.monthlyDzd * (period === 'monthly' ? 1 : 10);
  const total = unit * seatCount;

  const segment = (id: 'monthly' | 'yearly', label: string, chip?: string) => {
    const selected = period === id;
    return (
      <button
        type="button"
        role="tab"
        aria-selected={selected}
        onClick={() => setPeriod(id)}
        className={`inline-flex min-h-12 items-center justify-center gap-2 px-6 text-[1rem] font-semibold transition-colors ${selected ? 'bg-[var(--s-ink)] text-white' : 'bg-white text-[color:var(--s-ink)] hover:bg-[var(--s-accent-soft)]'}`}
      >
        {label}
        {chip ? <span className="text-[1rem] font-semibold opacity-80">{chip}</span> : null}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-1.5">
        <div role="tablist" aria-label={`${labels.monthly} / ${labels.yearly}`} className="flex w-fit max-w-full flex-wrap gap-1.5">
          {segment('monthly', labels.monthly)}
          {segment('yearly', labels.yearly, labels.save)}
        </div>
        <PricingCards plans={plans} />
      </div>

      <div className="s-night grid gap-10 p-6 md:grid-cols-12 md:gap-10 md:p-10">
        <div className="flex flex-col gap-8 md:col-span-6">
          <div role="group" aria-label={labels.seats} className="flex flex-wrap gap-1.5">
            {seatPlans.map((p, i) => (
              <button
                key={p.code}
                type="button"
                aria-pressed={i === planIdx}
                onClick={() => {
                  setPlanIdx(i);
                  setSeats((s) => Math.min(s, p.maxUsers));
                }}
                className={`min-h-12 px-5 text-[1rem] font-semibold transition-colors ${i === planIdx ? 'bg-white text-[color:var(--s-night)]' : 'bg-white/10 text-white hover:bg-white/20'}`}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4">
            <label htmlFor="seat-range" className="w-[7rem] shrink-0 text-[1.125rem] font-semibold md:w-[9rem]">
              {labels.seats}
            </label>
            <div className="flex min-w-0 flex-1 items-center gap-5">
              <input
                id="seat-range"
                type="range"
                min={1}
                max={plan.maxUsers}
                step={1}
                value={seatCount}
                disabled={plan.maxUsers === 1}
                onChange={(e) => setSeats(Number(e.target.value))}
                className="h-12 w-full min-w-0 accent-white"
              />
              <output htmlFor="seat-range" className="min-w-[3ch] text-end s-big tabular-nums">
                {seatCount}
              </output>
            </div>
          </div>
        </div>
        <div className="order-first flex flex-col justify-end gap-3 md:order-none md:col-span-6 md:col-start-7 md:items-end md:text-end" aria-live="polite">
          <p className="s-big">
            <bdi>{total === 0 ? labels.free : fmt(total)}</bdi>
          </p>
          <p className="s-muted text-[1.125rem]">
            <bdi>
              {seatCount} × {unit === 0 ? labels.free : fmt(unit)}
            </bdi>{' '}
            {unit === 0 ? '' : period === 'monthly' ? labels.perUserMonth : labels.perUserYear}
          </p>
        </div>
      </div>
    </div>
  );
}
