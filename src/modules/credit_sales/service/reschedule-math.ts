// Pure reschedule math. No DB. The new schedule is built with buildSchedule, so its lines sum to the new balance.
import { applyRate, type Cents } from '@/core/money';

export interface RescheduleBalance {
  balanceCents: Cents;
  extraMarkupCents: Cents;
  newBalanceCents: Cents;
}

/** New balance = remaining balance + extra markup (rate in percent, e.g. "5"). Half-up on the markup. */
export function rescheduleBalance(balanceCents: Cents, extraMarkupRate: string): RescheduleBalance {
  const extraMarkupCents = applyRate(balanceCents, extraMarkupRate);
  return { balanceCents, extraMarkupCents, newBalanceCents: balanceCents + extraMarkupCents };
}
