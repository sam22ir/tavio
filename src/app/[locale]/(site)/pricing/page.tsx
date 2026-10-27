import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { SAAS_PLAN_SEED, type SaasPlanSeed } from '@/modules/subscriptions/plans';
import { routing } from '@/i18n/routing';
import { buildMetadata } from '@/site/seo';
import { localeHref } from '@/site/content/nav';
import { PageHero, CtaBand, CtaLink, Faq, RevealItem, RevealList, ScreenStrip, Section, type PricingPlan } from '@/site/components';
import type { SolutionModuleKey } from '@/site/content/solutions';
import { PricingToggle } from './PricingToggle';

/** Comparison rows: one per module, mapped to the plan's module ids. */
const ROWS: { key: SolutionModuleKey; moduleId: string }[] = [
  { key: 'credit', moduleId: 'credit_sales' },
  { key: 'crm', moduleId: 'crm' },
  { key: 'invoicing', moduleId: 'invoicing' },
  { key: 'inventory', moduleId: 'inventory' },
  { key: 'pos', moduleId: 'pos' },
  { key: 'accounting', moduleId: 'accounting' },
  { key: 'hr', moduleId: 'hr' },
  { key: 'helpdesk', moduleId: 'projects' },
  { key: 'website', moduleId: 'website' },
  { key: 'platform', moduleId: 'platform' },
];

/** Formats a whole-DZD amount with space thousands separators. */
function formatDzd(amount: number): string {
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} DZD`;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site_pricing.pricing.meta' });
  return buildMetadata({ locale, path: '/pricing', title: t('title'), description: t('description') });
}

export default async function PricingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_pricing');
  const tHome = await getTranslations('site.home');

  const moduleLabel = (key: SolutionModuleKey) => t(`solutions.modules.${key}`);
  const signupHref = localeHref(locale, '/signup');
  const planFeatures = tHome.raw('pricing.features') as Record<string, string[]>;

  const buildPlans = (plan: SaasPlanSeed, period: 'monthly' | 'yearly'): PricingPlan => {
    const monthlyDzd = Number(plan.pricePerUserCents / 100n);
    const dzd = period === 'monthly' ? monthlyDzd : monthlyDzd * 10;
    const isPro = plan.code === 'pro';
    return {
      name: tHome(`pricing.planNames.${plan.code}`),
      price: dzd === 0 ? t('pricing.free') : formatDzd(dzd),
      period: dzd === 0 ? '' : t(period === 'monthly' ? 'pricing.perUserMonth' : 'pricing.perUserYear'),
      users: t('pricing.usersLimit', { count: plan.maxUsers }),
      features: planFeatures[plan.code] ?? [],
      href: signupHref,
      cta: t('pricing.cta'),
      highlighted: isPro,
      badge: isPro ? t('pricing.popular') : undefined,
    };
  };

  const monthly = SAAS_PLAN_SEED.map((p) => buildPlans(p, 'monthly'));
  const yearly = SAAS_PLAN_SEED.map((p) => buildPlans(p, 'yearly'));
  const payment = t.raw('pricing.payment.items') as { title: string; body: string }[];
  const faq = t.raw('pricing.faq.items') as { question: string; answer: string }[];
  const serviceItems = t.raw('pricing.services.items') as { title: string; body: string }[];

  const seatPlans = SAAS_PLAN_SEED.map((p) => ({
    code: p.code,
    name: tHome(`pricing.planNames.${p.code}`),
    monthlyDzd: Number(p.pricePerUserCents / 100n),
    maxUsers: p.maxUsers,
  }));

  return (
    <>
      <PageHero title={t('pricing.title')} subtitle={t('pricing.body')} />

      {/* Plans, then the seat calculator that reads the same prices. */}
      <Section className="pt-12 md:pt-20">
        <PricingToggle
          monthly={monthly}
          yearly={yearly}
          seatPlans={seatPlans}
          labels={{
            monthly: t('pricing.monthly'),
            yearly: t('pricing.yearly'),
            badge: t('pricing.yearlyBadge'),
            save: t('pricing.yearlySave'),
            seats: t('pricing.compareUsers'),
            free: t('pricing.free'),
            perUserMonth: t('pricing.perUserMonth'),
            perUserYear: t('pricing.perUserYear'),
          }}
        />
        <p className="s-body mt-8">{t('pricing.indicative')}</p>
      </Section>

      {/* Comparison: a real table, tone steps between rows. */}
      <Section tone="muted">
        <div className="flex flex-col gap-12">
          <h2 className="s-h2">{t('pricing.compareTitle')}</h2>
          <div>
            <table className="w-full border-collapse text-start text-[1rem] md:text-[1.125rem]">
              <caption className="sr-only">{t('pricing.compareCaption')}</caption>
              <thead>
                <tr className="bg-[var(--s-ink)] text-white">
                  <th scope="col" className="p-3 text-start font-semibold md:p-5">
                    {t('pricing.compareFeature')}
                  </th>
                  {SAAS_PLAN_SEED.map((plan) => (
                    <th key={plan.code} scope="col" className="p-3 text-start font-semibold last:text-end md:p-5">
                      {tHome(`pricing.planNames.${plan.code}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-white">
                  <th scope="row" className="p-3 text-start font-semibold md:p-5">
                    {t('pricing.compareUsers')}
                  </th>
                  {SAAS_PLAN_SEED.map((plan) => (
                    <td key={plan.code} className="p-3 tabular-nums last:text-end md:p-5">
                      {t('pricing.usersLimit', { count: plan.maxUsers })}
                    </td>
                  ))}
                </tr>
                {ROWS.map((row, ri) => (
                  <tr key={row.key} className={ri % 2 === 0 ? 'bg-[var(--background)]' : 'bg-white'}>
                    <th scope="row" className="p-3 text-start font-semibold md:p-5">
                      {moduleLabel(row.key)}
                    </th>
                    {SAAS_PLAN_SEED.map((plan) => {
                      const has = plan.modules.includes(row.moduleId);
                      return (
                        <td key={plan.code} className="p-3 font-semibold last:text-end md:p-5">
                          {has ? (
                            <span className="text-[color:var(--s-accent)]">{t('pricing.yes')}</span>
                          ) : (
                            <span className="text-[color:var(--s-muted)]">{t('pricing.no')}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      <section className="s-wrap pb-20 md:pb-36">
        <ScreenStrip locale={locale} />
      </section>

      {/* Services on quote. */}
      <Section tone="muted">
        <div className="flex flex-col gap-14">
          <div className="grid gap-6 md:grid-cols-12 md:gap-10">
            <h2 className="s-h2 md:col-span-7">{t('pricing.services.title')}</h2>
            <p className="s-body max-w-[46ch] md:col-span-5 md:col-start-8">{t('pricing.services.body')}</p>
          </div>
          <RevealList className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            {serviceItems.map((item) => (
              <RevealItem key={item.title} className="s-tone flex min-h-[16rem] flex-col gap-4 p-6">
                <h3 className="s-h3">{item.title}</h3>
                <p className="s-body mt-auto">{item.body}</p>
              </RevealItem>
            ))}
          </RevealList>
          <div>
            <CtaLink href={localeHref(locale, '/services')} label={t('pricing.services.cta')} variant="dark" />
          </div>
        </div>
      </Section>

      {/* Payment methods. */}
      <Section>
        <div className="flex flex-col gap-14">
          <div className="grid gap-6 md:grid-cols-12 md:gap-10">
            <h2 className="s-h2 md:col-span-7">{t('pricing.payment.title')}</h2>
            <p className="s-body max-w-[46ch] md:col-span-5 md:col-start-8">{t('pricing.payment.body')}</p>
          </div>
          <RevealList className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
            {payment.map((item) => (
              <RevealItem key={item.title} className="s-panel flex min-h-[14rem] flex-col gap-4 p-6 md:p-8">
                <h3 className="s-h3">{item.title}</h3>
                <p className="s-body mt-auto">{item.body}</p>
              </RevealItem>
            ))}
          </RevealList>
        </div>
      </Section>

      <Section tone="muted">
        <div className="flex flex-col gap-16 md:gap-24">
          <h2 className="s-h2">{t('pricing.faq.title')}</h2>
          <Faq items={faq} />
        </div>
      </Section>

      <CtaBand
        title={t('pricing.bottomCta.title')}
        body={t('pricing.bottomCta.body')}
        primary={{ label: t('pricing.cta'), href: signupHref }}
      />
    </>
  );
}
