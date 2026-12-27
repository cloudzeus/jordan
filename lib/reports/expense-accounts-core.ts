// lib/reports/expense-accounts-core.ts — ΚΑΘΑΡΟ (χωρίς prisma / δίκτυο / server-only).
//
// Έξοδα ανά ΛΟΓΑΡΙΑΣΜΟ ΓΕΝΙΚΗΣ ΛΟΓΙΣΤΙΚΗΣ και ανά μήνα — η κατάσταση που μπαίνει δίπλα στο
// ισοζύγιο του λογιστή.
//
// ΓΙΑΤΙ ΟΜΑΔΟΠΟΙΟΥΜΕ ΚΑΤΑ `acnmsk` ΚΑΙ ΟΧΙ ΚΑΤΑ ΚΩΔΙΚΟ ΧΡΕΟΠΙΣΤΩΣΗΣ. Ο λογιστής δεν ξέρει τις
// χρεοπιστώσεις μας· ξέρει τους λογαριασμούς του. Κάθε χρεοπίστωση κουβαλάει στο `ACNMSK` τον
// λογαριασμό στον οποίο γράφεται, και ΔΕΝ είναι πάντα ίδιος με τον κωδικό της: η «60.03.00.0003
// Έξοδα Ψυχαγωγίας Προσωπικού» γράφεται στο **60.03.05.0000**. Δύο χρεοπιστώσεις μπορούν να
// γράφουν στον ίδιο λογαριασμό — γι' αυτό η γραμμή κρατά ΛΙΣΤΑ κωδικών.
//
// ΤΙ ΔΕΝ ΜΕΤΡΑΕΙ ΕΔΩ. Η «ανάλυση εξόδων» του SoftOne (EXPANAL → `SoftoneExpense`: παρακρατήσεις,
// χαρτόσημα) ΔΕΝ έχει πεδίο λογαριασμού στο μητρώο της, άρα δεν μπορεί να συμφωνήσει με ισοζύγιο.
// Μένει έξω επίτηδες, και η οθόνη το λέει, αντί να εμφανίζει σύνολα που δεν δένουν πουθενά.

/** Λογαριασμοί που ΔΕΝ είναι δαπάνη: ανοίγματα, φόροι υπό απόδοση, αποτελέσματα. */
const TECHNICAL_GROUPS = new Set(['54', '58', '89', '90']);

export const GROUP_LABELS: Record<string, string> = {
  '60': 'Αμοιβές και έξοδα προσωπικού',
  '61': 'Αμοιβές και έξοδα τρίτων',
  '62': 'Παροχές τρίτων',
  '63': 'Φόροι και τέλη',
  '64': 'Διάφορα έξοδα',
  '65': 'Τόκοι και συναφή έξοδα',
  '66': 'Αποσβέσεις',
  '68': 'Προβλέψεις',
  '54': 'Υποχρεώσεις από φόρους',
  '58': 'Επιχορηγήσεις',
  '71': 'Έσοδα υπηρεσιών',
  '72': 'Έσοδα κεφαλαίων',
  '74': 'Έσοδα συμμετοχών',
  '89': 'Ισολογισμός ανοίγματος',
  '90': 'Λογαριασμοί τάξεως',
};

export interface ExpenseLine {
  /** Λογαριασμός γενικής λογιστικής (`SoftoneLineItem.acnmsk`). Κενός όταν το SoftOne δεν τον έχει. */
  account: string | null;
  /** Κωδικός της χρεοπίστωσης, για να φαίνεται από πού ήρθε. */
  code: string;
  name: string;
  /** 1–12· η γραμμή αγνοείται όταν το παραστατικό δεν έχει ημερομηνία. */
  month: number;
  net: number;
  vat: number;
  findoc: number;
}

export interface ExpenseAccountRow {
  account: string;
  name: string;
  group: string;
  groupLabel: string;
  /** Οι χρεοπιστώσεις που γράφουν σε αυτόν τον λογαριασμό. */
  codes: string[];
  /** 12 θέσεις, Ιανουάριος → Δεκέμβριος, καθαρή αξία. */
  months: number[];
  net: number;
  vat: number;
  docs: number;
  /** `false` για ανοίγματα, φόρους υπό απόδοση και λογαριασμούς τάξεως. */
  isExpense: boolean;
}

export interface ExpenseTotals {
  accounts: number;
  months: number[];
  net: number;
  vat: number;
  docs: number;
  /** Μόνο οι πραγματικές δαπάνες — το νούμερο που συγκρίνεται με το ισοζύγιο ομάδας 6. */
  expenseNet: number;
}

/** Τα δύο πρώτα ψηφία του λογαριασμού· `'—'` όταν δεν είναι αριθμητικός. */
export function accountGroup(account: string): string {
  return /^\d\d/.test(account) ? account.slice(0, 2) : '—';
}

export function groupLabel(group: string): string {
  return GROUP_LABELS[group] ?? 'Λοιποί λογαριασμοί';
}

/** Δαπάνη είναι η ομάδα 6· τα ανοίγματα και οι φόροι υπό απόδοση δεν είναι. */
export function isExpenseAccount(account: string): boolean {
  const g = accountGroup(account);
  return g.startsWith('6') && !TECHNICAL_GROUPS.has(g);
}

export const NO_ACCOUNT = 'ΧΩΡΙΣ ΛΟΓΑΡΙΑΣΜΟ';

/**
 * Συγκεντρώνει τις γραμμές σε πίνακα λογαριασμός × μήνας.
 * Γραμμές χωρίς λογαριασμό μαζεύονται σε μία ψευδογραμμή, για να μη χαθούν σιωπηλά.
 */
export function buildAccountRows(lines: ExpenseLine[]): ExpenseAccountRow[] {
  const by = new Map<string, {
    name: string; codes: Set<string>; months: number[]; net: number; vat: number; docs: Set<number>;
  }>();

  for (const l of lines) {
    if (l.month < 1 || l.month > 12) continue;
    const key = l.account?.trim() || NO_ACCOUNT;
    let r = by.get(key);
    if (!r) {
      r = { name: l.name, codes: new Set(), months: Array(12).fill(0), net: 0, vat: 0, docs: new Set() };
      by.set(key, r);
    }
    r.codes.add(l.code);
    r.months[l.month - 1] += l.net;
    r.net += l.net;
    r.vat += l.vat;
    r.docs.add(l.findoc);
    // Όταν γράφουν πολλές χρεοπιστώσεις στον ίδιο λογαριασμό, κρατάμε το πρώτο όνομα
    // αλφαβητικά, ώστε η γραμμή να μην αλλάζει όνομα ανάλογα με τη σειρά ανάγνωσης.
    if (l.name.localeCompare(r.name, 'el') < 0) r.name = l.name;
  }

  return [...by.entries()]
    .map(([account, r]) => {
      const group = account === NO_ACCOUNT ? '—' : accountGroup(account);
      return {
        account,
        name: r.name,
        group,
        groupLabel: account === NO_ACCOUNT ? 'Χωρίς λογαριασμό' : groupLabel(group),
        codes: [...r.codes].sort(),
        months: r.months.map((v) => Math.round(v * 100) / 100),
        net: Math.round(r.net * 100) / 100,
        vat: Math.round(r.vat * 100) / 100,
        docs: r.docs.size,
        isExpense: account !== NO_ACCOUNT && isExpenseAccount(account),
      };
    })
    .sort((a, b) => a.account.localeCompare(b.account, 'el'));
}

export function expenseTotals(rows: ExpenseAccountRow[]): ExpenseTotals {
  const months = Array(12).fill(0);
  let net = 0, vat = 0, docs = 0, expenseNet = 0;
  for (const r of rows) {
    r.months.forEach((v, i) => { months[i] += v; });
    net += r.net;
    vat += r.vat;
    docs += r.docs;
    if (r.isExpense) expenseNet += r.net;
  }
  return {
    accounts: rows.length,
    months: months.map((v) => Math.round(v * 100) / 100),
    net: Math.round(net * 100) / 100,
    vat: Math.round(vat * 100) / 100,
    docs,
    expenseNet: Math.round(expenseNet * 100) / 100,
  };
}

export interface ExpenseAccountsReport {
  year: number | null;
  years: number[];
  rows: ExpenseAccountRow[];
  totals: ExpenseTotals;
  /** Χρεοπιστώσεις που δεν έχουν λογαριασμό ΓΛ στο SoftOne — δεν μπορούν να συμφωνήσουν. */
  withoutAccount: { code: string; name: string }[];
  /** Πόσες από τις ενεργές χρεοπιστώσεις δεν χρησιμοποιήθηκαν ποτέ στη χρήση. */
  unusedAccounts: number;
  activeLineItems: number;
  /** Πότε συγχρονίστηκε τελευταία ο καθρέφτης. */
  asOf: string | null;
}

export const MONTH_NAMES = [
  'Ιαν', 'Φεβ', 'Μάρ', 'Απρ', 'Μάι', 'Ιούν', 'Ιούλ', 'Αύγ', 'Σεπ', 'Οκτ', 'Νοέ', 'Δεκ',
] as const;
