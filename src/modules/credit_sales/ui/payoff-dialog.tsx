'use client';
import { useEffect, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { formatDzd, type Cents } from '@/core/money';
import type { Locale } from '@/core/ctx';
import { previewPayoffById, settleEarlyById } from '../actions/contracts';
import { Button } from '@/ui/primitives/button';
import { Input } from '@/ui/primitives/input';
import { Label } from '@/ui/primitives/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/primitives/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';

// Early payoff. Amounts come from the server preview; nothing is computed here.
// ⚠ Rebate rule needs accountant and legal verification (à vérifier).
const METHODS = ['cash', 'ccp', 'transfer', 'cib', 'edahabia'] as const;
type Method = (typeof METHODS)[number];

interface Preview {
  openCents: string;
  rebateCents: string;
  downPaymentOutstandingCents: string;
  amountDueCents: string;
  rebateRule: string;
}

export function PayoffDialog({ contractId }: { contractId: string }) {
  const t = useTranslations('credit');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const fmt = (c: string) => formatDzd(BigInt(c) as Cents, locale);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [method, setMethod] = useState<Method>('cash');
  const [reference, setReference] = useState('');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    previewPayoffById(contractId).then((res) => {
      if (!res.ok) {
        toast.error(res.error.message);
        setOpen(false);
        return;
      }
      setPreview({
        openCents: res.value.openCents.toString(),
        rebateCents: res.value.rebateCents.toString(),
        downPaymentOutstandingCents: res.value.downPaymentOutstandingCents.toString(),
        amountDueCents: res.value.amountDueCents.toString(),
        rebateRule: res.value.rebateRule,
      });
    });
  }, [open, contractId]);

  function confirm() {
    startTransition(async () => {
      const res = await settleEarlyById(contractId, method, reference.trim() || undefined);
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(t('payoff.done', { number: res.value.receiptNumber }));
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) setPreview(null); }}>
      <DialogTrigger asChild>
        <Button variant="outline">{t('payoff.action')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('payoff.title')}</DialogTitle>
        </DialogHeader>
        {!preview ? (
          <p className="text-sm text-muted-foreground">{t('payoff.loading')}</p>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex justify-between"><span>{t('payoff.open')}</span><span className="tabular-nums">{fmt(preview.openCents)}</span></div>
            <div className="flex justify-between"><span>{t('payoff.rebate')}</span><span className="tabular-nums">- {fmt(preview.rebateCents)}</span></div>
            <div className="flex justify-between"><span>{t('payoff.downPayment')}</span><span className="tabular-nums">{fmt(preview.downPaymentOutstandingCents)}</span></div>
            <div className="flex justify-between border-t pt-2 font-semibold"><span>{t('payoff.amountDue')}</span><span className="tabular-nums">{fmt(preview.amountDueCents)}</span></div>
            <p className="text-xs text-muted-foreground">{t('payoff.ruleNote', { rule: t(`payoff.rules.${preview.rebateRule}`) })}</p>
            <div className="flex flex-col gap-2">
              <Label>{t('payment.method')}</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as Method)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (<SelectItem key={m} value={m}>{t(`methods.${m}`)}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`payoff-ref-${contractId}`}>{t('payment.reference')}</Label>
              <Input id={`payoff-ref-${contractId}`} dir="ltr" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>{t('contract.form.cancel')}</Button>
          <Button onClick={confirm} disabled={pending || !preview || BigInt(preview?.amountDueCents ?? '0') <= 0n}>
            {t('payoff.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
