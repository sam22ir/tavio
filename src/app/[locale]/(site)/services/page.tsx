import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { localeHref } from '@/site/content/nav';
import { buildMetadata } from '@/site/seo';
import { PageHero, CtaBand, CtaLink, Faq, RevealItem, RevealList, ScreenStrip, Section, StageBar } from '@/site/components';


export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site_services.meta' });
  return buildMetadata({ locale: locale as Locale, path: '/services', title: t('title'), description: t('description') });
}

export default async function ServicesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_services');

  const items = t.raw('services.items') as { title: string; body: string; outcomes: string[]; duration: string }[];
  const chips = t.raw('audience.chips') as string[];
  const steps = t.raw('process.steps') as { title: string; body: string }[];
  const faq = t.raw('faq.items') as { question: string; answer: string }[];

  return (
    <>
      <PageHero
        title={t('hero.title')}
        subtitle={t('hero.subtitle')}
        actions={<CtaLink href={localeHref(locale, '/contact?type=audit')} label={t('hero.primary')} variant="accent" />}
      />

      <section className="s-wrap pt-12 md:pt-20">
        <ScreenStrip locale={locale} />
      </section>

      {/* Four services, each a full-width field: title and body on the start side, outcomes on the far side. */}
      <Section>
        <div className="flex flex-col gap-14">
          <h2 className="s-h2">{t('services.title')}</h2>
          <RevealList className="flex flex-col gap-1.5">
            {items.map((item, i) => (
              <RevealItem key={item.title} className={`grid gap-8 p-6 md:grid-cols-12 md:gap-10 md:p-10 ${i % 2 === 0 ? 's-tone' : 's-panel'}`}>
                <div className="flex flex-col gap-5 md:col-span-6">
                  <h3 className="s-h3">{item.title}</h3>
                  <p className="s-body max-w-[48ch]">{item.body}</p>
                  <p className="font-semibold text-[color:var(--s-accent)]">
                    {t('services.durationLabel')} : {item.duration}
                  </p>
                </div>
                <ul className="flex flex-col gap-3 text-[1.125rem] md:col-span-5 md:col-start-7">
                  {item.outcomes.map((outcome) => (
                    <li key={outcome}>{outcome}</li>
                  ))}
                </ul>
              </RevealItem>
            ))}
          </RevealList>
        </div>
      </Section>

      {/* Who is it for. */}
      <Section tone="muted">
        <div className="flex flex-col gap-12">
          <div className="grid gap-6 md:grid-cols-12 md:gap-10">
            <h2 className="s-h2 md:col-span-6">{t('audience.title')}</h2>
            <p className="s-body max-w-[46ch] md:col-span-4 md:col-start-7">{t('audience.body')}</p>
          </div>
          <ul className="flex flex-wrap gap-x-8 gap-y-3 s-big">
            {chips.map((chip) => (
              <li key={chip}>{chip}</li>
            ))}
          </ul>
        </div>
      </Section>

      {/* How we work. */}
      <Section>
        <div className="flex flex-col gap-16">
          <div className="grid gap-6 md:grid-cols-12 md:gap-10">
            <h2 className="s-h2 md:col-span-6">{t('process.title')}</h2>
            <p className="s-body max-w-[46ch] md:col-span-4 md:col-start-7">{t('process.body')}</p>
          </div>
          <StageBar steps={steps} />
        </div>
      </Section>

      <Section tone="muted">
        <div className="flex flex-col gap-16 md:gap-24">
          <h2 className="s-h2">{t('faq.title')}</h2>
          <Faq items={faq} />
        </div>
      </Section>

      <CtaBand
        title={t('cta.title')}
        body={t('cta.body')}
        primary={{ label: t('cta.primary'), href: localeHref(locale, '/contact?type=audit') }}
        secondary={{ label: t('cta.secondary'), href: localeHref(locale, '/contact') }}
      />
    </>
  );
}
