'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { inviteDealerUserFormAction } from '../dealer-actions';
import type { FormState } from '@/core/entities/types';
import { Field } from '@/ui/primitives/field';
import { Input } from '@/ui/primitives/input';

const INITIAL: FormState = {};

/** Owner or admin invites a user as a dealer user of one dealer. Shows the invitation link once. */
export function DealerInviteForm({ dealerId }: { dealerId: string }) {
  const t = useTranslations('dealers');
  const [state, formAction, pending] = React.useActionState(inviteDealerUserFormAction, INITIAL);
  const message = state.message ?? '';
  const failed = state.ok === false && message !== '';
  const sent = state.ok === true && message !== '';

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-md border p-4">
      <h2 className="text-base font-semibold">{t('invite.title')}</h2>
      <input type="hidden" name="dealerId" value={dealerId} />
      <Field label={t('invite.email')}>
        <Input type="email" name="email" required maxLength={254} />
      </Field>
      <button type="submit" disabled={pending} className="min-h-11 self-start rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">
        {t('invite.submit')}
      </button>
      {sent ? (
        <p role="status" className="break-all text-sm">
          {t('invite.sent')} <span dir="ltr">{message}</span>
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t.has(message) ? t(message) : message}
        </p>
      ) : null}
    </form>
  );
}
