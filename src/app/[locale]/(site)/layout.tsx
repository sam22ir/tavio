import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { Bricolage_Grotesque, IBM_Plex_Sans_Arabic } from 'next/font/google';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { IntlScope } from '@/i18n/intl-scope';
import { SiteFooter, SiteHeader } from '@/site/components';
import '@/site/site.css';

// Site-only fonts: one family per locale, exposed as a CSS variable.
const bricolage = Bricolage_Grotesque({ subsets: ['latin', 'latin-ext'], variable: '--f-bricolage' });
const plexArabic = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600', '700'], variable: '--f-plex-ar' });

/** Prerender the marketing site for every locale. No request-time data is read here. */
export function generateStaticParams(): { locale: Locale }[] {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const fontVars =
    locale === 'ar' ? [plexArabic.variable] : [bricolage.variable];

  return (
    <IntlScope namespaces={['site.nav', 'site_company.contact']}>
    <div data-locale={locale} className={`site flex min-h-[100dvh] flex-col ${fontVars.join(' ')}`}>
      <SiteHeader locale={locale} />
      <main className="flex-1">{children}</main>
      <SiteFooter locale={locale} />
    </div>
    </IntlScope>
  );
}
