import type { Metadata } from 'next';
import Link from 'next/link';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { buildMetadata, SOLUTION_SLUGS } from '@/site/seo';
import { SOLUTION_SEEDS } from '@/site/content/solutions';
import { localeHref } from '@/site/content/nav';
import { PageHero, CtaBand, CtaLink, DeviceFrame, RevealItem, RevealList, Section } from '@/site/components';


export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site_pricing.solutions.indexMeta' });
  return buildMetadata({ locale, path: '/solutions', title: t('title'), description: t('description') });
}

export default async function SolutionsIndexPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_pricing.solutions');

  return (
    <>
      <PageHero title={t('indexTitle')} subtitle={t('indexBody')} />

      {/* One row per business type: the title large, the problem in one line, a link. */}
      <Section className="pt-12 md:pt-20">
        <RevealList className="grid grid-cols-1 gap-1.5 md:grid-cols-2 lg:grid-cols-3">
          {SOLUTION_SLUGS.map((slug) => (
            <RevealItem key={slug} className="h-full">
              <Link href={localeHref(locale, `/solutions/${slug}`)} className="s-tone s-lift group flex h-full min-h-[18rem] flex-col justify-between gap-8 p-6 md:p-8">
                <div className="-mx-6 -mt-6 aspect-[16/10] overflow-hidden md:-mx-8 md:-mt-8">
                  <DeviceFrame name={SOLUTION_SEEDS[slug].screen} locale={locale} alt="" className="h-full [&_img]:h-full [&_img]:object-cover [&_img]:object-left-top" />
                </div>
                <h2 className="s-h3">{t(`items.${slug}.title`)}</h2>
                <div className="flex flex-col gap-4">
                  <p className="s-body">{t(`items.${slug}.problemLine`)}</p>
                  <span className="s-link">
                    {t('open')} <span aria-hidden className="s-flip-rtl inline-block">&rarr;</span>
                  </span>
                </div>
              </Link>
            </RevealItem>
          ))}
        </RevealList>
      </Section>

      <Section tone="muted">
        <div className="grid gap-8 md:grid-cols-12 md:items-end">
          <div className="flex flex-col gap-5 md:col-span-6">
            <h2 className="s-h2">{t('services.title')}</h2>
            <p className="s-body max-w-[50ch]">{t('services.body')}</p>
          </div>
          <div className="md:col-span-4 md:col-start-7 md:justify-self-end">
            <CtaLink href={localeHref(locale, '/services')} label={t('services.cta')} variant="dark" />
          </div>
        </div>
      </Section>

      <CtaBand
        title={t('ctaTitle')}
        body={t('ctaBody')}
        primary={{ label: t('cta'), href: localeHref(locale, '/signup') }}
      />
    </>
  );
}
