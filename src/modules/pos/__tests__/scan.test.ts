import { describe, expect, it } from 'vitest';
import { isScanEntry, parseScan } from '../scan';

describe('isScanEntry', () => {
  it('detects a fast burst of keys ending with Enter', () => {
    // 13 digits at 8 ms apart, then Enter 8 ms after the last digit
    const times = Array.from({ length: 13 }, (_, i) => 1000 + i * 8);
    expect(isScanEntry([...times, 1000 + 13 * 8])).toBe(true);
  });

  it('does not treat slow human typing as a scan', () => {
    expect(isScanEntry([0, 300, 650, 1000])).toBe(false);
  });

  it('needs enough keys: a single key plus Enter is not a scan', () => {
    expect(isScanEntry([0, 5])).toBe(false);
    expect(isScanEntry([])).toBe(false);
  });

  it('uses only the trailing fast run, so slow typing before a scan still counts', () => {
    // "3*" typed slowly, then a fast code and Enter
    const typed = [0, 400];
    const code = [1200, 1208, 1216, 1224];
    expect(isScanEntry([...typed, ...code])).toBe(true);
  });

  it('a slow key right before Enter breaks the burst', () => {
    expect(isScanEntry([1000, 1008, 1016, 1024, 1500])).toBe(false);
  });
});

describe('parseScan', () => {
  it('reads a quantity prefix and the code', () => {
    expect(parseScan('3*6111234')).toEqual({ quantity: 3, code: '6111234' });
  });

  it('defaults the quantity to 1 without a prefix', () => {
    expect(parseScan('  6111234 ')).toEqual({ quantity: 1, code: '6111234' });
  });

  it('keeps a zero prefix as part of the code', () => {
    expect(parseScan('0*6111')).toEqual({ quantity: 1, code: '0*6111' });
  });

  it('keeps a plain name search unchanged', () => {
    expect(parseScan('cafe')).toEqual({ quantity: 1, code: 'cafe' });
  });
});
