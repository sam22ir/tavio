'use server';

import { getLocale } from 'next-intl/server';
import { defineAction, toFormAction } from '@/core/actions/define-action';
import { requireUser } from '@/core/auth/session';
import type { Locale } from '@/core/ctx';
import type { FormState } from '@/core/entities/types';
import { createInvitation } from '@/core/tenancy/invitations';
import { tenantForUser } from '@/core/tenancy/tenant-access';
import { createDealer, dealerInput, dealerUpdateInput, updateDealer } from './service/dealers';

const MODULE = 'platform';
const WRITE = 'platform.dealer.write';

export const createDealerAction = defineAction(
  { perm: WRITE, schema: dealerInput, module: MODULE },
  (ctx, input) => createDealer(ctx, input),
);

export const updateDealerAction = defineAction(
  { perm: WRITE, schema: dealerUpdateInput, module: MODULE },
  (ctx, input) => updateDealer(ctx, input),
);

const createDealerForm = toFormAction(createDealerAction, {
  schema: dealerInput,
  redirectTo: (v) => `/settings/dealers/${v.id}`,
});
const updateDealerForm = toFormAction(updateDealerAction, {
  schema: dealerUpdateInput,
  redirectTo: () => '/settings/dealers',
});

async function withLocale(state: FormState): Promise<FormState> {
  if (!state.redirectTo) return state;
  return { ...state, redirectTo: `/${await getLocale()}${state.redirectTo}` };
}

export async function createDealerFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  return withLocale(await createDealerForm(prev, fd));
}

export async function updateDealerFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  return withLocale(await updateDealerForm(prev, fd));
}

/**
 * Invites a dealer user for one dealer. The owner or admin check is in createInvitation. The result message is the
 * invitation link on success (shown once, like the team invitations) or an i18n key on failure.
 */
export async function inviteDealerUserFormAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!user.ok) return { ok: false, message: 'errors.unauthenticated' };
  const locale = (await getLocale()) as Locale;
  const tenant = await tenantForUser({ locale, needManage: true });
  if (!tenant.ok) return { ok: false, message: 'errors.forbidden' };
  const email = String(fd.get('email') ?? '').trim();
  const dealerId = String(fd.get('dealerId') ?? '');
  const result = await createInvitation(user.value.userId, tenant.value.companyId, { email, roleKey: 'dealer', dealerId, locale });
  if (!result.ok) return { ok: false, message: `errors.${result.error.code.toLowerCase()}` };
  return { ok: true, message: result.value.url };
}
