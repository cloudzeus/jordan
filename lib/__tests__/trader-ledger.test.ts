import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('@/lib/softone', () => ({ softoneGetTable: vi.fn(), s1DateOrNull: vi.fn(), sosourceLabel: (n: number) => String(n) }));

import { ageLedger, type LedgerSide, type TraderDoc } from '../trader-activity';
import { ledgerEffect } from '../trader-activity';

// Οι πραγματικές σειρές της εγκατάστασης (SoftoneDocSeries / PurchaseDocType).
describe('ledgerEffect — επιβάρυνση ή εξόφληση', () => {
  it.each([
    [1351, 'Τιμολόγιο', 'invoice', 'charge'],
    [1351, 'Πιστωτικό Τιμολόγιο', 'credit', 'settle'],
    [1351, 'Παραγγελία', 'order', null],
    [1351, 'Προσφορά', 'quote', null],
    [1251, 'Τιμολόγιο Αγοράς', 'invoice', 'charge'],
    [1251, 'Δελτίο Παραλαβής', 'movement', null],
    [1413, 'Έμβασμα από πελάτη', null, 'settle'],
    [1413, 'Έμβασμα σε πελάτη - Επιστροφή', null, 'charge'],
    [1412, 'Έμβασμα σε προμηθευτή', null, 'settle'],
    [1381, 'Απόδειξη Είσπραξης', null, 'settle'],
    [1381, 'Επιστροφή Είσπραξης', null, 'charge'],
    [1281, 'Απόδειξη Πληρωμής', null, 'settle'],
    [1253, 'Χρέωση Έναρξης', null, 'D'],
    [1253, 'Πίστωση Έναρξης', null, 'C'],
    [1253, 'Τιμολόγιο Δαπανών / Ημεδαπής - Υπόχρεων οντοτήτων', null, 'charge'],
    [1253, 'Πιστωτικό Τιμολόγιο Δαπανών / Ημεδαπής - Υπόχρεων οντοτήτων', null, 'settle'],
  ] as const)('%i %s → %s', (src, name, kind, expected) => {
    expect(ledgerEffect(src, name, kind)).toBe(expected);
  });
});

/* ───────────────── Ενηλικίωση υπολοίπου (FIFO) ───────────────── */

const TODAY = new Date('2026-12-15T00:00:00Z');

/** Κίνηση καρτέλας — μόνο τα πεδία που διαβάζει η ageLedger. */
const mv = (date: string, side: LedgerSide, amount: number): TraderDoc => ({
  findoc: 0, fincode: date, date: `${date}T00:00:00.000Z`, sosource: 1351, family: '', series: '', seriesName: null,
  kind: 'other', kindLabel: '', amount, side, balance: null, open: 0, project: null, prjc: null, viaRemittance: false,
});

describe('ageLedger — ποια τιμολόγια μένουν ανοιχτά', () => {
  it('η είσπραξη σβήνει πρώτα τα παλαιότερα τιμολόγια', () => {
    const ledger = [mv('2026-01-01', 'D', 1000), mv('2026-06-01', 'D', 500), mv('2026-11-15', 'C', 1200)];
    const a = ageLedger(ledger, 'D', TODAY);
    expect(a.open).toBe(300);
    expect(a.unapplied).toBe(0);
    expect(ledger[0].open).toBe(0);
    expect(ledger[1].open).toBe(300);
    expect(a.buckets.find((b) => b.from === 91)).toMatchObject({ amount: 300, docs: 1 });
    expect(a.overdue).toBe(300);
    expect(a.oldestDays).toBe(197);
  });

  it('προκαταβολή πριν από το τιμολόγιο δεν αφήνει ανοιχτό ποσό', () => {
    const a = ageLedger([mv('2026-12-01', 'C', 500), mv('2026-12-10', 'D', 200)], 'D', TODAY);
    expect(a.open).toBe(0);
    expect(a.unapplied).toBe(300);
  });

  it('κατατάσσει στη σωστή ζώνη ημερών και δεν μετρά ληξιπρόθεσμο το πρόσφατο', () => {
    const a = ageLedger([mv('2026-12-01', 'D', 100), mv('2026-10-31', 'D', 200)], 'D', TODAY);
    expect(a.buckets.find((b) => b.from === 0)).toMatchObject({ amount: 100, docs: 1 });
    expect(a.buckets.find((b) => b.from === 31)).toMatchObject({ amount: 200, docs: 1 });
    expect(a.overdue).toBe(200);
  });

  it('στον προμηθευτή χρεώνει η πίστωση', () => {
    const a = ageLedger([mv('2026-06-01', 'C', 800), mv('2026-07-01', 'D', 300)], 'C', TODAY);
    expect(a.open).toBe(500);
    expect(a.unapplied).toBe(0);
  });
});
