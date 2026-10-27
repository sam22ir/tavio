import type { Metadata } from 'next';
import Link from 'next/link';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { buildMetadata, SOLUTION_SLUGS } from '@/site/seo';
import { localeHref } from '@/site/content/nav';
import {
  isSolutionSlug,
  SOLUTION_SEEDS,
  type SolutionModuleKey,
  type SolutionSlug,
} from '@/site/content/solutions';
import { ContrastFields, PageHero, CtaBand, CtaLink, DeviceFrame, FeatureList, Section } from '@/site/components';

/** Only the listed slugs exist; anything else is a 404 at build time. */
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => SOLUTION_SLUGS.map((slug) => ({ locale, slug })));
}

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale) || !isSolutionSlug(slug)) return {};
  const t = await getTranslations({ locale, namespace: `site_pricing.solutions.items.${slug}` });
  return buildMetadata({
    locale,
    path: `/solutions/${slug}`,
    title: `${t('title')} | Revora`,
    description: t('short'),
  });
}

export default async function SolutionPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale) || !isSolutionSlug(slug)) notFound();
  setRequestLocale(locale);
  const seed = SOLUTION_SEEDS[slug as SolutionSlug];
  const t = await getTranslations('site_pricing.solutions');
  const item = (key: string) => t(`items.${slug}.${key}`);
  const modules = t.raw(`items.${slug}.modules`) as SolutionModuleKey[];
  const features = modules.map((key) => ({ title: t(`modules.${key}`), body: t(`moduleBodies.${key}`) }));
  const before = t.raw(`items.${slug}.before`) as string[];
  const after = t.raw(`items.${slug}.after`) as string[];
  const signupHref = localeHref(locale, '/signup');
  const related = SOLUTION_SLUGS.filter((s) => s !== slug);

  return (
    <>
      <PageHero
        title={item('headline')}
        subtitle={item('short')}
        actions={
          <>
            <CtaLink href={signupHref} label={t('cta')} variant="accent" />
            <CtaLink href={localeHref(locale, '/solutions')} label={t('seeAll')} variant="light" arrow={false} />
          </>
        }
      />

      {/* Before and after: the paper-and-notebook version against the Revora version. */}
      <Section className="mt-12 md:mt-20" tone="muted">
        <div className="flex flex-col gap-14">
          <div className="grid gap-6 md:grid-cols-12 md:gap-10">
            <h2 className="s-h2 md:col-span-7">{t('problemTitle')}</h2>
            <p className="s-body max-w-[46ch] md:col-span-5 md:col-start-8">{item('problem')}</p>
          </div>
          <ContrastFields beforeLabel={t('beforeLabel')} afterLabel={t('afterLabel')} before={before} after={after} />
        </div>
      </Section>

      {/* The screen this business works in, with the modules it uses. */}
      <Section>
        <div className="grid items-start gap-12 md:grid-cols-12 md:gap-10">
          <div className="flex flex-col gap-6 md:col-span-5">
            <h2 className="s-h2">{t('solutionTitle')}</h2>
            <p className="s-body max-w-[44ch]">{item('solution')}</p>
            <FeatureList items={features} />
          </div>
          <div className="min-w-0 md:col-span-6">
            <DeviceFrame name={seed.screen} locale={locale} alt={item('title')} />
          </div>
        </div>
      </Section>

      {/* Revora platform and services: the method behind the software. */}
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

      <Section>
        <div className="flex flex-col gap-12">
          <h2 className="s-h2">{t('related')}</h2>
          <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-2 lg:grid-cols-4">
            {related.map((s) => (
              <li key={s}>
                <Link href={localeHref(locale, `/solutions/${s}`)} className="s-tone s-lift flex h-full flex-col gap-6 p-6">
                  <DeviceFrame name={SOLUTION_SEEDS[s].screen} locale={locale} alt="" className="aspect-[16/10] overflow-hidden [&_img]:h-full [&_img]:object-cover [&_img]:object-left-top" />
                  <span className="s-h3">{t(`items.${s}.title`)}</span>
                  <span className="s-body">{t(`items.${s}.problemLine`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <CtaBand
        title={t('ctaTitle')}
        body={t('ctaBody')}
        primary={{ label: t('cta'), href: signupHref }}
      />
    </>
  );
}
