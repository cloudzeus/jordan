import { describe, expect, it } from 'vitest';
import { matchPurchasesToSales, projectStatement } from '../project-ledger-core';
import type { ProjectDoc, ProjectMaterial } from '../project-activity';

const doc = (p: Partial<ProjectDoc> & Pick<ProjectDoc, 'findoc' | 'sosource'>): ProjectDoc => ({
  fincode: `Π${p.findoc}`,
  date: '2026-01-01T00:00:00.000Z',
  family: '',
  series: '1',
  seriesName: null,
  trader: null,
  net: 0,
  vat: 0,
  total: 0,
  cancelled: false,
  onHeader: true,
  kind: 'invoice',
  kindLabel: '',
  counts: true,
  ...p,
});

const mat = (p: Partial<ProjectMaterial> & Pick<ProjectMaterial, 'mtrl' | 'sosource'>): ProjectMaterial => ({
  code: null,
  name: `Είδος ${p.mtrl}`,
  isService: false,
  unit: null,
  family: '',
  qty: 0,
  value: 0,
  docs: 0,
  lastPurchase: null,
  lines: [],
  ...p,
});

describe('projectStatement', () => {
  // Η καρτέλα του έργου 0000019, όπως είναι στο SoftOne: ο πελάτης έχει πληρώσει 7.042 € πάνω
  // από την τιμολόγηση, άρα η υποχρέωση που μένει είναι ΔΙΚΗ ΜΑΣ.
  const customerDocs = [
    doc({ findoc: 1, sosource: 1413, fincode: 'ΧΑΕ0000113', date: '2025-12-11T00:00:00.000Z', total: 60172 }),
    doc({ findoc: 2, sosource: 1351, fincode: 'ΑΠΔΛ000026', date: '2025-12-30T00:00:00.000Z', total: 60000 }),
    doc({ findoc: 3, sosource: 1413, fincode: 'ΧΑΕ0000015', date: '2026-03-11T00:00:00.000Z', total: 32400.2 }),
    doc({ findoc: 4, sosource: 1413, fincode: 'ΧΑΕ0000034', date: '2026-04-24T00:00:00.000Z', total: 7042 }),
    doc({ findoc: 5, sosource: 1351, fincode: 'ΑΠΔ0000001', date: '2026-06-30T00:00:00.000Z', total: 32572.2 }),
  ];

  it('τρέχον υπόλοιπο κατά ημερομηνία — αρνητικό όταν ο πελάτης έχει προπληρώσει', () => {
    const s = projectStatement(customerDocs, 'customer');
    expect(s.lines.map((r) => r.fincode)).toEqual(['ΧΑΕ0000113', 'ΑΠΔΛ000026', 'ΧΑΕ0000015', 'ΧΑΕ0000034', 'ΑΠΔ0000001']);
    expect(s.lines.map((r) => r.balance)).toEqual([-60172, -172, -32572.2, -39614.2, -7042]);
    expect(s.periodDebit).toBe(92572.2);
    expect(s.periodCredit).toBe(99614.2);
    expect(s.closing).toBe(-7042);
    // Προπληρωμένο έργο: κανένα ανοιχτό τιμολόγιο.
    expect(s.inCredit).toBe(true);
    expect(s.open).toEqual([]);
  });

  it('τα τιμολόγια χρεώνουν, οι εισπράξεις πιστώνουν', () => {
    const [receipt, invoice] = projectStatement(customerDocs, 'customer').lines;
    expect(receipt).toMatchObject({ credit: 60172, debit: 0, kindLabel: 'Είσπραξη' });
    expect(invoice).toMatchObject({ debit: 60000, credit: 0, kindLabel: 'Τιμολόγιο' });
  });

  it('πιστωτικό πώλησης πιστώνει, επιστροφή χρημάτων στον πελάτη χρεώνει', () => {
    const s = projectStatement([
      doc({ findoc: 1, sosource: 1351, total: 1000 }),
      doc({ findoc: 2, sosource: 1351, total: 200, kind: 'credit', date: '2026-01-02T00:00:00.000Z' }),
      doc({ findoc: 3, sosource: 1413, total: 500, date: '2026-01-03T00:00:00.000Z' }),
      doc({ findoc: 4, sosource: 1413, total: 100, kind: 'credit', date: '2026-01-04T00:00:00.000Z' }),
    ], 'customer');
    expect(s.lines.map((r) => r.balance)).toEqual([1000, 800, 300, 400]);
    expect(s.lines.map((r) => r.kindLabel)).toEqual(['Τιμολόγιο', 'Πιστωτικό', 'Είσπραξη', 'Επιστροφή']);
    expect(s.closing).toBe(400);
  });

  it('ανοιχτό ΑΝΑ τιμολόγιο: η είσπραξη σβήνει πρώτα το παλαιότερο', () => {
    const s = projectStatement([
      doc({ findoc: 1, sosource: 1351, fincode: 'ΤΙΜ1', total: 1000 }),
      doc({ findoc: 2, sosource: 1351, fincode: 'ΤΙΜ2', total: 800, date: '2026-02-01T00:00:00.000Z' }),
      doc({ findoc: 3, sosource: 1413, total: 1200, date: '2026-03-01T00:00:00.000Z' }),
    ], 'customer');
    expect(s.closing).toBe(600);
    expect(s.open.map((o) => [o.fincode, o.open])).toEqual([['ΤΙΜ2', 600]]);
  });

  it('η πλευρά προμηθευτή κρατά τις αγορές και τις πληρωμές, όχι τον πελάτη', () => {
    const docs = [
      doc({ findoc: 1, sosource: 1251, total: 46889.61 }),
      doc({ findoc: 2, sosource: 1412, total: 61944.07, date: '2026-02-01T00:00:00.000Z' }),
      doc({ findoc: 3, sosource: 1351, total: 99999 }),
    ];
    const s = projectStatement(docs, 'supplier');
    expect(s.lines).toHaveLength(2);
    expect(s.lines[0].kindLabel).toBe('Τιμολόγιο αγοράς');
    expect(s.closing).toBeCloseTo(-15054.46, 2);
  });

  it('ακυρωμένα, παραγγελίες, προσφορές και δελτία δεν μπαίνουν στην καρτέλα', () => {
    const s = projectStatement([
      doc({ findoc: 1, sosource: 1351, total: 1000, cancelled: true }),
      doc({ findoc: 2, sosource: 1351, total: 2000, kind: 'order', counts: false }),
      doc({ findoc: 3, sosource: 1351, total: 3000, kind: 'quote', counts: false }),
      doc({ findoc: 4, sosource: 1351, total: 4000, kind: 'movement', counts: false }),
      doc({ findoc: 5, sosource: 1351, total: 500 }),
    ], 'customer');
    expect(s.lines).toHaveLength(1);
    expect(s.closing).toBe(500);
  });

  it('παραστατικό με μελλοντική ημερομηνία δεν κόβεται από το «έως»', () => {
    const s = projectStatement([doc({ findoc: 1, sosource: 1351, total: 10, date: '2099-01-01T00:00:00.000Z' })], 'customer');
    expect(s.lines).toHaveLength(1);
    expect(s.to).toBe('2099-01-01');
  });

  it('κρατά το όνομα της σειράς δίπλα στον τύπο, για την οθόνη', () => {
    const [l] = projectStatement([doc({ findoc: 1, sosource: 1351, total: 10, seriesName: 'Απόδειξη Λιανικής' })], 'customer').lines;
    expect(l).toMatchObject({ seriesName: 'Απόδειξη Λιανικής', kindLabel: 'Τιμολόγιο' });
  });
});

describe('matchPurchasesToSales', () => {
  const docs = [
    doc({ findoc: 10, sosource: 1251, fincode: 'ΤΙΜΔΑF26001', date: '2026-05-05T00:00:00.000Z' }),
    doc({ findoc: 20, sosource: 1351, fincode: 'ΑΠΔΛ000026', date: '2025-12-30T00:00:00.000Z' }),
    doc({ findoc: 21, sosource: 1351, fincode: 'ΑΠΔ0000001', date: '2026-06-30T00:00:00.000Z' }),
  ];

  it('αγορά και πώληση του ίδιου είδους δίπλα-δίπλα, με το υπόλοιπο στο ράφι', () => {
    // ZELLIGE DARK GREEN: 10.400 αγορασμένα, 10.000 πουλημένα σε δύο αποδείξεις.
    const rows = matchPurchasesToSales([
      mat({ mtrl: 385, sosource: 1251, qty: 10400, value: 15314, lines: [{ findoc: 10, qty: 10400, value: 15314 }] }),
      mat({ mtrl: 385, sosource: 1351, qty: 10000, value: 22501.85, lines: [{ findoc: 20, qty: 6500, value: 16575 }, { findoc: 21, qty: 3500, value: 5926.85 }] }),
    ], docs);
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r).toMatchObject({ mtrl: 385, boughtQty: 10400, soldQty: 10000, remainingQty: 400 });
    // Κόστος των ΠΟΥΛΗΜΕΝΩΝ με τη μέση τιμή αγοράς — τα 400 στο ράφι δεν είναι ζημιά.
    expect(r.soldCost).toBeCloseTo(14725, 2);
    expect(r.profit).toBeCloseTo(7776.85, 2);
    expect(r.purchases.map((p) => p.fincode)).toEqual(['ΤΙΜΔΑF26001']);
    expect(r.sales.map((s) => s.fincode)).toEqual(['ΑΠΔΛ000026', 'ΑΠΔ0000001']);
  });

  it('υπόλοιπο ΑΝΑ τιμολόγιο αγοράς, κατά σειρά ημερομηνίας — για αντιστοίχιση σε άλλο έργο', () => {
    const two = [...docs, doc({ findoc: 11, sosource: 1251, fincode: 'ΤΙΜΔΑF26002', date: '2026-06-01T00:00:00.000Z' })];
    const [r] = matchPurchasesToSales([
      mat({ mtrl: 7, sosource: 1251, qty: 150, value: 1500, lines: [{ findoc: 11, qty: 50, value: 600 }, { findoc: 10, qty: 100, value: 900 }] }),
      mat({ mtrl: 7, sosource: 1351, qty: 120, value: 3000, lines: [{ findoc: 20, qty: 120, value: 3000 }] }),
    ], two);
    // Το παλιότερο τιμολόγιο καλύπτεται πρώτο: 100 από 100, μετά 20 από τα 50 του νεότερου.
    expect(r.purchases).toMatchObject([
      { fincode: 'ΤΙΜΔΑF26001', qty: 100, matched: 100, remaining: 0 },
      { fincode: 'ΤΙΜΔΑF26002', qty: 50, matched: 20, remaining: 30 },
    ]);
  });

  it('πουλήθηκε χωρίς αγορά στο έργο: αρνητικό υπόλοιπο, άγνωστο κόστος', () => {
    const [r] = matchPurchasesToSales([
      mat({ mtrl: 8, sosource: 1351, qty: 5, value: 100, lines: [{ findoc: 20, qty: 5, value: 100 }] }),
    ], docs);
    expect(r).toMatchObject({ boughtQty: 0, soldQty: 5, remainingQty: -5, soldCost: null, profit: null, marginPct: null });
  });

  it('αγοράστηκε και δεν χρεώθηκε ποτέ: όλη η αγορά είναι ζημιά του έργου', () => {
    const [r] = matchPurchasesToSales([
      mat({ mtrl: 9, sosource: 1251, qty: 1, value: 400, name: 'ΚΟΣΤΟΣ ΣΥΣΚΕΥΑΣΙΑΣ', lines: [{ findoc: 10, qty: 1, value: 400 }] }),
    ], docs);
    expect(r).toMatchObject({ soldQty: 0, remainingQty: 1, soldCost: 0, profit: 0 });
    expect(r.purchases[0]).toMatchObject({ matched: 0, remaining: 1 });
  });

  it('δείγμα με μηδενική αξία: κέρδος 0, όχι διαίρεση με το μηδέν', () => {
    const [r] = matchPurchasesToSales([
      mat({ mtrl: 11, sosource: 1251, qty: 4, value: 0, lines: [{ findoc: 10, qty: 4, value: 0 }] }),
      mat({ mtrl: 11, sosource: 1351, qty: 4, value: 0, lines: [{ findoc: 20, qty: 4, value: 0 }] }),
    ], docs);
    expect(r).toMatchObject({ soldCost: 0, profit: 0, marginPct: null });
  });

  it('σειρά: πρώτα το είδος με τη μεγαλύτερη κίνηση', () => {
    const rows = matchPurchasesToSales([
      mat({ mtrl: 1, sosource: 1251, qty: 1, value: 10, lines: [{ findoc: 10, qty: 1, value: 10 }] }),
      mat({ mtrl: 2, sosource: 1251, qty: 1, value: 5000, lines: [{ findoc: 10, qty: 1, value: 5000 }] }),
    ], docs);
    expect(rows.map((r) => r.mtrl)).toEqual([2, 1]);
  });
});
