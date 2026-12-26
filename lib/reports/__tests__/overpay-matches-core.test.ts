import { describe, it, expect } from 'vitest';
import { findSuspectPairs, nameWords, stem, type MatchDoc, type MatchParty } from '../overpay-matches-core';

const party = (trdr: number, name: string, charged: number, paid: number): MatchParty => ({ trdr, name, charged, paid });
const doc = (fincode: string, date: string, total: number, trdr: number, retail = false): MatchDoc =>
  ({ fincode, date, total, trdr, retail });

describe('ονόματα', () => {
  it('πετά τις νομικές μορφές και κρατά τα ονόματα', () => {
    expect(nameWords('ΜΠΙΣΤΡΟ ΠΑΡΟΧΕΣ ΥΠΗΡΕΣΙΩΝ ΕΣΤΙΑΣΗΣ ΜΟΝΟΠΡΟΣΩΠΗ Ι Κ Ε')).toEqual(['ΜΠΙΣΤΡΟ']);
  });

  it('ΛΑΖΑΡΟΣ και ΛΑΖΑΡΟΥ είναι το ίδιο όνομα', () => {
    expect(stem('ΛΑΖΑΡΟΣ')).toBe(stem('ΛΑΖΑΡΟΥ'));
  });

  it('τα βαφτιστικά δεν μετράνε — αλλιώς κάθε ΕΛΕΝΗ ζευγαρώνει με κάθε άλλη', () => {
    expect(nameWords('ΑΦΕΝΤΑΚΗ ΕΛΕΝΗ ΧΑΡΙΛΑΟΣ')).toEqual(['ΑΦΕΝΤΑΚΗ']);
    expect(nameWords('ΚΟΥΤΟΥΖΗ ΑΝΝΑ ΕΛΕΝΗ')).toEqual(['ΚΟΥΤΟΥΖΗ']);
  });
});

describe('μήπως είναι ο ίδιος;', () => {
  it('ίδιο ποσό και κοντινή ημερομηνία σε απόδειξη λιανικής άλλου ονόματος', () => {
    const pairs = findSuspectPairs({
      parties: [party(1, 'ΠΑΠΑΔΟΠΟΥΛΟΣ ΚΩΣΤΑΣ', 0, 3000), party(2, 'ΑΛΦΑ ΙΚΕ', 3000, 0)],
      payments: new Map([[1, [{ findoc: 10, fincode: 'ΧΑΕ001', date: '2026-05-10', value: 3000 }]]]),
      docs: [doc('ΑΛΠ001', '2026-05-12', 3000, 2, true)],
    });
    expect(pairs).toHaveLength(1);
    expect(pairs[0].holder.name).toBe('ΑΛΦΑ ΙΚΕ');
    expect(pairs[0].evidence[0]).toMatchObject({ kind: 'amount', days: 2, retail: true });
    // Λιανική + ίδια μέρα + ο άλλος χρωστά: ισχυρή ένδειξη.
    expect(pairs[0].score).toBeGreaterThanOrEqual(70);
  });

  it('μακρινή ημερομηνία δεν μετράει', () => {
    const pairs = findSuspectPairs({
      parties: [party(1, 'Α', 0, 3000), party(2, 'Β', 3000, 0)],
      payments: new Map([[1, [{ findoc: 10, fincode: 'ΧΑΕ001', date: '2026-01-10', value: 3000 }]]]),
      docs: [doc('ΤΙΜ001', '2026-09-01', 3000, 2)],
    });
    // Μένει μόνο η ένδειξη «ίσο περίσσευμα με έλλειμμα», όχι το ποσό-ημερομηνία.
    expect(pairs[0]?.evidence.map((e) => e.kind)).toEqual(['balance']);
  });

  it('το περίσσευμα του ενός ίσο με το έλλειμμα του άλλου', () => {
    const pairs = findSuspectPairs({
      parties: [party(1, 'ΛΑΖΑΡΟΥ ΧΡΙΣΤΙΝΑ Ο Ε', 0, 17_673), party(2, 'ΛΑΖΑΡΟΣ ΣΩΤΗΡΙΟΣ', 17_673, 0)],
      payments: new Map(),
      docs: [],
    });
    expect(pairs[0].evidence.map((e) => e.kind).sort()).toEqual(['balance', 'name']);
  });

  it('σκέτο κοινό όνομα χωρίς τίποτε άλλο δεν βγαίνει', () => {
    const pairs = findSuspectPairs({
      parties: [party(1, 'ΠΑΠΠΑ ΝΙΚΟΣ', 0, 500), party(2, 'ΠΑΠΠΑΣ ΜΑΡΙΑ', 500, 500)],
      payments: new Map(),
      docs: [],
    });
    expect(pairs).toHaveLength(0);
  });

  it('ο ίδιος ο πελάτης δεν ζευγαρώνει με τον εαυτό του', () => {
    const pairs = findSuspectPairs({
      parties: [party(1, 'Α', 0, 1000)],
      payments: new Map([[1, [{ findoc: 1, fincode: 'ΧΑΕ1', date: '2026-01-01', value: 1000 }]]]),
      docs: [doc('ΑΛΠ1', '2026-01-01', 1000, 1, true)],
    });
    expect(pairs).toHaveLength(0);
  });
});
