import type { Metadata } from 'next';
import Link from 'next/link';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { getFeature } from '@/site/content/features';
import { localeHref } from '@/site/content/nav';
import { buildMetadata, FEATURE_SLUGS } from '@/site/seo';
import { PageHero, CtaBand, CtaLink, DeviceFrame, FeatureList, Section } from '@/site/components';

interface FeatureCopy {
  title: string;
  tagline: string;
  body: string;
  headline: string;
  capabilities: string[];
}

type Params = Promise<{ locale: string; slug: string }>;

/** Prerender every module page for each locale. Unknown slugs fall through to `notFound()`. */
/** Only the listed slugs exist; anything else is a 404 at build time. */
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => FEATURE_SLUGS.map((slug) => ({ locale, slug })));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale) || !getFeature(slug)) return {};
  const t = await getTranslations({ locale, namespace: 'site_features' });
  const item = t.raw(`items.${slug}`) as FeatureCopy;
  return buildMetadata({ locale, path: `/features/${slug}`, title: item.title, description: item.tagline });
}

export default async function FeatureDetailPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const feature = getFeature(slug);
  if (!feature) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_features');
  const item = t.raw(`items.${feature.slug}`) as FeatureCopy;
  const related = feature.related.map((rel) => getFeature(rel)).filter((f) => f !== undefined);

  return (
    <>
      <PageHero
        title={item.headline}
        subtitle={`${item.title}. ${item.tagline}`}
        actions={
          <>
            <CtaLink href={localeHref(locale, '/signup')} label={t('detail.cta')} variant="accent" />
            <CtaLink href={localeHref(locale, '/pricing')} label={t('detail.secondary')} variant="light" arrow={false} />
          </>
        }
      />

      {/* Large real screenshot. */}
      <section className="pt-12 md:pt-16">
        <div className="s-wrap">
          <DeviceFrame name={feature.screen} locale={locale} alt={item.title} priority className="w-full" />
        </div>
      </section>

      {/* Capabilities: body on the left, the list on the right. */}
      <Section className="mt-12 md:mt-20" tone="muted">
        <div className="grid gap-12 md:grid-cols-12 md:gap-10">
          <div className="flex flex-col gap-6 md:col-span-5">
            <h2 className="s-h2">{t('detail.capabilitiesTitle')}</h2>
            <p className="s-body max-w-[44ch]">{item.body}</p>
          </div>
          <div className="md:col-span-6 md:col-start-7">
            <FeatureList items={item.capabilities.map((title) => ({ title, body: '' }))} />
          </div>
        </div>
      </Section>

      {/* How it connects: related modules. */}
      <Section>
        <div className="flex flex-col gap-12">
          <h2 className="s-h2">{t('detail.relatedTitle')}</h2>
          <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
            {related.map((rel) => (
              <li key={rel.slug}>
                <Link href={localeHref(locale, `/features/${rel.slug}`)} className="s-tone s-lift group flex h-full flex-col gap-6 p-6">
                  <DeviceFrame name={rel.screen} locale={locale} alt="" className="aspect-[16/10] overflow-hidden [&_img]:h-full [&_img]:object-cover [&_img]:object-left-top" />
                  <span className="s-h3">{t(`items.${rel.slug}.title`)}</span>
                  <span className="s-body">{t(`items.${rel.slug}.tagline`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <CtaBand
        title={t('detail.ctaTitle')}
        body={t('detail.ctaBody')}
        primary={{ label: t('detail.ctaPrimary'), href: localeHref(locale, '/signup') }}
        secondary={{ label: t('detail.secondary'), href: localeHref(locale, '/pricing') }}
      />
    </>
  );
}
