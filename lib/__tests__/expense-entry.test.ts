import { describe, expect, it } from 'vitest';

import { expenseDocument, expenseTotals, vatBreakdown, type ExpenseEntryLine } from '../expense-entry';

const line = (net: number, vatRate: number, name = 'Ενέργεια'): ExpenseEntryLine => ({ lin: 1, name, net, vatRate });

describe('expenseTotals — τα σύνολα της δαπάνης', () => {
  it('αθροίζει καθαρή, ΦΠΑ και σύνολο', () => {
    expect(expenseTotals([line(1240, 6), line(318.5, 24)])).toEqual({ net: 1558.5, vatAmount: 150.84, total: 1709.34 });
  });

  it('δέχεται γραμμή χωρίς ΦΠΑ', () => {
    expect(expenseTotals([line(100, 0)])).toEqual({ net: 100, vatAmount: 0, total: 100 });
  });

  it('δέχεται πιστωτική γραμμή (αρνητική αξία)', () => {
    expect(expenseTotals([line(-50, 24)])).toEqual({ net: -50, vatAmount: -12, total: -62 });
  });

  // Στρογγυλοποίηση ΜΙΑ φορά στο σύνολο, όχι ανά γραμμή: τρεις γραμμές του 0,105 κάνουν 0,32 στο
  // ΦΠΑ τους, όχι 0,33 (που θα έβγαινε αν στρογγυλοποιούσαμε κάθε γραμμή χωριστά).
  it('στρογγυλοποιεί στο σύνολο, όχι ανά γραμμή', () => {
    expect(expenseTotals([line(0.44, 24), line(0.44, 24), line(0.44, 24)]).vatAmount).toBe(0.32);
  });
});

describe('vatBreakdown — ανάλυση ανά συντελεστή', () => {
  it('ομαδοποιεί τις γραμμές με τον ίδιο συντελεστή', () => {
    expect(vatBreakdown([line(100, 24), line(50, 24), line(200, 6)])).toEqual([
      { rate: 6, net: 200, vat: 12 },
      { rate: 24, net: 150, vat: 36 },
    ]);
  });
});

describe('expenseDocument — το έγγραφο που δέχεται η καταχώριση', () => {
  const doc = expenseDocument({
    trdr: 85, supplierName: 'ΔΕΗ ΑΕ', number: 'Α-48122', date: '2026-12-12',
    lines: [line(1240, 6, 'Ενέργεια ΦΠΑ 6%')],
  });

  it('γράφει ποσότητα 1 και τιμή = την καθαρή αξία (η γραμμή LINLINES παίρνει αυτά τα δύο)', () => {
    // `total` = καθαρή αξία ΧΩΡΙΣ ΦΠΑ — το ίδιο που περιμένει ο έλεγχος ποσών (`analyzeLine`).
    expect(doc.lines[0]).toMatchObject({ quantity: 1, unitPrice: 1240, net: 1240, vatRate: 6, vatAmount: 74.4, total: 1240 });
  });

  it('κρατά τον αριθμό του εκδότη και την ημερομηνία', () => {
    expect(doc.type.number).toBe('Α-48122');
    expect(doc.date).toBe('2026-12-12');
    expect(doc.issuer.name).toBe('ΔΕΗ ΑΕ');
  });

  it('συμπληρώνει σύνολα και ανάλυση ΦΠΑ', () => {
    expect(doc.totals).toMatchObject({ net: 1240, vatAmount: 74.4, total: 1314.4, payable: 1314.4 });
    expect(doc.vatBreakdown).toEqual([{ rate: 6, net: 1240, vat: 74.4 }]);
  });
});
