'use client';

import { toast } from '@/ui/primitives/toast';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Field } from '@/ui/primitives/field';
import { Input } from '@/ui/primitives/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { createDraftAction, updateDraftAction } from '../actions';
import { centsToDzdText, formatPreview, newDraftLine, previewDraftTotals, type DraftFormInitial, type DraftLineDraft, type DraftLookups } from './draft-form-defaults';

const KNOWN_ERRORS = ['VALIDATION', 'NOT_FOUND', 'FORBIDDEN', 'STATE', 'POSTED_IMMUTABLE'] as const;

export function DraftForm({
  kind,
  locale,
  lookups,
  initial,
}: {
  kind: 'customers' | 'vendors';
  locale: string;
  lookups: DraftLookups;
  initial: DraftFormInitial;
}) {
  const t = useTranslations('invoicing');
  const router = useRouter();
  const [form, setForm] = useState<DraftFormInitial>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const taxRateById = useMemo(() => new Map(lookups.taxes.map((x) => [x.value, x.rate])), [lookups.taxes]);
  // Retenue à la source applies to vendor bills only. ⚠ needs accountant verification
  const withholdingRate = lookups.withholdingTaxes.find((x) => x.value === form.withholdingTaxId)?.rate ?? '0';
  const totals = useMemo(
    () => previewDraftTotals(form.lines, taxRateById, kind === 'vendors' ? withholdingRate : '0'),
    [form.lines, taxRateById, kind, withholdingRate],
  );

  const setLine = (key: string, patch: Partial<DraftLineDraft>) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));

  const pickProduct = (key: string, productId: string) => {
    const product = lookups.products.find((p) => p.value === productId);
    setLine(key, {
      productId,
      description: product ? product.label : '',
      unitPrice: product ? centsToDzdText(BigInt(product.unitPrice)) : '',
      taxId: product?.defaultTaxId ?? '',
    });
  };

  const submit = () => {
    setError(null);
    const payload = {
      type: kind === 'customers' ? ('out_invoice' as const) : ('in_invoice' as const),
      partnerId: form.partnerId,
      date: form.date,
      dueDate: form.dueDate || undefined,
      withholdingTaxId: kind === 'vendors' ? form.withholdingTaxId || null : null,
      lines: form.lines.map((l) => ({
        productId: l.productId || null,
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discount: l.discount,
        taxId: l.taxId || null,
      })),
    };
    startTransition(async () => {
      const result = form.id
        ? await updateDraftAction({ ...payload, id: form.id })
        : await createDraftAction(payload);
      if (!result.ok) {
        const code = (KNOWN_ERRORS as readonly string[]).includes(result.error.code) ? result.error.code : 'INTERNAL';
        setError(t(`error.${code}` as never));
        toast.error(t(`error.${code}` as never));
        return;
      }
      router.push(`/${locale}/invoicing/${kind}/${result.value.id}`);
    });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={t('form.partner')} required placeholder="—" value={form.partnerId} onValueChange={(v) => setForm((f) => ({ ...f, partnerId: v }))}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {lookups.partners.map((p) => (
              <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Field label={t('form.date')}>
          <Input type="date" required value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
        </Field>
        <Field label={t('form.dueDate')}>
          <Input type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        {form.lines.map((line, index) => (
          <fieldset key={line.key} className="grid gap-2 rounded-2xl bg-surface-secondary p-3 sm:grid-cols-12">
            <legend className="px-1 text-xs text-muted">{t('editor.line', { n: index + 1 })}</legend>
            <Select
              label={t('editor.product')}
              className="sm:col-span-4"
              placeholder={t('editor.noProduct')}
              value={line.productId}
              onValueChange={(v) => pickProduct(line.key, v)}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">{t('editor.noProduct')}</SelectItem>
                {lookups.products.map((p) => (
                  <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Field label={t('form.description')} className="sm:col-span-4">
              <Input required maxLength={300} value={line.description} onChange={(e) => setLine(line.key, { description: e.target.value })} />
            </Field>
            <Field label={t('form.quantity')} className="sm:col-span-2">
              <Input required inputMode="decimal" value={line.quantity} onChange={(e) => setLine(line.key, { quantity: e.target.value })} />
            </Field>
            <Field label={t('form.discount')} className="sm:col-span-2">
              <Input inputMode="decimal" value={line.discount} onChange={(e) => setLine(line.key, { discount: e.target.value })} />
            </Field>
            <Field label={t('form.unitPrice')} className="sm:col-span-4">
              <Input required inputMode="decimal" value={line.unitPrice} onChange={(e) => setLine(line.key, { unitPrice: e.target.value })} />
            </Field>
            <Select
              label={t('form.tax')}
              className="sm:col-span-2"
              placeholder={t('form.noTax')}
              value={line.taxId}
              onValueChange={(v) => setLine(line.key, { taxId: v })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">{t('form.noTax')}</SelectItem>
                {lookups.taxes.map((tx) => (
                  <SelectItem key={tx.value} value={tx.value}>{tx.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-end sm:col-span-12">
              <button
                type="button"
                className="min-h-11 min-w-11 rounded-md px-3 text-sm text-danger underline"
                disabled={form.lines.length === 1}
                onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((l) => l.key !== line.key) }))}
              >
                {t('editor.removeLine')}
              </button>
            </div>
          </fieldset>
        ))}
        <button
          type="button"
          className="min-h-11 w-full rounded-2xl border border-separator border-dashed text-sm sm:w-auto sm:px-4"
          onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, newDraftLine()] }))}
        >
          {t('editor.addLine')}
        </button>
      </div>

      {kind === 'vendors' && lookups.withholdingTaxes.length > 0 ? (
        <Select
          label={t('form.withholding')}
          className="max-w-sm"
          placeholder={t('form.noWithholding')}
          value={form.withholdingTaxId ?? ''}
          onValueChange={(v) => setForm((f) => ({ ...f, withholdingTaxId: v }))}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">{t('form.noWithholding')}</SelectItem>
            {lookups.withholdingTaxes.map((tx) => (
              <SelectItem key={tx.value} value={tx.value}>{tx.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}

      <dl className="grid max-w-sm grid-cols-2 gap-1 text-sm">
        <dt>{t('editor.untaxed')}</dt><dd className="text-end">{formatPreview(totals.untaxedCents, locale)}</dd>
        <dt>{t('editor.tax')}</dt><dd className="text-end">{formatPreview(totals.taxCents, locale)}</dd>
        <dt className="font-semibold">{t('editor.total')}</dt><dd className="text-end font-semibold">{formatPreview(totals.totalCents, locale)}</dd>
        {totals.withholdingCents > BigInt(0) ? (
          <>
            <dt>{t('editor.withholding')}</dt><dd className="text-end">{formatPreview(totals.withholdingCents, locale)}</dd>
            <dt className="font-semibold">{t('editor.netPayable')}</dt><dd className="text-end font-semibold">{formatPreview(totals.netPayableCents, locale)}</dd>
          </>
        ) : null}
      </dl>

      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50 sm:w-auto"
        >
          {form.id ? t('editor.save') : t('form.submit')}
        </button>
      </div>
    </form>
  );
}
