import { describe, expect, it } from 'vitest';
import { pickPipeline } from '../service/leads';

const sales = { id: 's', name: 'Sales', isDefault: false };
const mourabaha = { id: 'm', name: 'Mourabaha', isDefault: true };

describe('pickPipeline', () => {
  it('opens the default pipeline when it has leads', () => {
    expect(pickPipeline([sales, mourabaha], { s: 70, m: 3 })).toBe(mourabaha);
  });
  it('skips an empty default pipeline for the one that has leads (the Mourabaha template case)', () => {
    expect(pickPipeline([sales, mourabaha], { s: 70 })).toBe(sales);
    expect(pickPipeline([sales, mourabaha], { s: 2, m: 0 })).toBe(sales);
  });
  it('a staff member sees only their pipeline', () => {
    expect(pickPipeline([sales, mourabaha], { s: 1 })).toBe(sales);
  });
  it('falls back to the default, then the first, when nothing has leads', () => {
    expect(pickPipeline([sales, mourabaha], {})).toBe(mourabaha);
    expect(pickPipeline([sales], {})).toBe(sales);
    expect(pickPipeline([], {})).toBeUndefined();
  });
  it('picks the pipeline with the most leads when the default is empty', () => {
    const other = { id: 'o', name: 'Other', isDefault: false };
    expect(pickPipeline([sales, other, mourabaha], { s: 2, o: 9 })).toBe(other);
  });
});
