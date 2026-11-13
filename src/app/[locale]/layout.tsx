import type { Metadata } from 'next';
import { Inter, Noto_Sans_Arabic } from 'next/font/google';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { dirFor } from '@/core/i18n/dir';
import { HeroProviders } from '@/ui/providers';
import { routing, type Locale } from '@/i18n/routing';
import '../globals.css';

// Variable fonts: one file per subset covers every weight. Only the subset each locale needs is loaded.
const inter = Inter({ variable: '--font-inter', subsets: ['latin'], display: 'swap' });
const notoArabic = Noto_Sans_Arabic({ variable: '--font-noto-arabic', subsets: ['arabic'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Revora',
};

export function generateStaticParams(): { locale: Locale }[] {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const fontClass = locale === 'ar' ? notoArabic.variable : inter.variable;

  return (
    <html lang={locale} dir={dirFor(locale)} className={`${fontClass} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {/* No messages here: each route group below sends only the namespaces its client components use (see IntlScope). */}
        <NextIntlClientProvider messages={{}}>
          <HeroProviders locale={locale}>{children}</HeroProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
