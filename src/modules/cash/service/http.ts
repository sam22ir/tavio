// REST dispatch for the cash module. route.ts calls dispatchCash inside withTenant (after the module-enabled check).
// Status codes: creates 201, actions and reads 200, list reads carry { data, limit, offset }.
import type { z } from 'zod';
import type { Ctx } from '@/core/ctx';
import { err, ok, type Result } from '@/core/result';
import {
  assignBody,
  cancelBody,
  cashPageQuery,
  collectBody,
  collectionsQuery,
  createCollectionBody,
  depositBody,
  failBody,
  payoutBody,
  payoutsQuery,
  receiveBody,
  remittanceBody,
  remittancesQuery,
  reverseBody,
  statementQuery,
} from './input';
import {
  assignCollection,
  cancelCollection,
  collectCollection,
  createCollection,
  failCollection,
  getCollectionRest,
  listCollectionsRest,
  receiveCollection,
} from './collections';
import { createDeposit, createPayout, createRemittance, listDeposits, listPayouts, listRemittances, reverseDeposit, reversePayout } from './desk';
import { balancesRest, couriersRest, dealerStatementRest, dealersRest } from './balances';

export interface CashReply {
  status: number;
  body: unknown;
}

export interface CashRequest {
  /** HTTP method, upper case. */
  method: string;
  /** Route path without the /api/v1 prefix, e.g. 'cash/collections/:id/assign'. */
  path: string;
  /** The uuid path parameter, when the route has one. */
  id: string | null;
  /** Parsed JSON body (null for GETs or when the body is not JSON). */
  raw: unknown;
  query: URLSearchParams;
}

function parse<T>(schema: z.ZodType<T>, raw: unknown, message: string): Result<T> {
  const parsed = schema.safeParse(raw);
  return parsed.success ? ok(parsed.data) : err('VALIDATION', message);
}

function parseQuery<T>(schema: z.ZodType<T>, query: URLSearchParams, message: string): Result<T> {
  return parse(schema, Object.fromEntries(query), message);
}

const created = <T>(value: T): Result<CashReply> => ok({ status: 201, body: { data: value } });
const single = <T>(value: T): Result<CashReply> => ok({ status: 200, body: { data: value } });
const listed = <T>(items: T[], page: z.infer<typeof cashPageQuery>): Result<CashReply> =>
  ok({ status: 200, body: { data: items, limit: page.limit, offset: page.offset } });

/** Runs one cash route. The caller has already checked the key, the module and the tenant. */
export async function dispatchCash(ctx: Ctx, req: CashRequest): Promise<Result<CashReply>> {
  const key = `${req.method} ${req.path}`;
  const id = req.id ?? '';
  const raw = req.raw;

  switch (key) {
    case 'GET cash/dealers': {
      const r = await dealersRest(ctx);
      return r.ok ? single(r.value) : r;
    }
    case 'GET cash/couriers': {
      const r = await couriersRest(ctx);
      return r.ok ? single(r.value) : r;
    }
    case 'GET cash/balances': {
      const r = await balancesRest(ctx);
      return r.ok ? single(r.value) : r;
    }
    case 'GET cash/collections': {
      const q = parseQuery(collectionsQuery, req.query, 'invalid query');
      if (!q.ok) return q;
      const r = await listCollectionsRest(ctx, q.value);
      return r.ok ? listed(r.value, q.value) : r;
    }
    case 'GET cash/collections/:id': {
      const r = await getCollectionRest(ctx, id);
      return r.ok ? single(r.value) : r;
    }
    case 'POST cash/collections': {
      const body = parse(createCollectionBody, raw, 'invalid collection body');
      if (!body.ok) return body;
      const r = await createCollection(ctx, body.value);
      return r.ok ? created(r.value) : r;
    }
    case 'POST cash/collections/:id/assign': {
      const body = parse(assignBody, raw, 'invalid assign body');
      if (!body.ok) return body;
      const r = await assignCollection(ctx, id, body.value);
      return r.ok ? single(r.value) : r;
    }
    case 'POST cash/collections/:id/collect': {
      const body = parse(collectBody, raw, 'invalid collect body');
      if (!body.ok) return body;
      const r = await collectCollection(ctx, id, body.value);
      return r.ok ? single(r.value) : r;
    }
    case 'POST cash/collections/:id/fail': {
      const body = parse(failBody, raw, 'invalid fail body');
      if (!body.ok) return body;
      const r = await failCollection(ctx, id, body.value);
      return r.ok ? single(r.value) : r;
    }
    case 'POST cash/collections/:id/cancel': {
      const body = parse(cancelBody, raw ?? {}, 'invalid cancel body');
      if (!body.ok) return body;
      const r = await cancelCollection(ctx, id, body.value);
      return r.ok ? single(r.value) : r;
    }
    case 'POST cash/collections/:id/receive': {
      const body = parse(receiveBody, raw, 'invalid receive body');
      if (!body.ok) return body;
      const r = await receiveCollection(ctx, id, body.value);
      return r.ok ? single(r.value) : r;
    }
    case 'POST cash/remittances': {
      const body = parse(remittanceBody, raw, 'invalid remittance body');
      if (!body.ok) return body;
      const r = await createRemittance(ctx, body.value);
      return r.ok ? created(r.value) : r;
    }
    case 'GET cash/remittances': {
      const q = parseQuery(remittancesQuery, req.query, 'invalid query');
      if (!q.ok) return q;
      const r = await listRemittances(ctx, q.value);
      return r.ok ? listed(r.value, q.value) : r;
    }
    case 'POST cash/deposits': {
      const body = parse(depositBody, raw, 'invalid deposit body');
      if (!body.ok) return body;
      const r = await createDeposit(ctx, body.value);
      return r.ok ? created(r.value) : r;
    }
    case 'POST cash/deposits/:id/reverse': {
      const body = parse(reverseBody, raw, 'invalid reverse body');
      if (!body.ok) return body;
      const r = await reverseDeposit(ctx, id, body.value);
      return r.ok ? single(r.value) : r;
    }
    case 'GET cash/deposits': {
      const q = parseQuery(cashPageQuery, req.query, 'invalid query');
      if (!q.ok) return q;
      const r = await listDeposits(ctx, q.value);
      return r.ok ? listed(r.value, q.value) : r;
    }
    case 'POST cash/payouts': {
      const body = parse(payoutBody, raw, 'invalid payout body');
      if (!body.ok) return body;
      const r = await createPayout(ctx, body.value);
      return r.ok ? created(r.value) : r;
    }
    case 'POST cash/payouts/:id/reverse': {
      const body = parse(reverseBody, raw, 'invalid reverse body');
      if (!body.ok) return body;
      const r = await reversePayout(ctx, id, body.value);
      return r.ok ? single(r.value) : r;
    }
    case 'GET cash/payouts': {
      const q = parseQuery(payoutsQuery, req.query, 'invalid query');
      if (!q.ok) return q;
      const r = await listPayouts(ctx, q.value);
      return r.ok ? listed(r.value, q.value) : r;
    }
    case 'GET cash/dealers/:id/statement': {
      const q = parseQuery(statementQuery, req.query, 'invalid statement query');
      if (!q.ok) return q;
      const r = await dealerStatementRest(ctx, id, q.value);
      return r.ok ? single(r.value) : r;
    }
    default:
      return err('NOT_FOUND', 'Unknown endpoint');
  }
}
