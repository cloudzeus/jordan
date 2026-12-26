// Ο μηχανισμός «ο χρήστης διαλέγει Προϊόν / Υπηρεσία / Έξοδο και εμείς βρίσκουμε τη σειρά».
//
// Οι σειρές των tests είναι οι ΠΡΑΓΜΑΤΙΚΕΣ σειρές της εγκατάστασης, με τα πραγματικά πλήθη
// παραστατικών — αλλιώς τα tests θα επαλήθευαν μια φαντασία.
import { describe, it, expect } from 'vitest';
import { pickSeriesForIntent, type IntentSeries } from '@/lib/ocr/purchase-intent';

const S = (code: string, abbrev: string, name: string, sosource: number, used = 0): IntentSeries =>
  ({ code, abbrev, name, sosource, enabled: true, used });

/** Το μητρώο όπως είναι σήμερα: 8 σειρές αγορών με κίνηση, σειρές πιστωτών/εξόδων χωρίς καμία. */
const REGISTRY: IntentSeries[] = [
  S('8061', 'ΤΜΑ', 'Τιμολόγιο Αγοράς', 1251, 141),
  S('8062', 'ΤΙΜΔΑ', 'Τιμολόγιο Αγοράς-Δ.Αποστολής', 1251, 127),
  S('8021', 'ΠΑΡΠ', 'Παραγγελία σε προμηθευτή', 1251, 76),
  S('8051', 'Τ0ΠΥ', 'Τιμολόγιο Λήψης Υπηρεσιών', 1251, 50),
  S('8041', 'ΔΠΑ', 'Δελτίο Παραλαβής', 1251, 33),
  S('8001', 'ΠΡΣΦ', 'Προσφορά', 1251, 18),
  S('9069', 'ΠΣΤΔ', 'Πιστωτικό Αγοράς-ΔΑ', 1251, 6),
  S('2066', 'ΠΤΕ', 'Πιστωτικό Έκπτωσης Αγορών', 1251, 1),
  S('1001', 'ΤΙΜΔ', 'Τιμολόγιο Δαπανών', 1653, 0),
  S('3201', 'ΠΤΔ', 'Πιστωτικό Δαπανών', 1653, 0),
  S('60', null as unknown as string, 'Έξοδα 60', 1261, 0),
];

const key = (s: IntentSeries) => `${s.sosource}:${s.code}`;

describe('πρόταση σειράς από την πρόθεση του χρήστη', () => {
  it('Προϊόν → Τιμολόγιο Αγοράς', () => {
    const pick = pickSeriesForIntent({ intent: 'product' }, REGISTRY);
    expect(key(pick!.series)).toBe('1251:8061');
  });

  it('Προϊόν με δελτίο αποστολής → Τιμολόγιο Αγοράς-Δ.Αποστολής', () => {
    const pick = pickSeriesForIntent({ intent: 'product', deliveryNote: true }, REGISTRY);
    expect(key(pick!.series)).toBe('1251:8062');
  });

  // Η κρίσιμη περίπτωση: «Τιμολόγιο Λήψης Υπηρεσιών» πρέπει να αναγνωρίζεται ως σειρά
  // υπηρεσιών — το λεξικό ήξερε μόνο το «Παροχής Υπηρεσιών» (η πλευρά του πωλητή).
  it('Υπηρεσία → Τιμολόγιο Λήψης Υπηρεσιών', () => {
    const pick = pickSeriesForIntent({ intent: 'service' }, REGISTRY);
    expect(key(pick!.series)).toBe('1251:8051');
  });

  /**
   * Η ΑΙΤΙΑ ΠΟΥ ΥΠΑΡΧΕΙ ΟΛΟΣ Ο ΜΗΧΑΝΙΣΜΟΣ: ένας λογαριασμός ΕΥΔΑΠ κατέληγε σε σειρά
   * πωλήσεων, και η χειροκίνητη επιλογή «Τιμολόγιο Δαπανών» (ενότητα πιστωτών) θα έγραφε
   * σε καρτέλα πιστωτή — και η εταιρία δεν έχει ούτε μία. Το πλήθος παραστατικών το λέει.
   */
  it('Έξοδο → σειρά αγορών με κίνηση, όχι σειρά πιστωτών χωρίς καμία', () => {
    const pick = pickSeriesForIntent({ intent: 'expense' }, REGISTRY);
    expect(key(pick!.series)).toBe('1251:8051');
    expect(pick!.reason).toContain('50');
  });

  it('Πιστωτικό → σειρά πιστωτικών', () => {
    const pick = pickSeriesForIntent({ intent: 'product', credit: true }, REGISTRY);
    expect(key(pick!.series)).toBe('1251:9069');
  });

  it('δεν προτείνει ποτέ παραγγελία, προσφορά ή δελτίο παραλαβής', () => {
    for (const intent of ['product', 'service', 'expense'] as const) {
      const pick = pickSeriesForIntent({ intent }, REGISTRY);
      expect(['1251:8021', '1251:8001', '1251:8041']).not.toContain(key(pick!.series));
    }
  });

  it('σειρά πωλήσεων μένει έξω όσο κι αν είναι σε χρήση', () => {
    const withSales = [...REGISTRY, S('5067', 'ΤΙΜΠΥ', 'Τιμολόγιο Παροχής Υπηρεσιών', 1351, 534)];
    const pick = pickSeriesForIntent({ intent: 'service' }, withSales);
    expect(key(pick!.series)).toBe('1251:8051');
    expect(pick!.alternatives.map(key)).not.toContain('1351:5067');
  });

  it('απενεργοποιημένη σειρά δεν προτείνεται', () => {
    const off = REGISTRY.map((s) => (s.code === '8051' ? { ...s, enabled: false } : s));
    const pick = pickSeriesForIntent({ intent: 'service' }, off);
    expect(key(pick!.series)).not.toBe('1251:8051');
  });

  it('χωρίς ταιριαστή σειρά δεν μαντεύει', () => {
    const pick = pickSeriesForIntent({ intent: 'service' }, [S('8021', 'ΠΑΡΠ', 'Παραγγελία σε προμηθευτή', 1251, 76)]);
    expect(pick).toBeNull();
  });

  /**
   * Ο ΠΙΝΑΚΑΣ ΓΡΑΜΜΩΝ είναι μέρος της απάντησης «πού καταχωρείται»: σε παραστατικό αγορών η
   * γραμμή πάει σε είδος, σε ειδική συναλλαγή σε λογαριασμό του ΕΛΠ. Ο χρήστης πρέπει να το
   * ξέρει ΠΡΙΝ αρχίσει να αντιστοιχίζει γραμμές.
   */
  it('λέει πού πάνε οι γραμμές, ανά ενότητα', () => {
    expect(pickSeriesForIntent({ intent: 'product' }, REGISTRY)!.linesLabel).toContain('είδ');
    const creditorsOnly = [S('1001', 'ΤΙΜΔ', 'Τιμολόγιο Δαπανών', 1653, 0)];
    expect(pickSeriesForIntent({ intent: 'expense' }, creditorsOnly)!.linesLabel).toContain('λογαριασμ');
  });

  it('δίνει εναλλακτικές για τις εξαιρέσεις', () => {
    const pick = pickSeriesForIntent({ intent: 'product' }, REGISTRY);
    expect(pick!.alternatives.length).toBeGreaterThan(0);
    expect(pick!.alternatives.map(key)).not.toContain('1251:8061');
  });
});
