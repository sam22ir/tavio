'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { formatDzd } from '@/core/money';
import type { Result } from '@/core/result';
import { Button } from '@/ui/primitives/button';
import { Input } from '@/ui/primitives/input';

export interface LeadItemView {
  id: string;
  name: string;
  quantity: number;
  /** Unit price in centimes, as a decimal string. */
  unitPriceCents: string;
  /** Unit price as typed in DZD ("1500.50"). */
  priceInput: string;
}

type Draft = { name: string; quantity: string; price: string };
const EMPTY: Draft = { name: '', quantity: '1', price: '' };

interface LeadItemsProps {
  leadId: string;
  items: LeadItemView[];
  canEdit: boolean;
  add: (input: { leadId: string; name: string; quantity: number; price: string }) => Promise<Result<unknown>>;
  update: (input: { leadId: string; itemId: string; name: string; quantity: number; price: string }) => Promise<Result<unknown>>;
  remove: (input: { leadId: string; itemId: string }) => Promise<Result<unknown>>;
}

export function LeadItems({ leadId, items, canEdit, add, update, remove }: LeadItemsProps) {
  const t = useTranslations('crm.ui');
  const ti = useTranslations('crm.ui.items');
  const locale = useLocale() as 'fr' | 'ar' | 'en';
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // 'new' for the add row, an item id while editing that row.
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);

  const money = (cents: bigint) => formatDzd(cents, locale);
  const total = items.reduce((sum, i) => sum + BigInt(i.quantity) * BigInt(i.unitPriceCents), 0n);

  const run = (fn: () => Promise<Result<unknown>>, onOk?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        toast.error(result.error.message || t('error'));
        return;
      }
      onOk?.();
      toast.success(t('updated'));
      router.refresh();
    });

  const startEdit = (item: LeadItemView) => {
    setEditing(item.id);
    setDraft({ name: item.name, quantity: String(item.quantity), price: item.priceInput });
  };
  const cancel = () => {
    setEditing(null);
    setDraft(EMPTY);
  };
  const save = () => {
    const payload = { name: draft.name.trim(), quantity: Number(draft.quantity), price: draft.price.trim() };
    if (!payload.name || !Number.isInteger(payload.quantity) || payload.quantity < 1 || payload.price === '') {
      toast.error(t('error'));
      return;
    }
    run(
      () => (editing === 'new' ? add({ leadId, ...payload }) : update({ leadId, itemId: editing as string, ...payload })),
      cancel,
    );
  };

  const form = (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_5rem_9rem] sm:items-end">
      <Input aria-label={ti('name')} placeholder={ti('name')} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="col-span-2 sm:col-span-1" />
      <Input aria-label={ti('qty')} placeholder={ti('qty')} type="number" min={1} inputMode="numeric" value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} />
      <Input aria-label={ti('price')} placeholder={ti('price')} inputMode="decimal" dir="ltr" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
      <div className="col-span-2 flex gap-2 sm:col-span-3">
        <Button size="sm" className="min-h-11" disabled={pending} onClick={save}>
          {ti('save')}
        </Button>
        <Button size="sm" variant="outline" className="min-h-11" disabled={pending} onClick={cancel}>
          {ti('cancel')}
        </Button>
      </div>
    </div>
  );

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-separator bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{ti('title')}</h2>
        {canEdit && editing === null ? (
          <Button size="sm" variant="outline" className="min-h-11" onClick={() => { setDraft(EMPTY); setEditing('new'); }}>
            + {ti('add')}
          </Button>
        ) : null}
      </div>

      {items.length === 0 && editing !== 'new' ? <p className="text-sm text-muted">{ti('empty')}</p> : null}

      <ul className="flex flex-col divide-y divide-separator">
        {items.map((item) =>
          editing === item.id ? (
            <li key={item.id} className="py-3">
              {form}
            </li>
          ) : (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-medium break-words">{item.name}</p>
                <p className="text-muted tabular-nums">
                  {item.quantity} × {money(BigInt(item.unitPriceCents))}
                </p>
              </div>
              <p className="font-medium tabular-nums">{money(BigInt(item.quantity) * BigInt(item.unitPriceCents))}</p>
              {canEdit ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="min-h-11" disabled={pending || editing !== null} onClick={() => startEdit(item)}>
                    {ti('edit')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    disabled={pending || editing !== null}
                    onClick={() => {
                      if (window.confirm(ti('confirm'))) run(() => remove({ leadId, itemId: item.id }));
                    }}
                  >
                    {ti('remove')}
                  </Button>
                </div>
              ) : null}
            </li>
          ),
        )}
        {editing === 'new' ? <li className="py-3">{form}</li> : null}
      </ul>

      {items.length > 0 ? (
        <div className="flex items-center justify-between border-t border-separator pt-3 text-sm">
          <span className="text-muted">{ti('hint')}</span>
          <span className="font-semibold tabular-nums">
            {ti('total')}: {money(total)}
          </span>
        </div>
      ) : null}
    </section>
  );
}
