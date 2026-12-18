import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import {
  VercelHero,
  MetricsStrip,
  VercelPillarsTabs,
  VercelBentoGrid,
  VercelContrast,
  VercelDiagnostic,
  VercelPricing,
  VercelFaq,
  VercelCta,
  MotionObserver,
} from '@/site/components/vercel';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site.home.meta' });
  return { title: t('title'), description: t('description') };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site.home');

  const faq = t.raw('faq.items') as { question: string; answer: string }[];

  const heroStrings = {
    heroTitle: t('hero.title'),
    heroSubtitle: t('hero.subtitle'),
    requestAudit: t('hero.primary'),
    explorePlatform: t('hero.secondary'),
  };

  return (
    <div className="bg-white text-slate-900">
      <MotionObserver />
      {/* 1. Hero: Vercel-style clean hero with floating browser frame & glass badges */}
      <VercelHero locale={locale} t={heroStrings} />

      {/* 2. Metrics Bar: Quiet hairline social proof bar */}
      <MetricsStrip locale={locale} />

      {/* 3. 5 Pillars: Interactive Vercel tabbed switcher */}
      <VercelPillarsTabs locale={locale} />

      {/* 4. Bento Grid: Bâti pour l'Algérie (SCF, Timbre Fiscal, 58 Wilayas, Loi 18-07) */}
      <VercelBentoGrid locale={locale} />

      {/* 5. Contrast: Sans Revora vs Avec Revora */}
      <VercelContrast locale={locale} />

      {/* 6. Diagnostic: Sleek Interactive Growth Leakage Calculator */}
      <VercelDiagnostic locale={locale} />

      {/* 7. Pricing: Clean Vercel tier cards in DZD */}
      <VercelPricing locale={locale} />

      {/* 8. FAQ: Clean minimal accordion */}
      <VercelFaq locale={locale} items={faq} />

      {/* 9. Final CTA: Deep glow banner */}
      <VercelCta locale={locale} />
    </div>
  );
}
