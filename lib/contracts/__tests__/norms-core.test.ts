import { describe, it, expect } from 'vitest';
import { normFromRecipeLine } from '../norms-core';

describe('normFromRecipeLine', () => {
  it('βάζει τα όρια ±25% γύρω από την ποσότητα της συνταγής', () => {
    expect(normFromRecipeLine({ qtyPerSqm: 4, wastePct: 0 })).toEqual({ minPerSqm: 3, maxPerSqm: 5 });
  });

  it('μετρά τη φύρα μέσα στην ποσότητα — η γραμμή της προσφοράς την έχει κιόλας', () => {
    // 4 κιλά/m² με 10% φύρα ⇒ 4.4 παραγγέλνονται, άρα το κέντρο είναι 4.4 και όχι 4.
    expect(normFromRecipeLine({ qtyPerSqm: 4, wastePct: 10 })).toEqual({ minPerSqm: 3.3, maxPerSqm: 5.5 });
  });

  it('δεν φτιάχνει πρότυπο από γραμμή χωρίς ποσότητα', () => {
    expect(normFromRecipeLine({ qtyPerSqm: 0, wastePct: 10 })).toBeNull();
  });
});
