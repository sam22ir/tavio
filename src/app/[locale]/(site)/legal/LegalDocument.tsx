import { getTranslations } from 'next-intl/server';
import { PageHero, Section } from '@/site/components';

/**
 * Shared layout for legal texts. The reading column is capped at ~70ch on a white panel.
 * A sticky table of contents sits beside it on desktop; on mobile it sits above the text.
 * Copy lives in site_company.json and is marked for lawyer review.
 */
export async function LegalDocument({ namespace }: { namespace: 'site_company.legal.privacy' | 'site_company.legal.terms' }) {
  const t = await getTranslations(namespace);
  const tCommon = await getTranslations('site_company.legal');
  const sections = t.raw('sections') as { title: string; body: string[] }[];

  return (
    <>
      <PageHero title={t('title')} subtitle={t('updated')} />
      <Section className="pt-12 md:pt-20">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
          <nav aria-label={tCommon('tocTitle')} className="lg:sticky lg:top-24 lg:col-span-3 lg:self-start">
            <p className="mb-4 text-[1.125rem] font-semibold">{tCommon('tocTitle')}</p>
            <ol className="flex flex-col gap-2">
              {sections.map((section, i) => (
                <li key={section.title}>
                  <a href={`#section-${i + 1}`} className="text-[1.125rem] underline-offset-4 hover:text-[color:var(--s-accent)] hover:underline">
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="flex flex-col gap-12 lg:col-span-8 lg:col-start-5">
            <p role="note" className="s-tone p-5 text-[1.125rem]">
              {t('review')}
            </p>
            {sections.map((section, i) => (
              <section key={section.title} id={`section-${i + 1}`} className="s-rise flex max-w-[58ch] scroll-mt-28 flex-col gap-4">
                <h2 className="s-h3">{section.title}</h2>
                {section.body.map((paragraph) => (
                  <p key={paragraph} className="s-body">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </article>
        </div>
      </Section>
    </>
  );
}
