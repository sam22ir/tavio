import { describe, expect, it } from 'vitest';
import { sumByWarehouse } from '../service/stock';

describe('sumByWarehouse', () => {
  it('keeps on hand and reserved apart per warehouse and skips reservations without a warehouse', () => {
    const totals = sumByWarehouse(
      [
        { warehouseId: 'a', quantity: '10' },
        { warehouseId: 'a', quantity: '-2.5' },
        { warehouseId: 'b', quantity: '4' },
      ],
      [
        { warehouseId: 'a', quantity: '3' },
        { warehouseId: null, quantity: '9' },
      ],
    );
    expect(totals.get('a')).toEqual({ onHand: 7500n, reserved: 3000n });
    expect(totals.get('b')).toEqual({ onHand: 4000n, reserved: 0n });
    expect(totals.size).toBe(2);
  });
});
