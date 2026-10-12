import { describe, expect, it } from 'vitest';
import { prefillTaxId } from '../tax-prefill';

const TVA19 = '11111111-1111-4111-8111-111111111111';
const TVA9 = '22222222-2222-4222-8222-222222222222';

describe('prefillTaxId', () => {
  it('takes the product tax when it is an offered option', () => {
    expect(prefillTaxId(TVA9, '', [TVA19, TVA9])).toBe(TVA9);
  });

  it('keeps the current line tax when the product has none', () => {
    expect(prefillTaxId(null, TVA19, [TVA19, TVA9])).toBe(TVA19);
    expect(prefillTaxId(undefined, '', [TVA19])).toBe('');
  });

  it('ignores a product tax that is not offered (inactive or other scope)', () => {
    expect(prefillTaxId(TVA9, TVA19, [TVA19])).toBe(TVA19);
  });
});
