import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { localeHref } from '@/site/content/nav';
import { buildMetadata } from '@/site/seo';
import { PageHero, CtaBand, RevealItem, RevealList, ScreenStrip, Section, StageBar } from '@/site/components';


export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site_company.about.meta' });
  return buildMetadata({ locale: locale as Locale, path: '/about', title: t('title'), description: t('description') });
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_company.about');

  const principles = t.raw('principles.items') as { title: string; body: string }[];
  const steps = t.raw('roadmap.steps') as { title: string; body: string }[];

  return (
    <>
      <PageHero title={t('title')} subtitle={t('body')} />

      {/* Principles: one field per principle, the first one wider. */}
      <Section className="pt-12 md:pt-20">
        <div className="flex flex-col gap-14">
          <h2 className="s-h2">{t('principles.title')}</h2>
          <RevealList className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
            {principles.map((item, i) => (
              <RevealItem
                key={item.title}
                className={`flex min-h-[18rem] flex-col justify-between gap-8 p-6 md:p-8 ${i === 0 ? 's-blue md:col-span-2' : 's-tone'}`}
              >
                <h3 className="s-h3">{item.title}</h3>
                <p className="s-body max-w-[52ch]">{item.body}</p>
              </RevealItem>
            ))}
          </RevealList>
        </div>
      </Section>

      <section className="s-wrap pb-4 md:pb-8">
        <ScreenStrip locale={locale} />
      </section>

      {/* Where we're going. */}
      <Section tone="muted">
        <div className="flex flex-col gap-16">
          <div className="grid gap-6 md:grid-cols-12 md:gap-10">
            <h2 className="s-h2 md:col-span-7">{t('roadmap.title')}</h2>
            <p className="s-body max-w-[46ch] md:col-span-5 md:col-start-8">{t('roadmap.body')}</p>
          </div>
          <StageBar steps={steps} />
        </div>
      </Section>

      <CtaBand
        title={t('cta.title')}
        body={t('cta.body')}
        primary={{ label: t('cta.primary'), href: localeHref(locale, '/signup') }}
      />
    </>
  );
}
