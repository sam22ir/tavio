'use client';

import { toast } from 'sonner';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/primitives/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/primitives/dialog';
import { Input } from '@/ui/primitives/input';
import { recordMovementAct } from '../actions';
import { posErrorKey } from './error-key';

/** Cash in or cash out during an open session, with a reason. Counts in the expected cash on close. */
export function CashMovementDialog({ sessionId }: { sessionId: string }) {
  const t = useTranslations('pos');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'in' | 'out'>('out');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(): void {
    setError(null);
    startTransition(async () => {
      const r = await recordMovementAct({ sessionId, kind, amount, reason });
      if (!r.ok) {
        const text = t(`errors.${posErrorKey(r.error.message)}`);
        setError(text);
        toast.error(text);
        return;
      }
      toast.success(t('movement.done'));
      setAmount('');
      setReason('');
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11">
          {t('movement.open')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('movement.title')}</DialogTitle>
          <DialogDescription>{t('movement.help')}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2">
          {(['in', 'out'] as const).map((k) => (
            <Button
              key={k}
              type="button"
              variant={kind === k ? 'default' : 'outline'}
              className="min-h-11"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {t(`movement.${k}`)}
            </Button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm">
          {t('movement.amount')}
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="min-h-11" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('movement.reason')}
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className="min-h-11" />
        </label>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>
            {t('session.cancel')}
          </Button>
          <Button type="button" className="min-h-11" disabled={pending || amount === '' || reason.trim() === ''} onClick={submit}>
            {t('movement.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
