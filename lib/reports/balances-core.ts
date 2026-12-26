/** «Τι μας χρωστάνε / τι χρωστάμε» — τύποι, παλαίωση και σύνολα. Καθαρό module, χωρίς βάση. */

export type BalanceDoc = { fincode: string; date: string | null; value: number };

export type BalanceRow = {
  trdr: number;
  code: string;
  name: string;
  /** Τι τιμολογήθηκε (τιμολόγια μείον πιστωτικά). */
  charged: number;
  /** Τι πληρώθηκε. */
  paid: number;
  /** Θετικό = ανοιχτό υπόλοιπο. */
  balance: number;
  /** Ημερομηνία του παλαιότερου ανοιχτού παραστατικού. */
  oldest: string | null;
  /** Μέρες από το παλαιότερο ανοιχτό. */
  ageDays: number;
  /** Ανοιχτό ποσό ανά ηλικία: έως 30, 31–60, 61–90, πάνω από 90 ημέρες. */
  buckets: [number, number, number, number];
  docs: number;
  lastDoc: string | null;
  lastPayment: string | null;
};

export type BalanceTotals = {
  parties: number;
  charged: number;
  paid: number;
  balance: number;
  buckets: [number, number, number, number];
  overdue: number;
};

export const BUCKET_LABEL = ['έως 30 ημ.', '31–60 ημ.', '61–90 ημ.', 'πάνω από 90 ημ.'] as const;
/** Πάνω από αυτό το όριο η οφειλή θεωρείται ληξιπρόθεσμη. */
export const OVERDUE_DAYS = 60;

export type BalancesReport = {
  /** Πελάτες που μας χρωστάνε. */
  customers: BalanceRow[];
  /** Προμηθευτές που χρωστάμε. */
  suppliers: BalanceRow[];
  customerTotals: BalanceTotals;
  supplierTotals: BalanceTotals;
  /** Όσοι έχουν προκαταβολή αντί για οφειλή — το ανάποδο υπόλοιπο. */
  customerCredit: number;
  supplierCredit: number;
  /** Το πρώτο παραστατικό που υπάρχει: ο καθρέφτης έχει όλες τις χρήσεις. */
  since: string | null;
  /** Τα έτη με παραστατικά, νεότερο πρώτο, για το φίλτρο χρήσης. */
  years: number[];
  /** Η επιλεγμένη χρήση, ή null για όλες. */
  year: number | null;
  /** Η ημερομηνία στην οποία ισχύουν τα υπόλοιπα: σήμερα, ή το κλείσιμο της χρήσης. */
  asAt: string;
  asOf: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Παλαίωση με FIFO: οι πληρωμές σβήνουν τα ΠΑΛΑΙΟΤΕΡΑ παραστατικά πρώτα — έτσι δουλεύει κάθε
 * λογιστήριο όταν δεν υπάρχει ρητή εξόφληση ανά παραστατικό.
 */
export function ageOpenDocs(
  docs: BalanceDoc[],
  paid: number,
  today: Date = new Date(),
): Pick<BalanceRow, 'oldest' | 'ageDays' | 'buckets'> {
  const sorted = [...docs].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  /*
   * Τα πιστωτικά σβήνουν οφειλή όπως και το χρήμα· αν τα αγνοήσουμε, τα κουτάκια της παλαίωσης
   * δείχνουν περισσότερα από το ίδιο το υπόλοιπο.
   */
  const credits = sorted.reduce((t, d) => t + (d.value < 0 ? -d.value : 0), 0);
  let left = paid + credits;
  const buckets: [number, number, number, number] = [0, 0, 0, 0];
  let oldest: string | null = null;
  for (const d of sorted) {
    if (d.value <= 0) continue;
    const open = d.value - Math.min(left, d.value);
    left = Math.max(0, left - d.value);
    if (open <= 0.01) continue;
    if (oldest == null) oldest = d.date;
    const days = d.date ? Math.floor((today.getTime() - Date.parse(d.date)) / 86_400_000) : 0;
    const i = days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3;
    buckets[i] = r2(buckets[i] + open);
  }
  const ageDays = oldest ? Math.max(0, Math.floor((today.getTime() - Date.parse(oldest)) / 86_400_000)) : 0;
  return { oldest, ageDays, buckets };
}

export function balanceTotals(rows: BalanceRow[]): BalanceTotals {
  const buckets: [number, number, number, number] = [0, 0, 0, 0];
  for (const r of rows) for (let i = 0; i < 4; i++) buckets[i] += r.buckets[i];
  return {
    parties: rows.length,
    charged: r2(rows.reduce((t, r) => t + r.charged, 0)),
    paid: r2(rows.reduce((t, r) => t + r.paid, 0)),
    balance: r2(rows.reduce((t, r) => t + r.balance, 0)),
    buckets: buckets.map(r2) as [number, number, number, number],
    overdue: r2(rows.filter((r) => r.ageDays > OVERDUE_DAYS).reduce((t, r) => t + r.balance, 0)),
  };
}
