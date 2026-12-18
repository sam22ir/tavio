import { describe, expect, it } from 'vitest';
import { can } from '@/core/perms';
import { ASSIGN_PERM } from '@/modules/crm/service/teams';
import { leadScopeMode } from '@/modules/crm/service/teams';
import { manifest as crm } from '@/modules/crm/manifest';
import { DEFAULT_ROLES, type DefaultRoleKey } from './default-roles';

const perms = (key: DefaultRoleKey): ReadonlySet<string> => new Set(DEFAULT_ROLES.find((r) => r.key === key)!.permissions);

describe('who may hand leads out', () => {
  it('declares the assign permission on the CRM module', () => {
    expect(crm.permissions).toContain(ASSIGN_PERM);
  });
  it('lets owner, admin and manager assign, and keeps staff and dealers out', () => {
    expect(can(perms('owner'), ASSIGN_PERM)).toBe(true);
    expect(can(perms('admin'), ASSIGN_PERM)).toBe(true);
    expect(can(perms('manager'), ASSIGN_PERM)).toBe(true);
    // Staff hold crm.lead.*; the assign permission must not be reachable through it.
    expect(can(perms('staff'), ASSIGN_PERM)).toBe(false);
    expect(can(perms('dealer'), ASSIGN_PERM)).toBe(false);
  });
});

describe('which leads each role sees when visibility is restricted', () => {
  it('owner, admin and manager see all leads', () => {
    for (const key of ['owner', 'admin', 'manager'] as const) expect(leadScopeMode(perms(key))).toBe('all');
  });
  it('staff see only their own leads (and a led team), dealers see no leads at all', () => {
    expect(leadScopeMode(perms('staff'))).toBe('own');
    expect(can(perms('dealer'), 'crm.lead.read')).toBe(false);
  });
});

describe('who may set up teams and the visibility rule', () => {
  it('keeps that to managers and above, so staff cannot widen their own view', () => {
    // Staff holding crm.lead.* must not be able to switch the restriction off or make themselves a team leader.
    expect(can(perms('staff'), ASSIGN_PERM)).toBe(false);
    expect(can(perms('manager'), ASSIGN_PERM)).toBe(true);
  });
});

describe('what staff can do on a lead', () => {
  it('read and write leads, but not quote or contract, so those buttons stay hidden', () => {
    const staff = perms('staff');
    expect(can(staff, 'crm.lead.read')).toBe(true);
    expect(can(staff, 'crm.lead.write')).toBe(true);
    expect(can(staff, 'sales.order.write')).toBe(false);
    expect(can(staff, 'credit_sales.contract.write')).toBe(false);
  });
});

describe('who may restructure the pipeline', () => {
  it('declares the pipeline permission and keeps it to managers and above', async () => {
    const { PIPELINE_PERM } = await import('@/modules/crm/service/teams');
    expect(crm.permissions).toContain(PIPELINE_PERM);
    for (const key of ['owner', 'admin', 'manager'] as const) expect(can(perms(key), PIPELINE_PERM)).toBe(true);
    // Staff hold crm.lead.*; stages and lost reasons must not be reachable through it.
    expect(can(perms('staff'), PIPELINE_PERM)).toBe(false);
    expect(can(perms('dealer'), PIPELINE_PERM)).toBe(false);
  });
});
