// Checks the shared request/response fixtures (docs/cash-fixtures.json) against the contract conventions.
// The Cash app's fake CRM consumes the same file, so any drift here breaks both sides.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MSG, collectionActionAllowed } from '../service/rules';
import { toCollectionJson } from '../service/shared';
import { payoutJson } from '../service/balances';
import { remittanceToJson } from '../service/desk';

const FIXTURE_PATH = fileURLToPath(new URL('../../../../../docs/cash-fixtures.json', import.meta.url));
const hasFixtures = existsSync(FIXTURE_PATH);

interface Fixture {
  name: string;
  description?: string;
  after: string[];
  request: { method: string; path: string; body?: unknown; query?: unknown };
  response: { status: number; body: unknown };
}

const CREATE_PATHS = new Set(['/cash/collections', '/cash/remittances', '/cash/deposits', '/cash/payouts']);
const ERROR_CODES = new Set(['VALIDATION', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'STATE', 'EXCEEDS_BALANCE']);
const CENTS = /^-?(0|[1-9][0-9]*)$/;
const uuid = z.uuid();

/** Walks a JSON value and calls visit(key, value) for every object property. */
function walk(value: unknown, visit: (key: string, v: unknown) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      visit(k, v);
      walk(v, visit);
    }
  }
}

describe.skipIf(!hasFixtures)('shared CRM fixtures (docs/cash-fixtures.json)', () => {
  const fixtures: Fixture[] = hasFixtures ? (JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture[]) : [];

  it('is a non-empty array with unique names', () => {
    expect(Array.isArray(fixtures)).toBe(true);
    expect(fixtures.length).toBeGreaterThan(0);
    const names = fixtures.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('only creates answer 201; actions and reads answer 200; errors use contract codes', () => {
    for (const f of fixtures) {
      const { method, path } = f.request;
      const isCreate = method === 'POST' && CREATE_PATHS.has(path);
      if (f.response.status === 201) {
        expect(isCreate, `${f.name}: 201 on a non-create`).toBe(true);
      }
      if (isCreate && f.response.status < 400) {
        expect(f.response.status, `${f.name}: successful create must be 201`).toBe(201);
      }
      if (method === 'POST' && !isCreate) {
        expect([200, 400, 401, 403, 404, 409], `${f.name}: action status`).toContain(f.response.status);
      }
      if (f.response.status >= 400) {
        const body = f.response.body as { error?: { code?: string; message?: string } };
        expect(ERROR_CODES.has(body.error?.code ?? ''), `${f.name}: error code`).toBe(true);
        expect(typeof body.error?.message).toBe('string');
      }
    }
  });

  it('money fields are decimal strings of integer cents, never JSON numbers', () => {
    for (const f of fixtures) {
      walk(f.response.body, (key, value) => {
        if (key.endsWith('Cents') && value !== null) {
          expect(typeof value, `${f.name}.${key}`).toBe('string');
          expect(CENTS.test(value as string), `${f.name}.${key}=${String(value)}`).toBe(true);
        }
      });
      walk(f.request.body ?? {}, (key, value) => {
        if (key.endsWith('Cents') && value !== undefined) {
          expect(typeof value, `${f.name} request ${key}`).toBe('string');
        }
      });
    }
  });

  it('every id is a uuid', () => {
    for (const f of fixtures) {
      const check = (key: string, value: unknown): void => {
        if ((key === 'id' || key.endsWith('Id')) && typeof value === 'string') {
          expect(uuid.safeParse(value).success, `${f.name}.${key}=${value}`).toBe(true);
        }
        if (key.endsWith('Ids') && Array.isArray(value)) {
          for (const v of value) expect(uuid.safeParse(v).success, `${f.name}.${key}`).toBe(true);
        }
      };
      walk(f.request, check);
      walk(f.response.body, check);
    }
  });

  it('idempotency keys are 8 to 64 characters', () => {
    for (const f of fixtures) {
      const key = (f.request.body as { idempotencyKey?: string } | undefined)?.idempotencyKey;
      if (key !== undefined) {
        expect(key.length, f.name).toBeGreaterThanOrEqual(8);
        expect(key.length, f.name).toBeLessThanOrEqual(64);
      }
    }
  });

  it('every dependency in "after" names an earlier fixture', () => {
    const seen = new Set<string>();
    for (const f of fixtures) {
      for (const dep of f.after) {
        expect(seen.has(dep), `${f.name} depends on ${dep}, which must come earlier`).toBe(true);
      }
      seen.add(f.name);
    }
  });

  it('never returns a customer personal field from the dealer statement', () => {
    const statement = fixtures.find((f) => f.request.path.endsWith('/statement'));
    expect(statement).toBeDefined();
    const serialized = JSON.stringify(statement?.response.body);
    for (const forbidden of ['customerPhone', 'customerAddress', 'customerName']) {
      expect(serialized.includes(forbidden)).toBe(false);
    }
  });
});

describe.skipIf(!hasFixtures)('fixtures match the real mappers and messages', () => {
  const fixtures: Fixture[] = hasFixtures ? (JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture[]) : [];
  const byName = (name: string) => fixtures.find((f) => f.name === name);

  it('error messages are the constants the services use', () => {
    const forbidden = fixtures.filter((f) => (f.response.body as { error?: { code?: string } }).error?.code === 'FORBIDDEN');
    for (const f of forbidden) {
      expect((f.response.body as { error: { message: string } }).error.message, f.name).toBe(MSG.courierMismatch);
    }
    const exceeds = fixtures.filter((f) => (f.response.body as { error?: { code?: string } }).error?.code === 'EXCEEDS_BALANCE');
    expect(exceeds.length).toBeGreaterThan(0);
    for (const f of exceeds) {
      expect((f.response.body as { error: { message: string } }).error.message, f.name).toBe(MSG.eligibleExceeded);
    }
    const state = byName('error_state_collect_remitted');
    expect(state).toBeDefined();
    const guard = collectionActionAllowed('collect', 'cod', 'remitted');
    expect(guard.ok).toBe(false);
    expect((state?.response.body as { error: { message: string } }).error.message).toBe(
      (guard as { message: string }).message,
    );
  });

  const minimalRow = {
    id: '00000000-0000-4000-8000-000000000010',
    reference: 'CSH-2026-00001',
    method: 'cod',
    state: 'expected',
    expectedCents: 0n,
    collectedCents: null,
    dealerId: null,
    dealerName: null,
    orderId: null,
    orderRef: 'x',
    customerName: 'x',
    customerPhone: null,
    customerAddress: null,
    wilaya: null,
    courierId: null,
    courierName: null,
    assignedAt: null,
    collectedAt: null,
    receivedAt: null,
    bankRef: null,
    differenceCents: null,
    needsReview: false,
    remittanceId: null,
    failureReason: null,
    note: null,
    createdAt: new Date(0),
    splitBps: null,
    splitCommission: null,
    splitPayable: null,
  };

  it('collection responses carry exactly the keys toCollectionJson produces', () => {
    const expected = Object.keys(toCollectionJson(minimalRow as unknown as Record<string, unknown>)).sort();
    const collections = fixtures.filter((f) => f.response.status < 400 && 'orderRef' in ((f.response.body as { data?: object }).data ?? {}));
    expect(collections.length).toBeGreaterThan(0);
    for (const f of collections) {
      expect(Object.keys((f.response.body as { data: object }).data).sort(), f.name).toEqual(expected);
    }
  });

  it('payout responses carry exactly the keys payoutJson produces', () => {
    const row = {
      id: '00000000-0000-4000-8000-000000000030',
      companyId: '00000000-0000-4000-8000-000000000001',
      dealerId: '00000000-0000-4000-8000-000000000001',
      amountCents: 0n,
      method: 'bank',
      reference: null,
      paidAt: new Date(0),
      paidBy: '00000000-0000-4000-8000-000000000003',
      state: 'posted',
      reversedBy: null,
      reversedAt: null,
      reverseReason: null,
    };
    const expected = Object.keys(payoutJson(row as never)).sort();
    const payout = byName('payout_eligible');
    expect(Object.keys((payout?.response.body as { data: object }).data).sort()).toEqual(expected);
    const statementPayout = byName('statement_dealer_alpha');
    const inStatement = (statementPayout?.response.body as { data: { payouts: object[] } }).data.payouts[0];
    expect(Object.keys(inStatement ?? {}).sort()).toEqual(expected);
  });

  it('remittance responses carry exactly the keys remittanceToJson produces', () => {
    const row = {
      id: '00000000-0000-4000-8000-000000000020',
      companyId: '00000000-0000-4000-8000-000000000001',
      courierUserId: '00000000-0000-4000-8000-000000000002',
      declaredCents: 0n,
      countedCents: 0n,
      discrepancyCents: 0n,
      discrepancyNote: null,
      confirmedBy: '00000000-0000-4000-8000-000000000003',
      confirmedAt: new Date(0),
      idempotencyKey: null,
    };
    const expected = Object.keys(remittanceToJson(row as never, [])).sort();
    for (const name of ['remit_cod', 'remit_short', 'settle_short']) {
      expect(Object.keys((byName(name)?.response.body as { data: object }).data).sort(), name).toEqual(expected);
    }
  });
});
