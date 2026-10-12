'use server';

import { z } from 'zod';
import { defineAction } from '@/core/actions/define-action';
import { err, type Result } from '@/core/result';
import {
  activateContract,
  cancelContract,
  createDraftContract,
  updateDraftContract,
  type CancelSettlement,
  type DraftContractInput,
} from '../service/contracts';
import { previewPayoff, settleEarly, type SettleEarlyInput } from '../service/payoff';
import { previewReschedule, rescheduleContract, type RescheduleInput } from '../service/reschedule';
import { reversePayment } from '../service/payment-reversal';
import type { PaymentMethod } from '../service/payments';

const money = z.string().regex(/^\d+$/, 'INVALID_AMOUNT').transform((v) => BigInt(v));

const lineSchema = z.object({
  productId: z.string().uuid().optional(),
  description: z.string().trim().min(1),
  quantity: z.string().regex(/^\d+(\.\d{1,3})?$/),
  unitPriceCents: money,
});

const draftContractSchema = z.object({
  partnerId: z.string().uuid(),
  leadId: z.string().uuid().optional(),
  lines: z.array(lineSchema).min(1),
  downPaymentCents: money,
  markupRate: z.string().regex(/^\d+(\.\d{1,4})?$/),
  installmentsCount: z.coerce.number().int().min(1).max(120),
  frequency: z.enum(['monthly', 'weekly']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(2000).optional(),
});

const idSchema = z.object({ id: z.string().uuid() });
const cancelSchema = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
  refund: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  method: z.enum(['cash', 'ccp', 'transfer', 'cib', 'edahabia']).optional(),
});
const payoffSchema = z.object({
  id: z.string().uuid(),
  method: z.enum(['cash', 'ccp', 'transfer', 'cib', 'edahabia', 'cheque']),
  reason: z.string().trim().max(500).optional(),
  reference: z.string().trim().max(120).optional(),
});
const rescheduleSchema = z.object({
  id: z.string().uuid(),
  count: z.coerce.number().int().min(1).max(120),
  frequency: z.enum(['monthly', 'weekly']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  extraMarkupRate: z.string().regex(/^\d+(\.\d{1,4})?$/),
  reason: z.string().trim().min(1).max(500),
});
const reversePaymentSchema = z.object({ paymentId: z.string().uuid(), reason: z.string().trim().min(1).max(500) });



const createDraftAction = defineAction(
  { perm: 'credit_sales.contract.write', schema: draftContractSchema, module: 'credit_sales' },
  (ctx, input) => createDraftContract(ctx, input as DraftContractInput),
);

const updateDraftAction = defineAction(
  { perm: 'credit_sales.contract.write', schema: draftContractSchema.and(z.object({ id: z.string().uuid() })), module: 'credit_sales' },
  (ctx, input) => {
    const { id, ...rest } = input;
    return updateDraftContract(ctx, id, rest as DraftContractInput);
  },
);

const activateContractAction = defineAction(
  { perm: 'credit_sales.contract.activate', schema: idSchema, module: 'credit_sales' },
  (ctx, input) => activateContract(ctx, input.id),
);

const cancelContractAction = defineAction(
  { perm: 'credit_sales.contract.cancel', schema: cancelSchema, module: 'credit_sales' },
  (ctx, input) => {
    const settlement: CancelSettlement | undefined = input.refund === undefined
      ? undefined
      : { refundCents: parseDzdOrZero(input.refund), method: input.method as PaymentMethod | undefined };
    return cancelContract(ctx, input.id, input.reason, settlement);
  },
);

function parseDzdOrZero(value: string): bigint {
  const [whole = '0', frac = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt((frac + '00').slice(0, 2));
}

const previewPayoffAction = defineAction(
  { perm: 'credit_sales.contract.read', schema: idSchema, module: 'credit_sales' },
  (ctx, input) => previewPayoff(ctx, input.id),
);

const settleEarlyAction = defineAction(
  { perm: 'credit_sales.payment.write', schema: payoffSchema, module: 'credit_sales' },
  (ctx, input) => {
    const payload: SettleEarlyInput = { contractId: input.id, method: input.method, reason: input.reason, reference: input.reference };
    return settleEarly(ctx, payload);
  },
);

const rescheduleAction = defineAction(
  { perm: 'credit_sales.contract.write', schema: rescheduleSchema, module: 'credit_sales' },
  (ctx, input) => {
    const payload: RescheduleInput = {
      contractId: input.id,
      count: input.count,
      frequency: input.frequency,
      startDate: input.startDate,
      extraMarkupRate: input.extraMarkupRate,
      reason: input.reason,
    };
    return rescheduleContract(ctx, payload);
  },
);

const previewRescheduleAction = defineAction(
  { perm: 'credit_sales.contract.read', schema: rescheduleSchema.omit({ reason: true }), module: 'credit_sales' },
  (ctx, input) => previewReschedule(ctx, {
    contractId: input.id,
    count: input.count,
    frequency: input.frequency,
    startDate: input.startDate,
    extraMarkupRate: input.extraMarkupRate,
  }),
);

export async function previewRescheduleById(input: unknown) {
  return previewRescheduleAction(input as never);
}

const reversePaymentAction = defineAction(
  { perm: 'credit_sales.payment.delete', schema: reversePaymentSchema, module: 'credit_sales' },
  (ctx, input) => reversePayment(ctx, input.paymentId, input.reason),
);

/** Server action wrappers for client components. Each returns a Result and never throws. */
export async function createDraft(input: unknown): Promise<Result<{ id: string }>> {
  return createDraftAction(input as z.input<typeof draftContractSchema>);
}
export async function updateDraft(input: unknown): Promise<Result<{ id: string }>> {
  return updateDraftAction(input as never);
}
export async function activateContractById(id: string): Promise<Result<{ id: string; number: string }>> {
  return activateContractAction({ id });
}
export async function cancelContractById(
  id: string,
  reason: string,
  settlement?: { refund: string; method?: 'cash' | 'ccp' | 'transfer' | 'cib' | 'edahabia' },
): Promise<Result<{ id: string; refundCents: bigint; creditCents: bigint }>> {
  if (!id || !reason) return err('VALIDATION', 'Missing id or reason');
  return cancelContractAction({ id, reason, refund: settlement?.refund, method: settlement?.method });
}
export async function previewPayoffById(id: string) {
  return previewPayoffAction({ id });
}
export async function settleEarlyById(id: string, method: PaymentMethod, reference?: string) {
  return settleEarlyAction({ id, method, reference });
}
export async function rescheduleContractById(input: unknown) {
  return rescheduleAction(input as never);
}
export async function reversePaymentById(paymentId: string, reason: string) {
  return reversePaymentAction({ paymentId, reason });
}
