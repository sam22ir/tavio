import { describe, expect, it } from 'vitest';
import { WILAYAS, WILAYAS_AR, resolveWilayaCode } from './wilayas';

describe('resolveWilayaCode', () => {
  it('resolves every wilaya from its French name and its code', () => {
    for (const w of WILAYAS) {
      expect(resolveWilayaCode(w.name), w.name).toBe(w.code);
      expect(resolveWilayaCode(w.code), w.code).toBe(w.code);
      expect(resolveWilayaCode(`${Number(w.code)} - ${w.name}`), w.name).toBe(w.code);
    }
  });

  it('resolves every wilaya from its Arabic name, with or without the word wilaya', () => {
    for (const w of WILAYAS) {
      const ar = WILAYAS_AR[w.code]!;
      expect(resolveWilayaCode(ar), ar).toBe(w.code);
      expect(resolveWilayaCode(`ولاية ${ar}`), ar).toBe(w.code);
    }
  });
});
