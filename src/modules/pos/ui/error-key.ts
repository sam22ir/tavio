// Maps a POS service error code to a translation key under `pos.errors`. Codes are never shown raw.
export type PosErrorKey =
  | 'insufficient'
  | 'invalid'
  | 'closed'
  | 'alreadyOpen'
  | 'quantity'
  | 'reason'
  | 'notFound'
  | 'failed';

export function posErrorKey(message: string): PosErrorKey {
  switch (message) {
    case 'INSUFFICIENT_TENDER':
      return 'insufficient';
    case 'INVALID_AMOUNT':
    case 'INVALID_QUANTITY':
    case 'INVALID_DISCOUNT':
      return 'invalid';
    case 'SESSION_NOT_OPEN':
      return 'closed';
    case 'SESSION_ALREADY_OPEN':
      return 'alreadyOpen';
    case 'QUANTITY_EXCEEDS_RETURNABLE':
      return 'quantity';
    case 'REASON_REQUIRED':
      return 'reason';
    case 'PRODUCT_NOT_FOUND':
    case 'ORDER_NOT_FOUND':
    case 'SESSION_NOT_FOUND':
      return 'notFound';
    default:
      return 'failed';
  }
}
