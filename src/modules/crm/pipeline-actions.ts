'use server';

import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import { defineAction } from '@/core/actions/define-action';
import * as admin from '@/modules/crm/service/pipeline-admin';

const MODULE = 'crm';
const uuid = z.string().uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const checkbox = z.preprocess((v) => v === 'on' || v === 'true', z.boolean());
const prob = z.coerce.number().int().min(0).max(100);

const renamePipelineSchema = z.object({ pipelineId: uuid, name: text(120) });
const pipelineIdSchema = z.object({ pipelineId: uuid });
const stageSchema = z.object({
  pipelineId: uuid,
  stageId: z.preprocess((v) => (v === '' ? undefined : v), uuid.optional()),
  name: text(120),
  probability: prob,
  isWon: checkbox,
  fold: checkbox,
  requirements: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(1000).nullable()),
});
const reorderSchema = z.object({ pipelineId: uuid, stageId: uuid, direction: z.enum(['up', 'down']) });
const archiveStageSchema = z.object({
  pipelineId: uuid,
  stageId: uuid,
  moveLeadsTo: z.preprocess((v) => (v === '' ? null : v), uuid.nullable()),
});
const tagSchema = z.object({
  tagId: z.preprocess((v) => (v === '' ? undefined : v), uuid.optional()),
  name: text(60),
  color: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable()),
});
const tagIdSchema = z.object({ tagId: uuid });

const createPipelineA = defineAction({ perm: 'crm.lead.write', schema: text(120), module: MODULE }, (ctx, name) =>
  admin.createPipelineNamed(ctx, name),
);
const renamePipelineA = defineAction({ perm: 'crm.lead.write', schema: renamePipelineSchema, module: MODULE }, (ctx, i) =>
  admin.renamePipeline(ctx, i.pipelineId, i.name),
);
const archivePipelineA = defineAction({ perm: 'crm.lead.write', schema: pipelineIdSchema, module: MODULE }, (ctx, i) =>
  admin.archivePipeline(ctx, i.pipelineId),
);
const saveStageA = defineAction({ perm: 'crm.lead.write', schema: stageSchema, module: MODULE }, (ctx, i) =>
  admin.saveStage(ctx, {
    pipelineId: i.pipelineId,
    stageId: i.stageId,
    name: i.name,
    probability: i.probability,
    isWon: i.isWon,
    fold: i.fold,
    requirements: i.requirements,
  }),
);
const reorderA = defineAction({ perm: 'crm.lead.write', schema: reorderSchema, module: MODULE }, (ctx, i) =>
  admin.reorderStage(ctx, i.pipelineId, i.stageId, i.direction),
);
const archiveStageA = defineAction({ perm: 'crm.lead.write', schema: archiveStageSchema, module: MODULE }, (ctx, i) =>
  admin.archiveStage(ctx, i.pipelineId, i.stageId, i.moveLeadsTo),
);
const saveTagA = defineAction({ perm: 'crm.lead.write', schema: tagSchema, module: MODULE }, (ctx, i) =>
  i.tagId ? admin.renameTag(ctx, i.tagId, i.name, i.color) : admin.createTag(ctx, i.name, i.color),
);
const deleteTagA = defineAction({ perm: 'crm.lead.write', schema: tagIdSchema, module: MODULE }, (ctx, i) =>
  admin.deleteTag(ctx, i.tagId),
);

/** Redirects back to the pipelines page with either a success flag or the failing message key. */
async function back(pipelineId: string | null, result: { ok: true } | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }): Promise<never> {
  const locale = await getLocale();
  const q = new URLSearchParams();
  if (pipelineId) q.set('p', pipelineId);
  if (result.ok) q.set('saved', '1');
  else q.set('err', String((result.error.details?.messageKey as string | undefined)?.split('.').pop() ?? result.error.code));
  redirect(`/${locale}/crm/pipelines?${q.toString()}`);
}

function field(fd: FormData, key: string): string {
  return String(fd.get(key) ?? '');
}

export async function createPipelineForm(fd: FormData): Promise<void> {
  const r = await createPipelineA(field(fd, 'name') as never);
  await back(r.ok ? r.value.id : null, r);
}

export async function renamePipelineForm(fd: FormData): Promise<void> {
  const pid = field(fd, 'pipelineId');
  const r = await renamePipelineA({ pipelineId: pid, name: field(fd, 'name') });
  await back(pid, r);
}

export async function archivePipelineForm(fd: FormData): Promise<void> {
  const pid = field(fd, 'pipelineId');
  const r = await archivePipelineA({ pipelineId: pid });
  await back(null, r);
}

export async function saveStageForm(fd: FormData): Promise<void> {
  const pid = field(fd, 'pipelineId');
  const r = await saveStageA({
    pipelineId: pid,
    stageId: field(fd, 'stageId'),
    name: field(fd, 'name'),
    probability: field(fd, 'probability'),
    isWon: fd.get('isWon'),
    fold: fd.get('fold'),
    requirements: field(fd, 'requirements'),
  });
  await back(pid, r);
}

export async function reorderStageForm(fd: FormData): Promise<void> {
  const pid = field(fd, 'pipelineId');
  const r = await reorderA({
    pipelineId: pid,
    stageId: field(fd, 'stageId'),
    direction: field(fd, 'direction') as 'up' | 'down',
  });
  await back(pid, r);
}

export async function archiveStageForm(fd: FormData): Promise<void> {
  const pid = field(fd, 'pipelineId');
  const r = await archiveStageA({
    pipelineId: pid,
    stageId: field(fd, 'stageId'),
    moveLeadsTo: field(fd, 'moveLeadsTo'),
  });
  await back(pid, r);
}

export async function saveTagForm(fd: FormData): Promise<void> {
  const r = await saveTagA({
    tagId: field(fd, 'tagId'),
    name: field(fd, 'name'),
    color: field(fd, 'color'),
  });
  await back(null, r);
}

export async function deleteTagForm(fd: FormData): Promise<void> {
  const r = await deleteTagA({ tagId: field(fd, 'tagId') });
  await back(null, r);
}
