import { describe, expect, it } from 'vitest';
import { kgPerUnit, m3PerUnit, shippingLoad, type ShippingItem } from '../shipping-load';

const item = (o: Partial<ShippingItem> & { name: string }): ShippingItem => ({
  unit: null, weight: null, grossWeight: null, volume: null, dim1: null, dim2: null, dim3: null, ...o,
});

describe('βάρος ανά μονάδα', () => {
  it('προτιμά το μικτό — αυτό ταξιδεύει', () => {
    expect(kgPerUnit(item({ name: 'Σακί', weight: 25, grossWeight: 25.4 }))).toEqual({ value: 25.4, source: 'gross' });
  });

  it('πέφτει στο καθαρό όταν δεν υπάρχει μικτό', () => {
    expect(kgPerUnit(item({ name: 'Σακί', weight: 25 }))).toEqual({ value: 25, source: 'net' });
  });

  it('είδος με το κιλό ζυγίζει ένα κιλό η μονάδα, χωρίς καταχώριση', () => {
    expect(kgPerUnit(item({ name: 'Κόλλα', unit: 'Κιλά' }))).toEqual({ value: 1, source: 'unit' });
    expect(kgPerUnit(item({ name: 'Κόλλα', unit: 'ΚΙΛΑ' }))?.value).toBe(1);
  });

  it('χωρίς τίποτα, δεν μαντεύει', () => {
    expect(kgPerUnit(item({ name: 'Πλακάκι', unit: 'Τετραγωνικά μέτρα' }))).toBeNull();
  });

  it('το μηδέν του μητρώου σημαίνει ασυμπλήρωτο, όχι μηδέν κιλά', () => {
    expect(kgPerUnit(item({ name: 'Χ', weight: 0, grossWeight: 0 }))).toBeNull();
  });
});

describe('όγκος ανά μονάδα', () => {
  it('διαστάσεις σε mm γίνονται m³', () => {
    // Σανίδα 1900 × 190 × 15 mm = 0,005415 m³
    expect(m3PerUnit(item({ name: 'Σανίδα', dim1: 1900, dim2: 190, dim3: 15 }))).toEqual({ value: 0.005415, source: 'dims' });
  });

  it('ο καταχωρημένος όγκος υπερισχύει των διαστάσεων', () => {
    expect(m3PerUnit(item({ name: 'Χ', volume: 0.5, dim1: 10, dim2: 10, dim3: 10 }))).toEqual({ value: 0.5, source: 'volume' });
  });

  it('το λίτρο είναι 0,001 m³ — ταυτότητα', () => {
    expect(m3PerUnit(item({ name: 'Αστάρι', unit: 'Λίτρα' }))).toEqual({ value: 0.001, source: 'unit' });
  });

  it('δύο διαστάσεις στις τρεις δεν αρκούν', () => {
    expect(m3PerUnit(item({ name: 'Χ', dim1: 100, dim2: 50 }))).toBeNull();
  });
});

describe('φορτίο παραγγελίας', () => {
  const lines = [
    { qty: 125, item: item({ name: 'Κόλλα AK-RAPID', unit: 'Κιλά' }) },
    { qty: 8, item: item({ name: 'Αρμόστοκος 5 kg', unit: 'Τεμάχια', grossWeight: 5.2 }) },
    { qty: 30, item: item({ name: 'Πλακάκι Cotto', unit: 'Τετραγωνικά μέτρα' }) },
  ];

  it('αθροίζει μόνο όσα ξέρει και λέει τι λείπει', () => {
    const l = shippingLoad(lines);
    expect(l.kg).toBe(166.6); // 125 + 41,6· το πλακάκι δεν μετρήθηκε
    expect(l.missingKg).toEqual(['Πλακάκι Cotto']);
    expect(l.complete).toBe(false);
  });

  it('κανένας όγκος δεν είναι γνωστός εδώ', () => {
    const l = shippingLoad(lines);
    expect(l.m3).toBe(0);
    expect(l.missingM3).toHaveLength(3);
  });

  it('κάθε γραμμή λέει από πού βγήκε ο αριθμός της', () => {
    const l = shippingLoad(lines);
    expect(l.rows[0].kgSource).toBe('unit');
    expect(l.rows[1].kgSource).toBe('gross');
    expect(l.rows[2].kg).toBeNull();
  });

  it('πλήρες φορτίο όταν όλα τα είδη έχουν και τα δύο', () => {
    const l = shippingLoad([{ qty: 2, item: item({ name: 'Παλέτα', grossWeight: 1200, volume: 0.96 }) }]);
    expect(l).toMatchObject({ kg: 2400, m3: 1.92, complete: true, missingKg: [], missingM3: [] });
  });

  it('αρνητική ή άκυρη ποσότητα μετράει ως μηδέν', () => {
    expect(shippingLoad([{ qty: -5, item: item({ name: 'Χ', grossWeight: 10 }) }]).kg).toBe(0);
  });
});
