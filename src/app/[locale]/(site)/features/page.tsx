import type { Metadata } from 'next';
import Link from 'next/link';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { FEATURES, PILLARS } from '@/site/content/features';
import { localeHref } from '@/site/content/nav';
import { buildMetadata } from '@/site/seo';
import { PageHero, CtaBand, RevealItem, RevealList, ScreenStrip, Section } from '@/site/components';


export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site_features' });
  return buildMetadata({
    locale,
    path: '/features',
    title: t('overview.metaTitle'),
    description: t('overview.metaDescription'),
  });
}

export default async function FeaturesOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_features');

  return (
    <>
      <PageHero title={t('overview.title')} subtitle={t('overview.body')} />

      <section className="s-wrap pt-12 md:pt-20">
        <ScreenStrip locale={locale} />
      </section>

      {/* The five growth pillars, each with its modules as large linked rows. */}
      {PILLARS.map((pillar, pi) => {
        const modules = FEATURES.filter((f) => (pillar.slugs as readonly string[]).includes(f.slug));
        return (
          <Section key={pillar.key} tone={pi % 2 === 0 ? 'muted' : 'default'} className={pi === 0 ? 'mt-12 md:mt-20' : undefined}>
            <div className="grid gap-12 md:grid-cols-12 md:gap-10">
              <div className="flex flex-col gap-6 md:col-span-5">
                <h2 className="s-h2">{t(`overview.pillars.${pillar.key}.title`)}</h2>
                <p className="s-body max-w-[40ch]">{t(`overview.pillars.${pillar.key}.body`)}</p>
              </div>
              <RevealList className="flex flex-col gap-8 md:col-span-6 md:col-start-7">
                {modules.map((f) => (
                  <RevealItem key={f.slug}>
                    <Link href={localeHref(locale, `/features/${f.slug}`)} className="group flex flex-col gap-2">
                      <h3 className="s-h3 transition-colors group-hover:text-[color:var(--s-accent)]">
                        {t(`items.${f.slug}.title`)} <span aria-hidden className="s-flip-rtl inline-block transition-transform group-hover:translate-x-1">&rarr;</span>
                      </h3>
                      <p className="s-body max-w-[46ch]">{t(`items.${f.slug}.tagline`)}</p>
                    </Link>
                  </RevealItem>
                ))}
              </RevealList>
            </div>
          </Section>
        );
      })}

      <CtaBand
        title={t('detail.ctaTitle')}
        body={t('detail.ctaBody')}
        primary={{ label: t('detail.ctaPrimary'), href: localeHref(locale, '/signup') }}
      />
    </>
  );
}
