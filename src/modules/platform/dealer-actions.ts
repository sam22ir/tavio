'use server';

import { getLocale } from 'next-intl/server';
import { defineAction, toFormAction } from '@/core/actions/define-action';
import type { FormState } from '@/core/entities/types';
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
