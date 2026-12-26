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
  deposits: number;
  withdrawals: number;
  /** Καταθέσεις − αναλήψεις, από τις κινήσεις του καθρέφτη. */
  balance: number;
  moves: number;
  lastMove: string | null;
};

export type CashMonth = { month: string; deposits: number; withdrawals: number; net: number };

export type TreasuryTotals = {
  accounts: number;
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

export function treasuryTotals(accounts: CashAccount[]): TreasuryTotals {
  return {
    accounts: accounts.length,
    deposits: r2(accounts.reduce((t, a) => t + a.deposits, 0)),
    withdrawals: r2(accounts.reduce((t, a) => t + a.withdrawals, 0)),
    balance: r2(accounts.reduce((t, a) => t + a.balance, 0)),
  };
}
