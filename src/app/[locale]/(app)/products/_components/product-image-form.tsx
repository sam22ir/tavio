'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { uploadProductImageFormAction } from '@/modules/products/actions';
import type { FormState } from '@/core/entities/types';

export function ProductImageForm({ productId, hasImage }: { productId: string; hasImage: boolean }) {
  const t = useTranslations('products');
  const [state, action, pending] = useActionState<FormState, FormData>(uploadProductImageFormAction, {});
  // Messages are i18n keys in the products namespace (prefixed with "products.") or plain text.
  const key = state.message?.replace(/^products\./, '');
  const message = key ? (t.has(key) ? t(key) : key) : null;

  return (
    <form action={action} className="flex flex-col gap-2 rounded-md border p-4" encType="multipart/form-data">
      <input type="hidden" name="productId" value={productId} />
      <h2 className="text-sm font-semibold">{t(hasImage ? 'images.replace' : 'images.upload')}</h2>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">{t('images.hint')}</span>
        <input
          type="file"
          name="image"
          accept="image/jpeg,image/png,image/webp"
          required
          className="min-h-11 text-sm file:me-3 file:rounded-md file:border file:px-3 file:py-2"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 self-start rounded-md border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
      >
        {t('images.submit')}
      </button>
      {message ? (
        <p role="status" className={state.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
          {message}
        </p>
      ) : null}
    </form>
  );
}
