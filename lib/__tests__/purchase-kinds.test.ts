import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ prisma: {} }));

import { classifyByFincode, classifyPurchase, creditReturnsGoods } from '../purchase-kinds';

describe('classifyPurchase — οι πραγματικές σειρές της εγκατάστασης', () => {
  it.each([
    ['Τιμολόγιο Αγοράς', 'invoice'],
    ['Δελτίο Αποστολής  Τιμολόγιο Αγοράς', 'invoice'],
    ['Τιμολόγιο Λήψης Υπηρεσιών', 'invoice'],
    ['Απόδειξη Λιανικής Πώλησης', 'invoice'],
    ['Πιστωτικό Τιμολόγιο Αγοράς - ΔΑ', 'credit'],
    ['Πιστωτικό Τιμολόγιο Έκπτωσης Αγορών', 'credit'],
    ['Αποδειξη Επιστροφης Λιανικής', 'credit'],
    ['Παραγγελία σε προμηθευτή', 'order'],
    ['Προσφορά', 'quote'],
    ['Δελτίο Παραλαβής', 'movement'],
    ['Συνοδευτικό Παραστατικό Διακίνησης', 'movement'],
  ])('%s → %s', (section, kind) => {
    expect(classifyPurchase(section)).toBe(kind);
  });

  it('πιστωτικό με επιστροφή υλικού αφαιρεί ποσότητα· πιστωτικό έκπτωσης όχι', () => {
    expect(creditReturnsGoods('Πιστωτικό Τιμολόγιο Αγοράς - ΔΑ')).toBe(true);
    expect(creditReturnsGoods('Πιστωτικό Τιμολόγιο Έκπτωσης Αγορών')).toBe(false);
  });
});

describe('σειρά εκτός μητρώου — από το πρόθεμα του αριθμού', () => {
  it.each([
    ['ΤΙΜ0000044', 'invoice'],
    ['ΤΔΑ0000012', 'invoice'],
    ['ΤΠΥ0000003', 'invoice'],
    ['ΑΛΠΧ000023', 'invoice'],
    ['ΑΠΥ0000001', 'invoice'],
    ['ΠΤΔ0000002', 'credit'],
    ['ΑΤΙΜ000005', 'credit'],
    ['ΑΑΛΧ000001', 'credit'],
    ['ΠΑΡ0000009', 'order'],
    ['ΔΑ00000012', 'movement'],
    // ΠΕΛ: μετατροπή απόδειξης λιανικής — ίδιο ποσό, δεν ξαναχρεώνει.
    ['ΠΕΛ0000001', 'movement'],
  ])('%s → %s', (fincode, kind) => {
    expect(classifyByFincode(fincode)).toBe(kind);
  });

  it('άγνωστο πρόθεμα δεν μαντεύεται', () => {
    expect(classifyByFincode('ΞΞΞ000003')).toBeNull();
    expect(classifyByFincode('')).toBeNull();
    expect(classifyByFincode(null)).toBeNull();
  });
});

