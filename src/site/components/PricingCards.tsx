import { CtaLink } from './CtaLink';

export interface PricingPlan {
  name: string;
  /** Preformatted price, e.g. "2 900 DZD" or "Free". */
  price: string;
  /** Period line, e.g. "/ user / month". */
  period: string;
  /** Seat limit line, e.g. "Up to 5 users". */
  users: string;
  features: string[];
  href: string;
  cta: string;
  /** Marks the plan most buyers pick. Shown as the blue field. */
  highlighted?: boolean;
  badge?: string;
}

/**
 * Three plans as three flat fields: the price is the biggest thing in each, the picked plan is the blue one.
 * Mobile: stacked. Desktop: one column per plan.
 */
export function PricingCards({ plans }: { plans: PricingPlan[] }) {
  return (
    <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
      {plans.map((plan) => (
        <li
          key={plan.name}
          className={`flex min-h-[28rem] flex-col gap-8 p-6 md:p-8 ${plan.highlighted ? 's-blue' : 's-panel'}`}
        >
          <h3 className="s-lead">{plan.name}</h3>
          <div className="flex flex-col gap-1">
            <p className="s-big">
              <bdi>{plan.price}</bdi>
            </p>
            <p className="text-[1rem]">{plan.period}</p>
          </div>
          <p className="text-[1.125rem] font-semibold">{plan.users}{plan.badge ? ` · ${plan.badge}` : ''}</p>
          <ul className="flex flex-1 flex-col gap-2 text-[1.125rem]">
            {plan.features.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <CtaLink href={plan.href} label={plan.cta} variant={plan.highlighted ? 'accent' : 'dark'} arrow={false} />
        </li>
      ))}
    </ul>
  );
}
