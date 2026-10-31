'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import { defineAction, toFormAction } from '@/core/actions/define-action';
import type { FormState } from '@/core/entities/types';
import { parseDzd } from '@/core/money';
import * as crm from '@/modules/crm/service';
import { saveTeamInput } from '@/modules/crm/service/teams';
import { LEAD_CHANNELS } from '@/modules/crm/service/lead-constants';
import { failureQuery } from '@/ui/feedback/failure-query';

const emptyToUndef = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optText = (max: number) => z.preprocess(emptyToUndef, z.string().trim().max(max).optional());
const optUuid = z.preprocess(emptyToUndef, z.string().uuid().optional());
const optNumber = z.preprocess(
  emptyToUndef,
  z.coerce.number().int().min(0).max(100).optional(),
);
const dzdCents = z.preprocess(emptyToUndef, z.string().optional()).transform((v, c) => {
  if (v === undefined) return undefined;
  const cents = parseDzd(v);
  if (cents === null) {
    c.addIssue({ code: 'custom', message: 'Invalid amount', path: [] });
    return z.NEVER;
  }
  return cents;
});

const leadInput = z.object({
  type: z.enum(['lead', 'opportunity']).default('lead'),
  name: z.string().trim().min(1, 'Required').max(200),
  partnerId: optUuid,
  contactName: optText(200),
  phone: optText(40),
  email: optText(200),
  wilayaCode: optText(10),
  source: z.preprocess(
    emptyToUndef,
    z.enum(['walk_in', 'phone', 'facebook', 'instagram', 'whatsapp', 'referral', 'other', 'website']).optional(),
  ),
  channel: z.preprocess(emptyToUndef, z.enum(LEAD_CHANNELS).optional()),
  stageId: z.string().uuid(),
  probability: optNumber,
  expectedRevenueCents: dzdCents,
  expectedCloseDate: z.preprocess(emptyToUndef, z.string().date().optional()),
  salespersonId: optUuid,
  priority: z.preprocess(emptyToUndef, z.enum(['0', '1']).optional()),
});

const leadUpdateInput = leadInput.extend({ id: z.string().uuid() });
const idInput = z.object({ id: z.string().uuid() });
const moveInput = z.object({ id: z.string().uuid(), stageId: z.string().uuid() });
const lostInput = z.object({
  id: z.string().uuid(),
  lostReasonId: optUuid,
  note: optText(1000),
});

const createLeadDefined = defineAction(
  { perm: 'crm.lead.write', schema: leadInput, module: 'crm' },
  (ctx, input) => crm.createLead(ctx, input),
);

const updateLeadDefined = defineAction(
  { perm: 'crm.lead.write', schema: leadUpdateInput, module: 'crm' },
  (ctx, { id, ...rest }) => crm.updateLead(ctx, id, rest),
);

const moveLeadDefined = defineAction(
  { perm: 'crm.lead.write', schema: moveInput, module: 'crm' },
  (ctx, input) => crm.moveLead(ctx, input.id, input.stageId),
);

const markWonDefined = defineAction({ perm: 'crm.lead.write', schema: idInput, module: 'crm' }, async (ctx, input) => {
  const pipeline = await crm.ensureDefaultPipeline(ctx);
  if (!pipeline.ok) return pipeline;
  const stages = await crm.listStages(ctx, pipeline.value.id);
  if (!stages.ok) return stages;
  const won = stages.value.find((s) => s.isWon);
  if (!won) return { ok: false, error: { code: 'INTERNAL', message: 'No won stage configured' } };
  return crm.moveLead(ctx, input.id, won.id);
});

const markLostDefined = defineAction(
  { perm: 'crm.lead.write', schema: lostInput, module: 'crm' },
  (ctx, input) => crm.markLost(ctx, input.id, input.lostReasonId, input.note),
);

const createQuoteDefined = defineAction(
  { perm: 'crm.lead.write', schema: idInput, module: 'crm' },
  (ctx, input) => crm.createQuoteFromLead(ctx, input.id),
);

const logAttemptDefined = defineAction(
  { perm: 'crm.lead.write', schema: idInput, module: 'crm' },
  (ctx, input) => crm.logAttempt(ctx, input.id),
);

const reopenLeadDefined = defineAction(
  { perm: 'crm.lead.write', schema: idInput, module: 'crm' },
  (ctx, input) => crm.reopenLead(ctx, input.id),
);

const saveTeamDefined = defineAction(
  { perm: crm.ASSIGN_PERM, schema: saveTeamInput, module: 'crm' },
  (ctx, input) => crm.saveTeam(ctx, input),
);

const setVisibilityDefined = defineAction(
  { perm: crm.ASSIGN_PERM, schema: z.object({ restricted: z.boolean() }), module: 'crm' },
  (ctx, input) => crm.setLeadVisibilityRestriction(ctx, input.restricted),
);

const itemFields = {
  name: z.string().trim().min(1).max(200),
  quantity: z.coerce.number().int().min(1).max(100_000),
  // DZD as typed ("94832", "1500.50")
  price: z.string().transform((v, c) => {
    const cents = parseDzd(v);
    if (cents === null) {
      c.addIssue({ code: 'custom', message: 'Invalid amount', path: [] });
      return z.NEVER;
    }
    return cents;
  }),
};
const addItemInput = z.object({ leadId: z.string().uuid(), ...itemFields });
const updateItemInput = z.object({ leadId: z.string().uuid(), itemId: z.string().uuid(), ...itemFields });
const removeItemInput = z.object({ leadId: z.string().uuid(), itemId: z.string().uuid() });

const addItemDefined = defineAction(
  { perm: 'crm.lead.write', schema: addItemInput, module: 'crm' },
  (ctx, i) => crm.addLeadItem(ctx, i.leadId, { name: i.name, quantity: i.quantity, unitPriceCents: i.price }),
);
const updateItemDefined = defineAction(
  { perm: 'crm.lead.write', schema: updateItemInput, module: 'crm' },
  (ctx, i) => crm.updateLeadItem(ctx, i.leadId, i.itemId, { name: i.name, quantity: i.quantity, unitPriceCents: i.price }),
);
const removeItemDefined = defineAction(
  { perm: 'crm.lead.write', schema: removeItemInput, module: 'crm' },
  (ctx, i) => crm.removeLeadItem(ctx, i.leadId, i.itemId),
);

const assignDefined = defineAction(
  { perm: crm.ASSIGN_PERM, schema: crm.assignInput, module: 'crm' },
  (ctx, input) => crm.assignLeads(ctx, input),
);
const previewAssignDefined = defineAction(
  { perm: crm.ASSIGN_PERM, schema: crm.assignInput, module: 'crm' },
  (ctx, input) => crm.previewAssignLeads(ctx, input),
);

export interface AssignState {
  ok?: boolean;
  /** Error code, or an i18n hint such as TOO_MANY / NO_LEADS. */
  code?: string;
  max?: number;
  plan?: crm.AssignPlan;
  /** True once the assignment was written. */
  done?: boolean;
  /** Server time of this result. The client shows the newest of the preview and the apply result. */
  at?: number;
  /** The selection version the form had when it was submitted. Echoed back so the client can tell a stale preview. */
  seq?: number;
}

function assignInputFrom(fd: FormData): crm.AssignInput | null {
  const targets = fd.getAll('target').filter((v): v is string => typeof v === 'string' && v !== '');
  const leadIds = [...new Set(fd.getAll('ids').filter((v): v is string => typeof v === 'string' && v !== ''))];
  let query: crm.AssignInput['query'];
  if (fd.get('scope') === 'all') {
    try {
      query = JSON.parse(String(fd.get('query') ?? ''));
    } catch {
      return null;
    }
  }
  return { targets, leadIds: query ? undefined : leadIds, query, onlyOpen: fd.get('onlyOpen') !== 'false' };
}

function assignFailure(error: { code: string; details?: Record<string, unknown> }): AssignState {
  const max = typeof error.details?.max === 'number' ? error.details.max : undefined;
  return { ok: false, code: max ? 'TOO_MANY' : error.code, max, at: Date.now() };
}

/** Shows how the selected leads would be split, without writing anything. */
export async function previewAssignAction(_prev: AssignState, fd: FormData): Promise<AssignState> {
  const seq = Number(fd.get('seq') ?? 0);
  const input = assignInputFrom(fd);
  if (!input) return { ok: false, code: 'VALIDATION', at: Date.now(), seq };
  if (input.targets.length === 0) return { ok: false, code: 'NO_TARGET', at: Date.now(), seq };
  if (!input.query && (input.leadIds?.length ?? 0) === 0) return { ok: false, code: 'NO_LEADS', at: Date.now(), seq };
  const result = await previewAssignDefined(input);
  return result.ok ? { ok: true, plan: result.value, at: Date.now(), seq } : { ...assignFailure(result.error), seq };
}

/** Writes the assignment: one update per assignee, plus the audit trail and a note on each lead. */
export async function applyAssignAction(_prev: AssignState, fd: FormData): Promise<AssignState> {
  const seq = Number(fd.get('seq') ?? 0);
  const input = assignInputFrom(fd);
  if (!input) return { ok: false, code: 'VALIDATION', at: Date.now(), seq };
  if (input.targets.length === 0) return { ok: false, code: 'NO_TARGET', at: Date.now(), seq };
  if (!input.query && (input.leadIds?.length ?? 0) === 0) return { ok: false, code: 'NO_LEADS', at: Date.now(), seq };
  const result = await assignDefined(input);
  if (!result.ok) return { ...assignFailure(result.error), seq };
  refresh();
  return { ok: true, plan: result.value, done: true, at: Date.now(), seq };
}

function refresh() {
  revalidatePath('/', 'layout');
}

export async function createLeadFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  const locale = await getLocale();
  return toFormAction(createLeadDefined, {
    schema: leadInput,
    redirectTo: (v) => `/${locale}/crm/${(v as { id: string }).id}`,
  })(prev, fd);
}

export async function updateLeadFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  const result = await toFormAction(updateLeadDefined, { schema: leadUpdateInput })(prev, fd);
  if (result.ok) refresh();
  return result;
}

export async function moveLeadAction(input: { id: string; stageId: string }) {
  const result = await moveLeadDefined(input);
  if (result.ok) refresh();
  return result;
}

export async function markWonAction(input: { id: string }) {
  const result = await markWonDefined(input);
  if (result.ok) refresh();
  return result;
}

export async function markLostAction(input: { id: string; lostReasonId?: string; note?: string }) {
  const result = await markLostDefined(input);
  if (result.ok) refresh();
  return result;
}

export async function logAttemptAction(input: { id: string }) {
  const result = await logAttemptDefined(input);
  if (result.ok) refresh();
  return result;
}

export async function reopenLeadAction(input: { id: string }) {
  const result = await reopenLeadDefined(input);
  if (result.ok) refresh();
  return result;
}

/** Creates or updates a sales team from the team settings form. Member ids come as repeated userIds fields. */
export async function saveTeamFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  void prev;
  const text = (key: string): string | undefined => {
    const v = fd.get(key);
    return typeof v === 'string' && v.trim() !== '' ? v : undefined;
  };
  const result = await saveTeamDefined({
    id: text('id'),
    name: text('name') ?? '',
    leaderId: text('leaderId') ?? null,
    userIds: fd.getAll('userIds').filter((v): v is string => typeof v === 'string' && v !== ''),
  });
  if (result.ok) {
    refresh();
    return { ok: true, message: 'saved' };
  }
  return { ok: false, message: result.error.code };
}

/** Form action for the "Restrict lead visibility by team" checkbox on the teams page. */
export async function setLeadVisibilityAction(fd: FormData): Promise<void> {
  const result = await setVisibilityDefined({ restricted: fd.get('restricted') === 'on' });
  if (result.ok) refresh();
}

/** Lead page "New quote": creates the partner when missing and a linked draft quotation, then opens it. */
export async function createQuoteForm(formData: FormData): Promise<void> {
  const locale = await getLocale();
  const id = String(formData.get('id') ?? '');
  const r = await createQuoteDefined({ id });
  if (!r.ok) redirect(`/${locale}/crm/${encodeURIComponent(id)}${failureQuery(r)}`);
  refresh();
  redirect(`/${locale}/sales/${encodeURIComponent(r.value.orderId)}`);
}

export async function addLeadItemAction(input: { leadId: string; name: string; quantity: number; price: string }) {
  const result = await addItemDefined(input);
  if (result.ok) refresh();
  return result;
}

export async function updateLeadItemAction(input: { leadId: string; itemId: string; name: string; quantity: number; price: string }) {
  const result = await updateItemDefined(input);
  if (result.ok) refresh();
  return result;
}

export async function removeLeadItemAction(input: { leadId: string; itemId: string }) {
  const result = await removeItemDefined(input);
  if (result.ok) refresh();
  return result;
}
