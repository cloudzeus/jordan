/** Τύποι και σύνολα για «πλήρωσαν παραπάνω» — καθαροί, χωρίς βάση. */
import type { SuspectPair } from './overpay-matches-core';

export type { SuspectPair } from './overpay-matches-core';

export type OverpayProject = {
  prjc: number | null;
  label: string;
  charged: number;
  paid: number;
  diff: number;
};

export type OverpayRow = {
  trdr: number;
  name: string;
  /** Τιμολόγια μείον πιστωτικά. */
  charged: number;
  paid: number;
  /** Θετικό = πλήρωσε παραπάνω απ’ όσα του κόψαμε. */
  diff: number;
  /** Εισπράξεις χωρίς έργο και χωρίς δική μας αντιστοίχιση. */
  unassigned: number;
  lastPayment: string | null;
  projects: OverpayProject[];
};

export type OverpayTotals = {
  customers: number;
  charged: number;
  paid: number;
  diff: number;
  unassigned: number;
};

export type OverpaymentsReport = {
  /** Υποθέσεις «μήπως πληρώθηκε στο ένα όνομα και τιμολογήθηκε στο άλλο;». */
  suspects: SuspectPair[];
  /** Όσοι πλήρωσαν παραπάνω, από τη μεγαλύτερη διαφορά. */
  rows: OverpayRow[];
  /** Έργα με παραπάνω εισπράξεις απ’ ό,τι τιμολογήθηκε, ανεξάρτητα από τον πελάτη. */
  projects: (OverpayProject & { customer: string })[];
  totals: OverpayTotals;
  /** Όλοι οι πελάτες με κίνηση — για να ξέρει ο χρήστης τι ποσοστό κοιτάει. */
  customersWithMoves: number;
  asOf: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function overpayTotals(rows: OverpayRow[]): OverpayTotals {
  return {
    customers: rows.length,
    charged: r2(rows.reduce((t, r) => t + r.charged, 0)),
    paid: r2(rows.reduce((t, r) => t + r.paid, 0)),
    diff: r2(rows.reduce((t, r) => t + r.diff, 0)),
    unassigned: r2(rows.reduce((t, r) => t + r.unassigned, 0)),
  };
}
