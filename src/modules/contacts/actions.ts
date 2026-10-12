'use server';

import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import { defineAction, toFormAction } from '@/core/actions/define-action';
import type { FormState } from '@/core/entities/types';
import { mergePartners } from './service/merge';
import {
  archivePartner,
  createPartner,
  partnerInput,
  partnerOptions,
  updatePartner,
} from './service/partners';

const MODULE = 'contacts';
const WRITE = 'contacts.partner.write';
const READ = 'contacts.partner.read';

const updatePartnerInput = partnerInput.extend({ id: z.uuid() });
const archiveInput = z.object({ id: z.uuid() });
const optionsInput = z.object({ search: z.string().max(100).optional() });

const createPartnerAction = defineAction(
  { perm: WRITE, schema: partnerInput, module: MODULE },
  createPartner,
);

const updatePartnerAction = defineAction(
  { perm: WRITE, schema: updatePartnerInput, module: MODULE },
  (ctx, { id, ...input }) => updatePartner(ctx, id, input),
);

const archivePartnerAction = defineAction(
  { perm: WRITE, schema: archiveInput, module: MODULE },
  (ctx, { id }) => archivePartner(ctx, id),
);

const partnerOptionsAction = defineAction(
  { perm: READ, schema: optionsInput, module: MODULE },
  (ctx, { search }) => partnerOptions(ctx, search),
);

/** Maps a CONFLICT with a messageKey (duplicate warning, NIF/RC clash) to a translatable FormState message. */
function conflictState(result: { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }): FormState {
  const key = result.error.details?.messageKey;
  if (typeof key === 'string') return { ok: false, message: key };
  if (result.error.code === 'CONFLICT') return { ok: false, message: 'contacts.duplicates.identifier_clash' };
  return { ok: false, message: result.error.code };
}

async function submitPartner(
  prev: FormState,
  formData: FormData,
  redirectBase: string,
  action: typeof createPartnerAction,
): Promise<FormState> {
  const raw = Object.fromEntries(formData);
  const result = await action(raw as never);
  if (result.ok) return { ok: true, redirectTo: `${redirectBase}/${result.value.id}` };
  if (result.error.code === 'CONFLICT') return conflictState(result);
  return toFormAction(async () => result, { schema: partnerInput })(prev, formData);
}

/** Form action for /contacts/new. A duplicate warning is returned as a message; re-submit with overrideDuplicates to create anyway. */
export async function createPartnerForm(prev: FormState, formData: FormData): Promise<FormState> {
  const locale = await getLocale();
  return submitPartner(prev, formData, `/${locale}/contacts`, createPartnerAction);
}

/** Merges the contact in `mergedId` into `keptId`. Owner and admin only. */
export async function mergePartnersForm(formData: FormData): Promise<void> {
  const locale = await getLocale();
  const keptId = String(formData.get('keptId') ?? '');
  const mergedId = String(formData.get('mergedId') ?? '');
  const confirmed = formData.get('confirm') === 'on';
  if (!confirmed) redirect(`/${locale}/contacts/${encodeURIComponent(mergedId)}?merge=confirm`);
  const result = await mergePartnersAction({ keptId, mergedId });
  redirect(
    result.ok
      ? `/${locale}/contacts/${encodeURIComponent(keptId)}?merged=1`
      : `/${locale}/contacts/${encodeURIComponent(mergedId)}?merge=failed`,
  );
}

const mergePartnersAction = defineAction(
  { perm: 'contacts.partner.delete', schema: z.object({ keptId: z.uuid(), mergedId: z.uuid() }), module: MODULE },
  (ctx, input) => mergePartners(ctx, input),
);

/** Form action for the edit tab on /contacts/[id]. The form carries a hidden `id`. */
export async function updatePartnerForm(prev: FormState, formData: FormData): Promise<FormState> {
  const locale = await getLocale();
  const id = String(formData.get('id') ?? '');
  const result = await updatePartnerAction(Object.fromEntries(formData) as never);
  if (result.ok) return { ok: true, redirectTo: `/${locale}/contacts/${id}` };
  if (result.error.code === 'CONFLICT') return conflictState(result);
  return toFormAction(async () => result, { schema: updatePartnerInput })(prev, formData);
}

/** Form action for the archive button. */
export async function archivePartnerForm(formData: FormData): Promise<void> {
  const locale = await getLocale();
  const id = String(formData.get('id') ?? '');
  const result = await archivePartnerAction({ id });
  redirect(result.ok ? `/${locale}/contacts` : `/${locale}/contacts/${encodeURIComponent(id)}`);
}

/** Active partners for selects in other modules. */
export async function searchPartnerOptions(
  search?: string,
): Promise<{ value: string; label: string }[]> {
  const result = await partnerOptionsAction({ search });
  return result.ok ? result.value : [];
}
