// Request bodies and query strings for the cash REST routes. Money arrives as decimal strings of integer cents.
import { z } from 'zod';
import { parseCents } from './rules';

const uuid = z.uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const idempotencyKey = z.string().min(8).max(64).optional();

/** A decimal string of integer cents, zero allowed. */
export const centsString = z.string().refine((v) => parseCents(v) !== null, { message: 'cents must be a decimal string' });
/** A decimal string of integer cents above zero. */
export const positiveCentsString = centsString.refine((v) => parseCents(v)! > 0n, {
  message: 'cents must be greater than zero',
});

const memberId = uuid;

export const createCollectionBody = z.object({
  method: z.enum(['cod', 'transfer']),
  expectedCents: positiveCentsString,
  customerName: text(200),
  customerPhone: text(40).optional(),
  customerAddress: text(500).optional(),
  wilaya: text(60).optional(),
  orderRef: text(100),
  orderId: uuid.optional(),
  dealerId: uuid.nullable().optional(),
  createdBy: memberId.optional(),
  idempotencyKey,
});

export const assignBody = z.object({ courierId: uuid });
export const collectBody = z.object({ courierId: uuid, collectedCents: positiveCentsString });
export const failBody = z.object({ reason: text(300), courierId: uuid.optional() });
export const cancelBody = z.object({ reason: text(300).optional() });
export const receiveBody = z.object({
  amountCents: positiveCentsString,
  bankRef: text(100),
  confirmedBy: memberId,
});

export const remittanceBody = z.object({
  courierId: uuid,
  collectionIds: z.array(uuid).max(200),
  countedCents: centsString,
  confirmedBy: memberId,
  discrepancyNote: text(500).optional(),
  idempotencyKey,
});

export const depositBody = z.object({
  amountCents: positiveCentsString,
  bankRef: text(100).optional(),
  depositedBy: memberId,
  idempotencyKey,
});

export const reverseBody = z.object({ reason: text(300), reversedBy: memberId });

export const payoutBody = z.object({
  dealerId: uuid,
  amountCents: positiveCentsString,
  method: z.enum(['cash', 'bank']),
  reference: text(100).optional(),
  paidBy: memberId,
  idempotencyKey,
});

/** Paging for the cash lists: limit default 50, max 200, offset default 0. */
export const cashPageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type CashPage = z.infer<typeof cashPageQuery>;

export const collectionsQuery = cashPageQuery.extend({
  state: z.enum(['expected', 'assigned', 'collected', 'remitted', 'received', 'failed', 'cancelled']).optional(),
  courierId: uuid.optional(),
  dealerId: uuid.optional(),
  method: z.enum(['cod', 'transfer']).optional(),
  q: z.string().trim().max(100).optional(),
});

export const remittancesQuery = cashPageQuery.extend({ courierId: uuid.optional() });
export const payoutsQuery = cashPageQuery.extend({ dealerId: uuid.optional() });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD').refine((v) => !Number.isNaN(Date.parse(v)), {
  message: 'invalid date',
});
export const statementQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() });
