import { describe, it, expect } from 'vitest';
import { ageOpenDocs, balanceTotals, type BalanceRow } from '../balances-core';

const today = new Date('2026-12-26T12:00:00Z');

describe('παλαίωση', () => {
  it('οι πληρωμές σβήνουν πρώτα τα παλαιότερα παραστατικά', () => {
    const a = ageOpenDocs(
      [
        { fincode: 'Τ1', date: '2026-06-01', value: 1000 },
        { fincode: 'Τ2', date: '2026-12-10', value: 500 },
      ],
      1000,
      today,
    );
    // Το παλιό εξοφλήθηκε· μένει μόνο το φρέσκο.
    expect(a.oldest).toBe('2026-12-10');
    expect(a.buckets).toEqual([500, 0, 0, 0]);
  });

  it('τα πιστωτικά μετράνε σαν πληρωμή — αλλιώς τα κουτάκια ξεπερνούν το υπόλοιπο', () => {
    const a = ageOpenDocs(
      [
        { fincode: 'Τ1', date: '2026-01-10', value: 1000 },
        { fincode: 'Π1', date: '2026-02-10', value: -300 },
      ],
      0,
      today,
    );
    expect(a.buckets.reduce((t, b) => t + b, 0)).toBe(700);
  });

  it('κάθε ανοιχτό ποσό πέφτει στο σωστό κουτάκι', () => {
    const a = ageOpenDocs(
      [
        { fincode: 'Α', date: '2026-12-20', value: 10 },
        { fincode: 'Β', date: '2026-11-20', value: 20 },
        { fincode: 'Γ', date: '2026-10-20', value: 30 },
        { fincode: 'Δ', date: '2026-01-20', value: 40 },
      ],
      0,
      today,
    );
    expect(a.buckets).toEqual([10, 20, 30, 40]);
    expect(a.ageDays).toBeGreaterThan(300);
  });

  it('χωρίς ανοιχτό παραστατικό δεν υπάρχει ηλικία', () => {
    const a = ageOpenDocs([{ fincode: 'Α', date: '2026-01-01', value: 100 }], 100, today);
    expect(a.oldest).toBeNull();
    expect(a.ageDays).toBe(0);
  });
});

describe('σύνολα', () => {
  const row = (balance: number, ageDays: number): BalanceRow => ({
    trdr: 1, code: 'Π1', name: 'Α', charged: balance, paid: 0, balance, oldest: null, ageDays,
    buckets: [0, 0, 0, balance], docs: 1, lastDoc: null, lastPayment: null,
  });

  it('ληξιπρόθεσμο μετράει μόνο ό,τι περνά τις 60 ημέρες', () => {
    const t = balanceTotals([row(100, 30), row(200, 90)]);
    expect(t.balance).toBe(300);
    expect(t.overdue).toBe(200);
  });
});
