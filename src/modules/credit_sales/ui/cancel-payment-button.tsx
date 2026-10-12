'use client';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { formatDzd, type Cents } from '@/core/money';
import type { Locale } from '@/core/ctx';
import { reversePaymentById } from '../actions/contracts';
import { Button } from '@/ui/primitives/button';
import { Textarea } from '@/ui/primitives/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/primitives/dialog';

// Cancels a posted payment. The allocation is reversed, the receipt is kept and marked voided, and the entry is reversed.
export function CancelPaymentButton({ paymentId, reference, amountCents }: { paymentId: string; reference: string; amountCents: string }) {
  const t = useTranslations('credit');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const res = await reversePaymentById(paymentId, reason.trim());
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(t('payment.cancel.done', { reference }));
      setOpen(false);
      setReason('');
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="min-h-11">{t('payment.cancel.action')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('payment.cancel.title', { reference })}</DialogTitle>
          <DialogDescription>
            {t('payment.cancel.body', { amount: formatDzd(BigInt(amountCents) as Cents, locale) })}
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label={t('payment.cancel.reason')}
          placeholder={t('payment.cancel.reason')}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>{t('contract.form.cancel')}</Button>
          <Button variant="destructive" onClick={confirm} disabled={pending || !reason.trim()}>{t('payment.cancel.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
