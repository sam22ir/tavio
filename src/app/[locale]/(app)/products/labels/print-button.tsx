'use client';

import { useTranslations } from 'next-intl';

export function PrintButton() {
  const t = useTranslations('products');
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-11 rounded-md border px-4 text-sm font-medium hover:bg-muted print:hidden"
    >
      {t('labels.print')}
    </button>
  );
}
