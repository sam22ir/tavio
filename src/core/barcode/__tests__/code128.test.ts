import { describe, expect, it } from 'vitest';
import { canEncodeCode128B, code128BValues, code128Svg, encodeCode128B } from '../code128';
import { priceTtcCents } from '../price';

describe('Code 128 B encoder', () => {
  // Reference vector "PJJ123C": start B (104), values 48 42 42 17 18 19 35, checksum 879 mod 103 = 55.
  it('computes the known checksum for PJJ123C', () => {
    expect(code128BValues('PJJ123C')).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55]);
  });

  it('encodes PJJ123C to the standard pattern with start B and stop', () => {
    const pattern = encodeCode128B('PJJ123C');
    expect(pattern.startsWith('211214')).toBe(true);
    expect(pattern.endsWith('2331112')).toBe(true);
    // 7 data symbols + checksum (8 x 11 modules) + start (11) + stop (13) = 112 modules.
    const modules = [...pattern].reduce((a, d) => a + Number(d), 0);
    expect(modules).toBe(112);
    // Checksum symbol 55 is pattern '311321' in the table.
    expect(pattern.slice(-7 - 6, -7)).toBe('311321');
  });

  it('rejects characters outside printable ASCII', () => {
    expect(() => encodeCode128B('é')).toThrow(RangeError);
    expect(canEncodeCode128B('ABC-123')).toBe(true);
    expect(canEncodeCode128B('')).toBe(false);
  });

  it('renders an SVG with one rect per bar', () => {
    const svg = code128Svg('PJJ123C', { label: 'PJJ123C' });
    expect(svg.startsWith('<svg')).toBe(true);
    expect((svg.match(/<rect/g) ?? []).length).toBe(31); // 8 symbols x 3 bars + start 3 + stop 4
    expect(svg).toContain('aria-label="PJJ123C"');
  });
});

describe('TTC price', () => {
  it('adds the tax to the price excluding tax, rounding half up at the centime', () => {
    expect(priceTtcCents(100000n, '19.00')).toBe(119000n);
    expect(priceTtcCents(100000n, '9')).toBe(109000n);
    expect(priceTtcCents(333n, '19')).toBe(396n);
    expect(priceTtcCents(12345n, null)).toBe(12345n);
  });
});
