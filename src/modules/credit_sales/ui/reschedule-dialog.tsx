'use client';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { formatDzd, type Cents } from '@/core/money';
import type { Locale } from '@/core/ctx';
import { previewRescheduleById, rescheduleContractById } from '../actions/contracts';
import { Button } from '@/ui/primitives/button';
import { Input } from '@/ui/primitives/input';
import { Label } from '@/ui/primitives/label';
import { Textarea } from '@/ui/primitives/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/primitives/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';

// Reschedule the unpaid balance. Paid money stays; the preview comes from the server and is what gets posted.
// ⚠ Extra markup needs accountant and legal verification (à vérifier).
interface Line { seq: number; dueDate: string; amountCents: string }
interface Preview {
  balanceCents: string;
  extraMarkupCents: string;
  newBalanceCents: string;
  installments: Line[];
}

export function RescheduleDialog({ contractId, defaultStart }: { contractId: string; defaultStart: string }) {
  const t = useTranslations('credit');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const fmt = (c: string) => formatDzd(BigInt(c) as Cents, locale);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState('6');
  const [frequency, setFrequency] = useState<'monthly' | 'weekly'>('monthly');
  const [startDate, setStartDate] = useState(defaultStart);
  const [rate, setRate] = useState('0');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, startTransition] = useTransition();

  const input = { id: contractId, count: Number(count), frequency, startDate, extraMarkupRate: rate.trim() || '0' };

  function loadPreview() {
    startTransition(async () => {
      const res = await previewRescheduleById(input);
      if (!res.ok) {
        setPreview(null);
        toast.error(res.error.message);
        return;
      }
      setPreview({
        balanceCents: res.value.balanceCents.toString(),
        extraMarkupCents: res.value.extraMarkupCents.toString(),
        newBalanceCents: res.value.newBalanceCents.toString(),
        installments: res.value.installments.map((l) => ({
          seq: l.seq,
          dueDate: l.dueDate,
          amountCents: l.amountCents.toString(),
        })),
      });
    });
  }

  function confirm() {
    startTransition(async () => {
      const res = await rescheduleContractById({ ...input, reason: reason.trim() });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(t('reschedule.done'));
      setOpen(false);
      setPreview(null);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{t('reschedule.action')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('reschedule.title')}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`rs-count-${contractId}`}>{t('reschedule.count')}</Label>
            <Input id={`rs-count-${contractId}`} type="number" min={1} max={120} dir="ltr" value={count} onChange={(e) => setCount(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>{t('reschedule.frequency')}</Label>
            <Select value={frequency} onValueChange={(v) => setFrequency(v as 'monthly' | 'weekly')}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">{t('options.frequency.monthly')}</SelectItem>
                <SelectItem value="weekly">{t('options.frequency.weekly')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`rs-start-${contractId}`}>{t('reschedule.startDate')}</Label>
            <Input id={`rs-start-${contractId}`} type="date" dir="ltr" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`rs-rate-${contractId}`}>{t('reschedule.extraRate')}</Label>
            <Input id={`rs-rate-${contractId}`} inputMode="decimal" dir="ltr" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor={`rs-reason-${contractId}`}>{t('reschedule.reason')}</Label>
            <Textarea id={`rs-reason-${contractId}`} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <Button variant="secondary" onClick={loadPreview} disabled={pending}>{t('reschedule.preview')}</Button>
        {preview ? (
          <div className="flex flex-col gap-2 text-sm">
            <div className="flex justify-between"><span>{t('reschedule.balance')}</span><span className="tabular-nums">{fmt(preview.balanceCents)}</span></div>
            <div className="flex justify-between"><span>{t('reschedule.extra')}</span><span className="tabular-nums">{fmt(preview.extraMarkupCents)}</span></div>
            <div className="flex justify-between font-semibold"><span>{t('reschedule.newBalance')}</span><span className="tabular-nums">{fmt(preview.newBalanceCents)}</span></div>
            <table className="mt-2 w-full text-sm">
              <thead><tr className="text-start"><th className="text-start">{t('contract.form.seq')}</th><th className="text-start">{t('contract.table.due_date')}</th><th className="text-end">{t('contract.table.amount')}</th></tr></thead>
              <tbody>
                {preview.installments.map((l) => (
                  <tr key={l.seq} className="border-t">
                    <td>{l.seq}</td>
                    <td dir="ltr">{l.dueDate}</td>
                    <td className="text-end tabular-nums">{fmt(l.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>{t('contract.form.cancel')}</Button>
          <Button onClick={confirm} disabled={pending || !preview || reason.trim() === ''}>{t('reschedule.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
