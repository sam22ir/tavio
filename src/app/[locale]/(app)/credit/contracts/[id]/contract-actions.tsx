'use client';

import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { formatDzd, type Cents } from '@/core/money';
import type { Locale } from '@/core/ctx';
import { Button } from '@/ui/primitives/button';
import { Input } from '@/ui/primitives/input';
import { Label } from '@/ui/primitives/label';
import { Textarea } from '@/ui/primitives/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/primitives/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { activateContractById, cancelContractById } from '@/modules/credit_sales/actions/contracts';
import { PayoffDialog } from '@/modules/credit_sales/ui/payoff-dialog';
import { RescheduleDialog } from '@/modules/credit_sales/ui/reschedule-dialog';

const CANCELLABLE = ['draft', 'submitted', 'under_review', 'approved', 'reserved', 'active'];
const REFUND_METHODS = ['cash', 'ccp', 'transfer', 'cib', 'edahabia'] as const;
type RefundMethod = (typeof REFUND_METHODS)[number];
type Mode = 'refund' | 'credit';

interface Props {
  contractId: string;
  state: string;
  /** Total received so far (down payment plus instalments), in centimes as text. */
  paidCents: string;
  defaultStart: string;
}

/** Converts a DZD text amount to centimes, or null when it is not a valid amount. */
function parseAmount(text: string): bigint | null {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  return BigInt(m[1] ?? '0') * 100n + BigInt(((m[2] ?? '') + '00').slice(0, 2));
}

export function ContractActions({ contractId, state, paidCents, defaultStart }: Props) {
  const t = useTranslations('credit');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('refund');
  const [refundText, setRefundText] = useState('');
  const [method, setMethod] = useState<RefundMethod>('cash');

  const paid = BigInt(paidCents);
  const fmt = (c: bigint) => formatDzd(c as Cents, locale);
  const refund = mode === 'refund' ? parseAmount(refundText) : 0n;
  const refundValid = refund !== null && refund >= 0n && refund <= paid;
  const credit = refundValid ? paid - (refund ?? 0n) : paid;

  function activate() {
    startTransition(async () => {
      const res = await activateContractById(contractId);
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(t('contract.activated', { number: res.value.number }));
      router.refresh();
    });
  }

  function cancel() {
    startTransition(async () => {
      const settlement = paid > 0n
        ? {
            refund: ((refund ?? 0n) / 100n).toString() + '.' + ((refund ?? 0n) % 100n).toString().padStart(2, '0'),
            method: refund && refund > 0n ? method : undefined,
          }
        : undefined;
      const res = await cancelContractById(contractId, reason.trim(), settlement);
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      setOpen(false);
      toast.success(t('contract.cancelled'));
      router.refresh();
    });
  }

  const canCancel = paid > 0n ? reason.trim() !== '' && refundValid : reason.trim() !== '';

  return (
    <div className="flex flex-wrap gap-2">
      {state === 'draft' || state === 'reserved' ? (
        <Button onClick={activate} disabled={pending}>{t('contract.activate')}</Button>
      ) : null}
      {state === 'active' ? <PayoffDialog contractId={contractId} /> : null}
      {state === 'active' ? <RescheduleDialog contractId={contractId} defaultStart={defaultStart} /> : null}
      {CANCELLABLE.includes(state) ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">{t('contract.cancel')}</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('contract.cancelTitle')}</DialogTitle>
              <DialogDescription>{t('contract.cancelBody')}</DialogDescription>
            </DialogHeader>
            {paid > 0n ? (
              <div className="flex flex-col gap-3 text-sm">
                <p>{t('contract.cancelSettle.received', { amount: fmt(paid) })}</p>
                <div className="flex flex-col gap-2">
                  <Label>{t('contract.cancelSettle.choice')}</Label>
                  <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="refund">{t('contract.cancelSettle.refund')}</SelectItem>
                      <SelectItem value="credit">{t('contract.cancelSettle.credit')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {mode === 'refund' ? (
                  <>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`cancel-refund-${contractId}`}>{t('contract.cancelSettle.amount')}</Label>
                      <Input id={`cancel-refund-${contractId}`} inputMode="decimal" dir="ltr" value={refundText} placeholder="0.00"
                        onChange={(e) => setRefundText(e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label>{t('payment.method')}</Label>
                      <Select value={method} onValueChange={(v) => setMethod(v as RefundMethod)}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {REFUND_METHODS.map((m) => (<SelectItem key={m} value={m}>{t(`methods.${m}`)}</SelectItem>))}
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                ) : null}
                <div className="rounded-md border p-2" aria-live="polite">
                  <p className="font-medium">{t('contract.cancelSettle.posts')}</p>
                  <p>{t('contract.cancelSettle.refundLine', { amount: fmt(refundValid ? (refund ?? 0n) : 0n) })}</p>
                  <p>{t('contract.cancelSettle.creditLine', { amount: fmt(credit) })}</p>
                  {!refundValid && mode === 'refund' ? <p className="text-red-700 dark:text-red-300">{t('contract.cancelSettle.invalid', { max: fmt(paid) })}</p> : null}
                </div>
              </div>
            ) : null}
            <Textarea
              aria-label={t('contract.cancelReason')}
              placeholder={t('contract.cancelReason')}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>{t('contract.form.cancel')}</Button>
              <Button variant="destructive" onClick={cancel} disabled={pending || !canCancel}>
                {t('contract.cancelConfirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
