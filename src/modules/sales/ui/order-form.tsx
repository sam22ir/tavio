'use client';

import { toast } from '@/ui/primitives/toast';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { createSaleOrderAction, updateSaleOrderAction } from '../actions';
import type { SaleLookups } from '../service/orders';

export type { OrderLineDraft, OrderFormInitial } from './order-form-defaults';
import { newLine, type OrderFormInitial, type OrderLineDraft } from './order-form-defaults';
import { Field } from '@/ui/primitives/field';
import { Input } from '@/ui/primitives/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { Textarea } from '@/ui/primitives/textarea';

export function OrderForm({
  lookups,
  initial,
  today,
  locale,
}: {
  lookups: SaleLookups;
  initial: OrderFormInitial;
  today: string;
  locale: string;
}) {
  const t = useTranslations('sales');
  const router = useRouter();
  const [form, setForm] = useState<OrderFormInitial>({ ...initial, orderDate: initial.orderDate || today });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const setLine = (key: string, patch: Partial<OrderLineDraft>) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));

  const pickProduct = (key: string, productId: string) => {
    const product = lookups.products.find((p) => p.value === productId);
    setLine(key, {
      productId,
      description: product ? product.label : '',
      unitPrice: product ? product.unitPrice : '',
      taxId: product?.defaultTaxId ?? '',
    });
  };

  const submit = () => {
    setError(null);
    const payload = {
      partnerId: form.partnerId,
      orderDate: form.orderDate,
      validityDate: form.validityDate || null,
      note: form.note || null,
      lines: form.lines.map((l) => ({
        productId: l.productId || null,
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discount: l.discount || '0',
        taxId: l.taxId || null,
      })),
    };
    startTransition(async () => {
      const result = form.id
        ? await updateSaleOrderAction({ ...payload, id: form.id })
        : await createSaleOrderAction(payload);
      if (!result.ok) {
        setError(errorText(result.error.code));
        toast.error(errorText(result.error.code));
        return;
      }
      router.push(`/${locale}/sales/${result.value.id}`);
    });
  };

  const errorText = (code: string): string => {
    if (code === 'VALIDATION') return t('errors.invalidAmount');
    if (code === 'POSTED_IMMUTABLE') return t('errors.notEditable');
    return t('errors.failed');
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
        <Select label={t('fields.partnerId')} required placeholder="—" value={form.partnerId} onValueChange={(v) => setForm((f) => ({ ...f, partnerId: v }))}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {lookups.partners.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Field label={t('fields.orderDate')}>
          <Input type="date" required value={form.orderDate} onChange={(e) => setForm((f) => ({ ...f, orderDate: e.target.value }))} />
        </Field>
        <Field label={t('fields.validityDate')}>
          <Input type="date" value={form.validityDate} onChange={(e) => setForm((f) => ({ ...f, validityDate: e.target.value }))} />
        </Field>
        <Field label={t('fields.note')} className="sm:col-span-2">
          <Textarea rows={2} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        {form.lines.map((line, index) => (
          <fieldset key={line.key} className="grid gap-2 rounded-2xl bg-surface-secondary p-3 sm:grid-cols-12">
            <legend className="px-1 text-xs text-muted">#{index + 1}</legend>
            <Select
              label={t('fields.product')}
              className="sm:col-span-4"
              placeholder={t('hint.noProduct')}
              value={line.productId}
              onValueChange={(v) => pickProduct(line.key, v)}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">{t('hint.noProduct')}</SelectItem>
                {lookups.products.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Field label={t('fields.description')} className="sm:col-span-4">
              <Input required value={line.description} onChange={(e) => setLine(line.key, { description: e.target.value })} />
            </Field>
            <Field label={t('fields.quantity')} className="sm:col-span-2">
              <Input required inputMode="decimal" value={line.quantity} onChange={(e) => setLine(line.key, { quantity: e.target.value })} />
            </Field>
            <Field label={t('fields.unitPrice')} className="sm:col-span-3">
              <Input required inputMode="decimal" value={line.unitPrice} onChange={(e) => setLine(line.key, { unitPrice: e.target.value })} />
            </Field>
            <Field label={t('fields.discount')} className="sm:col-span-2">
              <Input inputMode="decimal" value={line.discount} onChange={(e) => setLine(line.key, { discount: e.target.value })} />
            </Field>
            <Select
              label={t('fields.tax')}
              className="sm:col-span-3"
              placeholder="—"
              value={line.taxId}
              onValueChange={(v) => setLine(line.key, { taxId: v })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">—</SelectItem>
                {lookups.taxes.map((tx) => (
                  <SelectItem key={tx.value} value={tx.value}>
                    {tx.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-end sm:col-span-12">
              <button
                type="button"
                className="min-h-11 min-w-11 rounded-md px-3 text-sm text-danger underline"
                onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((l) => l.key !== line.key) }))}
                disabled={form.lines.length === 1}
              >
                {t('actions.removeLine')}
              </button>
            </div>
          </fieldset>
        ))}
        <button
          type="button"
          className="min-h-11 w-full rounded-2xl border border-separator border-dashed text-sm sm:w-auto sm:px-4"
          onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, newLine()] }))}
        >
          {t('actions.addLine')}
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50 sm:w-auto"
        >
          {t('actions.save')}
        </button>
      </div>
    </form>
  );
}

