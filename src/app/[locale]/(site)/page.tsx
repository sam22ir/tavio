import type { Metadata } from 'next';
import Image from 'next/image';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { SAAS_PLAN_SEED } from '@/modules/subscriptions/plans';
import { routing } from '@/i18n/routing';
import { localeHref } from '@/site/content/nav';
import {
  ContrastFields,
  CtaBand,
  CtaLink,
  DeviceFrame,
  Faq,
  FeatureList,
  ModuleWall,
  PillarBar,
  PricingCards,
  Reveal,
  RevealItem,
  RevealList,
  Section,
  SectionHeading,
  StageBar,
  type PricingPlan,
} from '@/site/components';
import { screenSrc } from '@/site/components/DeviceFrame';

/** Formats a whole-DZD amount with thin-space thousands separators. */
function formatDzd(amount: number): string {
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} DZD`;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site.home.meta' });
  return { title: t('title'), description: t('description') };
}

type Row = { eyebrow: string; title: string; body: string; screen: string; items: { title: string; body: string }[] };

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site.home');

  const pillars = t.raw('pillars.items') as { slug: string; title: string; body: string; modules: string[] }[];
  const method = t.raw('method.steps') as { title: string; body: string }[];
  const rows = t.raw('platform.rows') as Row[];
  const orbit = t.raw('orbit.items') as { slug: string; title: string }[];
  const points = t.raw('builders.points') as { title: string; body: string }[];
  const services = t.raw('services.items') as { title: string; body: string }[];
  const faq = t.raw('faq.items') as { question: string; answer: string }[];
  const withoutItems = t.raw('contrast.withoutItems') as string[];
  const withItems = t.raw('contrast.withItems') as string[];
  const planFeatures = t.raw('pricing.features') as Record<string, string[]>;
  // The headline's marked words (`*a system*`) are where the real product picture sits in the sentence.
  const [lead, marked = '', tail = ''] = t('hero.title').split('*');
  const chips = (t.raw('hero.chips') as string[]).map((c) => c.replace(/^\p{Extended_Pictographic}️?\s*/u, ''));

  const plans: PricingPlan[] = SAAS_PLAN_SEED.map((plan) => {
    const dzd = Number(plan.pricePerUserCents / 100n);
    const isPro = plan.code === 'pro';
    return {
      name: t(`pricing.planNames.${plan.code}`),
      price: dzd === 0 ? t('pricing.free') : formatDzd(dzd),
      period: dzd === 0 ? '' : t('pricing.perUser'),
      users: t('pricing.users', { count: plan.maxUsers }),
      features: planFeatures[plan.code] ?? [],
      href: localeHref(locale, '/signup'),
      cta: t('pricing.planCta'),
      highlighted: isPro,
      badge: isPro ? t('pricing.popular') : undefined,
    };
  });

  return (
    <>
      {/* Hero: the sentence is the layout. The real dashboard sits in the sentence where a word would be. */}
      <section className="pt-10 md:pt-16">
        <div className="s-wrap flex flex-col gap-10 md:gap-14">
          <h1 className="s-display">
            {lead}
            <span className="s-slot s-shutter" aria-hidden>
              <Image src={screenSrc('dashboard', locale)} alt="" width={1440} height={900} priority className="" />
            </span>
            {marked}
            {tail}
          </h1>
          <div className="grid items-start gap-8 md:grid-cols-12">
            <p className="s-lead max-w-[36ch] md:col-span-6">{t('hero.subtitle')}</p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 md:col-span-5 md:col-start-7 md:justify-end">
              <CtaLink href={localeHref(locale, '/contact?type=audit')} label={t('hero.primary')} variant="accent" />
              <CtaLink href={localeHref(locale, '/features/platform')} label={t('hero.secondary')} variant="light" arrow={false} />
            </div>
          </div>
          <p className="s-body">{chips.join(' · ')}</p>
          <div className="grid items-end gap-1.5 md:grid-cols-12">
            <DeviceFrame name="dashboard" locale={locale} priority className="md:col-span-9" alt="" />
            <DeviceFrame name="phone-dashboard" locale={locale} device="phone" priority className="mx-auto w-[60%] md:col-span-3 md:w-full" alt="" />
          </div>
        </div>
      </section>

      {/* Without and with Revora: two flat fields. */}
      <Section>
        <div className="flex flex-col gap-16">
          <SectionHeading title={t('contrast.title')} />
          <ContrastFields before={withoutItems} after={withItems} beforeLabel={t('contrast.withoutTitle')} afterLabel={t('contrast.withTitle')} />
        </div>
      </Section>

      {/* The five pillars as one bar. The live part: pick a segment. */}
      <Section tone="muted">
        <div className="flex flex-col gap-16">
          <SectionHeading title={t('pillars.title')} body={t('pillars.body')} />
          <PillarBar
            pillars={pillars.map((p) => ({ ...p, href: localeHref(locale, `/features/${p.slug}`) }))}
          />
        </div>
      </Section>

      {/* Our method: stages as one bar. */}
      <Section>
        <div className="flex flex-col gap-16">
          <SectionHeading title={t('method.title')} />
          <StageBar steps={method} />
        </div>
      </Section>

      {/* The platform: the real screens, each beside its short list. */}
      <Section tone="muted">
        <div className="flex flex-col gap-24 md:gap-32">
          <SectionHeading title={t('platform.title')} body={t('platform.body')} />
          {rows.map((row, i) => (
            <div key={row.screen} className="grid items-center gap-10 md:grid-cols-12 md:gap-12">
              <div className={`flex flex-col gap-6 md:col-span-5 ${i % 2 === 1 ? 'md:order-2 md:col-start-7' : ''}`}>
                <h3 className="s-h3 max-w-[18ch]">{row.title.replace(/\*/g, '')}</h3>
                <p className="s-body">{row.body}</p>
                <FeatureList items={row.items} />
              </div>
              <Reveal className={`min-w-0 md:col-span-6 ${i % 2 === 1 ? 'md:order-1 md:col-start-1' : 'md:col-start-7'}`}>
                <DeviceFrame name={row.screen} locale={locale} alt={row.title.replace(/\*/g, '')} />
              </Reveal>
            </div>
          ))}
        </div>
      </Section>

      <Section id="modules">
        <div className="flex flex-col gap-14">
          <SectionHeading title={t('orbit.title')} body={t('orbit.body')} />
          <ModuleWall items={orbit.map((m) => ({ title: m.title, href: localeHref(locale, `/features/${m.slug}`) }))} />
        </div>
      </Section>

      {/* Built by practitioners: no people, no logos, no counts. */}
      <Section tone="muted">
        <div className="grid gap-12 md:grid-cols-12 md:gap-10">
          <div className="md:col-span-5">
            <SectionHeading title={t('builders.title')} body={t('builders.body')} />
          </div>
          <RevealList className="flex flex-col gap-10 md:col-span-6 md:col-start-7">
            {points.map((point) => (
              <RevealItem key={point.title} className="flex flex-col gap-2">
                <h3 className="s-h3">{point.title}</h3>
                <p className="s-body max-w-[50ch]">{point.body}</p>
              </RevealItem>
            ))}
          </RevealList>
        </div>
      </Section>

      {/* Services teaser. */}
      <Section>
        <div className="flex flex-col gap-14">
          <SectionHeading title={t('services.title')} body={t('services.body')} />
          <RevealList className="grid grid-cols-1 gap-1.5 md:grid-cols-2 lg:grid-cols-4">
            {services.map((service) => (
              <RevealItem key={service.title} className="s-tone flex min-h-[18rem] flex-col gap-4 p-6 md:p-8">
                <h3 className="s-h3">{service.title}</h3>
                <p className="s-body mt-auto">{service.body}</p>
              </RevealItem>
            ))}
          </RevealList>
          <div>
            <CtaLink href={localeHref(locale, '/services')} label={t('services.cta')} variant="dark" />
          </div>
        </div>
      </Section>

      {/* Pricing teaser: indicative prices. */}
      <Section tone="muted">
        <div className="flex flex-col gap-14">
          <SectionHeading title={t('pricing.title')} body={t('pricing.body')} />
          <PricingCards plans={plans} />
          <div>
            <CtaLink href={localeHref(locale, '/pricing')} label={t('pricing.cta')} variant="dark" />
          </div>
        </div>
      </Section>

      <Section>
        <div className="flex flex-col gap-16 md:gap-24">
          <SectionHeading title={t('faq.title')} />
          <Faq items={faq} />
        </div>
      </Section>

      {/* Final CTA: the Revora blue field. */}
      <CtaBand
        title={t('cta.title')}
        body={t('cta.body')}
        primary={{ href: localeHref(locale, '/contact?type=audit'), label: t('cta.primary') }}
      />
    </>
  );
}
