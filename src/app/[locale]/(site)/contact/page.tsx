import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { buildMetadata } from '@/site/seo';
import { PageHero, ScreenStrip, Section } from '@/site/components';
import { ContactForm } from '@/site/contact/ContactForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'site_company.contact.meta' });
  return buildMetadata({ locale: locale as Locale, path: '/contact', title: t('title'), description: t('description') });
}

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('site_company.contact');

  // Public number for the WhatsApp button. Digits only, e.g. 213550123456. Hidden when unset.
  const whatsapp = (process.env.NEXT_PUBLIC_CONTACT_WHATSAPP ?? '').replace(/\D/g, '');
  const contactEmail = process.env.CONTACT_EMAIL || process.env.EMAIL_FROM || '';

  return (
    <>
      <PageHero title={t('title')} subtitle={t('body')} />

      <Section className="pt-12 md:pt-20">
        <div className="grid min-w-0 items-start gap-14 md:grid-cols-12 md:gap-10">
          <div className="flex min-w-0 flex-col gap-10 md:col-span-5">
            {whatsapp ? (
              <div className="flex flex-col gap-3">
                <h2 className="s-h3">{t('whatsapp.title')}</h2>
                <p className="s-body">{t('whatsapp.body')}</p>
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="s-link w-fit">
                  {t('whatsapp.cta')}
                </a>
              </div>
            ) : null}
            {contactEmail ? (
              <div className="flex flex-col gap-3">
                <h2 className="s-h3">{t('email')}</h2>
                <p className="s-body">{t('emailBody')}</p>
                <a href={`mailto:${contactEmail}`} className="s-link w-fit break-all" dir="ltr">
                  {contactEmail}
                </a>
              </div>
            ) : null}
            <div className="flex flex-col gap-3">
              <h2 className="s-h3">{t('pilot.title')}</h2>
              <p className="s-body">{t('pilot.body')}</p>
            </div>
            <div className="flex flex-col gap-3">
              <h2 className="s-h3">{t('response.title')}</h2>
              <p className="s-body">{t('response.body')}</p>
            </div>
          </div>

          <div className="min-w-0 md:col-span-6">
            <ContactForm />
          </div>
        </div>
      </Section>

      <section className="s-wrap pb-20 md:pb-36">
        <ScreenStrip locale={locale} />
      </section>
    </>
  );
}
