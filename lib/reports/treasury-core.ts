/** «Ταμειακά»: τύποι και σύνολα για τράπεζες, καταθέσεις και αναλήψεις. Καθαρό module. */

export type CashMove = {
  findoc: number;
  fincode: string;
  date: string | null;
  /** Θετικό = μπήκαν χρήματα, αρνητικό = βγήκαν. */
  value: number;
  /** Ο πελάτης ή ο προμηθευτής της κίνησης. */
  party: string | null;
  seriesName: string | null;
};

export type CashAccount = {
  trdr: number;
  code: string;
  name: string;
  /** Τράπεζα, ταμείο ή κάρτα — από το όνομα του λογαριασμού. */
  sort: 'bank' | 'cash' | 'card';
  /** Το υπόλοιπο που υπήρχε πριν αρχίσει η επιλεγμένη χρήση (0 όταν βλέπουμε όλες). */
  opening: number;
  deposits: number;
  withdrawals: number;
  /** Άνοιγμα + καταθέσεις − αναλήψεις: τι πρέπει να έχει ο λογαριασμός στο τέλος της περιόδου. */
  balance: number;
  moves: number;
  lastMove: string | null;
};

export type CashMonth = { month: string; deposits: number; withdrawals: number; net: number };

export type TreasuryTotals = {
  accounts: number;
  opening: number;
  deposits: number;
  withdrawals: number;
  balance: number;
};

export type TreasuryReport = {
  accounts: CashAccount[];
  /** Οι τελευταίοι μήνες, παλαιότερος πρώτος. */
  months: CashMonth[];
  /** Οι τελευταίες κινήσεις, νεότερη πρώτη. */
  recent: (CashMove & { account: string })[];
  totals: TreasuryTotals;
  /** Τα έτη με κίνηση, νεότερο πρώτο, για το φίλτρο χρήσης. */
  years: number[];
  /** Η επιλεγμένη χρήση, ή null για όλες. */
  year: number | null;
  /** Η πρώτη κίνηση που υπάρχει: ο καθρέφτης κατεβάζει όλες τις χρήσεις, από την αρχή. */
  since: string | null;
  asOf: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Τράπεζα, ταμείο ή κάρτα — για να μη διαβάζεται το μετρητό σαν τραπεζικό υπόλοιπο. */
export function accountSort(name: string): CashAccount['sort'] {
  const s = name.toLocaleLowerCase('el');
  if (/κάρτα|καρτα|card|visa|master/.test(s)) return 'card';
  if (/ταμεί|ταμει|μετρητ|cash/.test(s)) return 'cash';
  return 'bank';
}

export const SORT_LABEL: Record<CashAccount['sort'], string> = {
  bank: 'Τράπεζα',
  cash: 'Ταμείο',
  card: 'Κάρτα',
};

/**
 * «Επιστροφή»: τα χρήματα πάνε ανάποδα από ό,τι λέει η πηγή του παραστατικού. Μια επιστροφή σε
 * πελάτη καταχωρείται σαν είσπραξη (1413), αλλά τα λεφτά ΒΓΑΙΝΟΥΝ από τον λογαριασμό.
 */
export function isRefundSeries(seriesName: string | null | undefined): boolean {
  return /επιστροφ/.test((seriesName ?? '').toLocaleLowerCase('el'));
}

export function treasuryTotals(accounts: CashAccount[]): TreasuryTotals {
  return {
    accounts: accounts.length,
    opening: r2(accounts.reduce((t, a) => t + a.opening, 0)),
    deposits: r2(accounts.reduce((t, a) => t + a.deposits, 0)),
    withdrawals: r2(accounts.reduce((t, a) => t + a.withdrawals, 0)),
    balance: r2(accounts.reduce((t, a) => t + a.balance, 0)),
  };
}
