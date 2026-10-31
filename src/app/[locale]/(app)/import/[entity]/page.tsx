import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { routing } from '@/i18n/routing';
import { ImportWizard } from '../_components/import-wizard';
import { importFieldsFor, isImportEntity, IMPORT_TARGETS, type ImportEntityName } from '../_lib/targets';

export default async function ImportPage({
  params,
}: {
  params: Promise<{ locale: string; entity: string }>;
}) {
  const { locale, entity } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  if (!isImportEntity(entity)) notFound();
  setRequestLocale(locale);

  const target = IMPORT_TARGETS[entity];
  const lang = locale as 'fr' | 'ar' | 'en';
  const t = await getTranslations('io.import');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={`/${locale}/${entityListPath(entity)}`}
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
          {t('back')}
        </Link>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="max-w-2xl text-sm text-muted">{t('subtitle')}</p>
        </div>
      </div>
      <ImportWizard
        entityName={entity}
        fields={importFieldsFor(target, lang)}
        duplicateRule={
          target.duplicateKeyLabel === 'io.import.dup_key_lead' || target.duplicateKeyLabel === 'io.import.dup_key_none'
            ? t('no_dup_rule')
            : t('dup_rule', { key: t(target.duplicateKeyLabel.replace('io.import.', '')) })
        }
        backHref={`/${locale}/${entityListPath(entity)}`}
        wholeFile={!!target.wholeFile}
        templateHref={`/${locale}/import/${entity}/template`}
      />
    </div>
  );
}

function entityListPath(entity: ImportEntityName): string {
  switch (entity) {
    case 'contacts.partner': return 'contacts';
    case 'products.product': return 'products';
    case 'crm.lead': return 'crm/list';
    case 'inventory.opening_stock': return 'inventory/adjustments';
    case 'accounting.chart_account': return 'accounting/accounts';
    case 'accounting.opening_balance': return 'accounting/entries';
    case 'sales.quote': return 'sales';
  }
}
