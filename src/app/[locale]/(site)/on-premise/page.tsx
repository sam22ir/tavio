import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { localeHref } from '@/site/content/nav';
import { buildMetadata } from '@/site/seo';
import { PageHero, CtaBand, CtaLink, RevealItem, RevealList, ScreenStrip, Section, StageBar } from '@/site/components';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site_pricing.onPremise.meta' });
  return buildMetadata({ locale, path: '/on-premise', title: t('title'), description: t('description') });
}


export default async function OnPremisePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_pricing.onPremise');
  const requirements = t.raw('requirements') as string[];
  const steps = t.raw('steps') as { title: string; body: string }[];
  const guarantees = t.raw('guarantees') as { title: string; body: string }[];
  const backups = t.raw('backups') as string[];
  const contactHref = localeHref(locale, '/contact');

  return (
    <>
      <PageHero
        title={t('title')}
        subtitle={t('body')}
        actions={<CtaLink href={contactHref} label={t('cta')} variant="accent" />}
      />

      <section className="s-wrap pt-12 md:pt-20">
        <ScreenStrip locale={locale} />
      </section>

      {/* Guarantees: four fields. */}
      <Section>
        <RevealList className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {guarantees.map((item, i) => (
            <RevealItem key={item.title} className={`flex min-h-[18rem] flex-col justify-between gap-8 p-6 md:p-10 ${i === 0 ? 's-blue' : 's-tone'}`}>
              <h2 className="s-h3">{item.title}</h2>
              <p className="s-body max-w-[46ch]">{item.body}</p>
            </RevealItem>
          ))}
        </RevealList>
      </Section>

      {/* Install steps. */}
      <Section tone="muted">
        <div className="flex flex-col gap-16">
          <h2 className="s-h2">{t('stepsTitle')}</h2>
          <StageBar steps={steps} />
        </div>
      </Section>

      {/* Requirements, backups, support and the legal note. */}
      <Section>
        <div className="grid gap-16 md:grid-cols-2 md:gap-x-10 md:gap-y-24">
          <div className="flex flex-col gap-6">
            <h2 className="s-h3">{t('requirementsTitle')}</h2>
            <ul className="flex flex-col gap-3 text-[1.125rem]">
              {requirements.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-6">
            <h2 className="s-h3">{t('backupsTitle')}</h2>
            <ul className="flex flex-col gap-3 text-[1.125rem]">
              {backups.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-4">
            <h2 className="s-h3">{t('supportTitle')}</h2>
            <p className="s-body max-w-[46ch]">{t('support')}</p>
          </div>
          <div className="s-tone flex flex-col gap-4 p-6 md:p-8">
            <h2 className="s-h3">{t('legalTitle')}</h2>
            <p className="s-body max-w-[46ch]">{t('legal').replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')}</p>
          </div>
        </div>
      </Section>

      <CtaBand
        title={t('ctaTitle')}
        body={t('ctaBody')}
        primary={{ label: t('cta'), href: contactHref }}
        secondary={{ label: t('pricingCta'), href: localeHref(locale, '/pricing') }}
      />
    </>
  );
}
