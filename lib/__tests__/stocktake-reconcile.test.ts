// lib/__tests__/stocktake-reconcile.test.ts
// Η αντιπαραβολή της καταμέτρησης. Το κρίσιμο που φυλάνε αυτά τα tests: ΚΕΝΟ ≠ ΜΗΔΕΝ. Αν τα
// μπερδέψουμε, κάθε είδος που δεν πρόλαβαν να μετρήσουν σβήνεται από την αποθήκη.
import { describe, it, expect } from 'vitest';
import {
  reconcile, reconcileTotals, postableLines, matchKey, type BookRow, type CountedRow,
} from '@/lib/stocktake/reconcile-core';

const book: BookRow[] = [
  { whouseId: '1000', whouseName: 'Κεντρική', mtrl: 1, code: 'A-100', name: 'Πλακάκι', unit: 'Μ2', book: 10, cost: 5 },
  { whouseId: '1000', whouseName: 'Κεντρική', mtrl: 2, code: 'B-200', name: 'Βίδα', unit: 'ΤΕΜ', book: 4, cost: 2 },
  { whouseId: '1001', whouseName: 'Υποκατάστημα', mtrl: 1, code: 'A-100', name: 'Πλακάκι', unit: 'Μ2', book: -3, cost: 5 },
];
const c = (whouse: string, code: string, counted: number | null, note = ''): CountedRow =>
  ({ whouse, code, counted, note });

describe('αντιπαραβολή φυσικής απογραφής', () => {
  it('ξεχωρίζει το κενό από το μηδέν', () => {
    const lines = reconcile([c('Κεντρική', 'A-100', null), c('Κεντρική', 'B-200', 0)], book);
    const empty = lines.find((l) => l.code === 'A-100' && l.whouseId === '1000')!;
    const zero = lines.find((l) => l.code === 'B-200')!;
    expect(empty.status).toBe('uncounted');
    expect(empty.diff).toBeNull();
    expect(empty.value).toBeNull();
    // Το μηδέν είναι μέτρηση: λείπουν και τα 4.
    expect(zero.status).toBe('shortage');
    expect(zero.diff).toBe(-4);
    expect(zero.value).toBe(-8);
  });

  it('βρίσκει έλλειμμα, πλεόνασμα και συμφωνία', () => {
    const lines = reconcile(
      [c('Κεντρική', 'A-100', 8), c('Κεντρική', 'B-200', 4), c('Υποκατάστημα', 'A-100', 1)], book,
    );
    const by = (code: string, w: string) => lines.find((l) => l.code === code && l.whouseName === w)!;
    expect(by('A-100', 'Κεντρική')).toMatchObject({ status: 'shortage', diff: -2, value: -10 });
    expect(by('B-200', 'Κεντρική')).toMatchObject({ status: 'match', diff: 0 });
    // Αρνητικό λογιστικό υπόλοιπο: βρέθηκε 1 ενώ το σύστημα λέει −3, άρα περισσεύουν 4.
    expect(by('A-100', 'Υποκατάστημα')).toMatchObject({ status: 'surplus', diff: 4, value: 20 });
  });

  it('κωδικός που δεν αναγνωρίζεται βγαίνει ως εύρημα, όχι σιωπηλά', () => {
    const lines = reconcile([c('Κεντρική', 'ΑΓΝΩΣΤΟ', 5, 'βρέθηκε στο ράφι 3')], book);
    const x = lines.find((l) => l.code === 'ΑΓΝΩΣΤΟ')!;
    expect(x).toMatchObject({ status: 'unknown', mtrl: null, whouseId: null, counted: 5 });
    expect(x.note).toBe('βρέθηκε στο ράφι 3');
  });

  it('το ίδιο είδος σε δύο γραμμές αθροίζεται', () => {
    const lines = reconcile([c('Κεντρική', 'A-100', 6, 'ράφι Α'), c('Κεντρική', 'A-100', 4, 'ράφι Β')], book);
    const x = lines.find((l) => l.code === 'A-100' && l.whouseId === '1000')!;
    expect(x.counted).toBe(10);
    expect(x.status).toBe('match');
    expect(x.note).toBe('ράφι Α · ράφι Β');
  });

  it('η ταύτιση αγνοεί κενά και πεζά/κεφαλαία', () => {
    expect(matchKey(' Κεντρική ', ' a-100 ')).toBe(matchKey('κεντρικη'.replace('κεντρικη', 'Κεντρική'), 'A-100'));
    const lines = reconcile([c('  κεντρική  ', ' a-100 ', 10)], book);
    expect(lines.find((l) => l.code === 'A-100' && l.whouseId === '1000')!.status).toBe('match');
  });

  it('χωρίς κόστος δεν εφευρίσκει αξία', () => {
    const noCost: BookRow[] = [{ ...book[0], cost: null }];
    const x = reconcile([c('Κεντρική', 'A-100', 7)], noCost)[0];
    expect(x.diff).toBe(-3);
    expect(x.value).toBeNull();
  });

  it('τα πρώτα στη λίστα είναι όσα θέλουν ενέργεια', () => {
    const lines = reconcile(
      [c('Κεντρική', 'A-100', 8), c('Κεντρική', 'B-200', 4), c('Κεντρική', 'ΑΓΝΩΣΤΟ', 1)], book,
    );
    expect(lines.map((l) => l.status)).toEqual(['unknown', 'shortage', 'uncounted', 'match']);
  });

  it('τα σύνολα μετρούν μόνο ό,τι μετρήθηκε', () => {
    const lines = reconcile(
      [c('Κεντρική', 'A-100', 8), c('Υποκατάστημα', 'A-100', 1), c('Κεντρική', 'ΑΓΝΩΣΤΟ', 1)], book,
    );
    const t = reconcileTotals(lines);
    expect(t).toMatchObject({ shortage: 1, surplus: 1, uncounted: 1, unknown: 1, counted: 3 });
    expect(t.shortageValue).toBe(-10);
    expect(t.surplusValue).toBe(20);
    expect(t.netValue).toBe(10);
  });

  it('στο παραστατικό πάνε μόνο όσα μετρήθηκαν και αναγνωρίζονται', () => {
    const lines = reconcile(
      [c('Κεντρική', 'A-100', 8), c('Κεντρική', 'ΑΓΝΩΣΤΟ', 1)], book,
    );
    const p = postableLines(lines);
    expect(p.map((l) => l.code)).toEqual(['A-100']);
    // Το B-200 δεν μετρήθηκε και το ΑΓΝΩΣΤΟ δεν έχει είδος: κανένα από τα δύο δεν κινεί απόθεμα.
    expect(p.every((l) => l.mtrl != null && l.whouseId != null && l.counted != null)).toBe(true);
  });

  it('γραμμές χωρίς κωδικό αγνοούνται', () => {
    const lines = reconcile([c('Κεντρική', '   ', 5), c('Κεντρική', 'A-100', 10)], book);
    expect(lines.filter((l) => l.status === 'unknown')).toHaveLength(0);
  });
});
