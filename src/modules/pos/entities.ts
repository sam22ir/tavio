import { z } from 'zod';

// Zod input schemas for POS actions. Money arrives as a DZD decimal string and is parsed with core/money.
export const moneyText = z.string().regex(/^\d+(?:[.,]\d{1,2})?$/);
export const quantityText = z.string().regex(/^\d+(?:\.\d{1,3})?$/);
export const discountText = z.string().regex(/^\d{1,3}(?:\.\d{1,4})?$/);

export const openSessionInput = z.object({ openingCash: moneyText });
export const closeSessionInput = z.object({
  sessionId: z.uuid(),
  closingCash: moneyText,
  reason: z.string().trim().max(200).optional(),
});
export const payOrderInput = z.object({
  sessionId: z.uuid(),
  method: z.enum(['cash', 'cib', 'edahabia']),
  partnerId: z.uuid().optional(),
  tendered: moneyText.optional(),
  lines: z
    .array(z.object({ productId: z.uuid(), quantity: quantityText, discountPercent: discountText.optional() }))
    .min(1)
    .max(200),
});
export const refundInput = z.object({
  orderId: z.uuid(),
  lines: z.array(z.object({ lineId: z.uuid(), quantity: quantityText })).min(1).max(200),
});
export const movementInput = z.object({
  sessionId: z.uuid(),
  kind: z.enum(['in', 'out']),
  amount: moneyText,
  reason: z.string().trim().min(1).max(200),
});
export const invoiceOrderInput = z.object({ orderId: z.uuid() });
export const lookupInput = z.object({ code: z.string().trim().min(1).max(64) });
export const searchSalesInput = z.object({ search: z.string().trim().max(60).optional() });
export const returnableOrderInput = z.object({ orderId: z.uuid() });
