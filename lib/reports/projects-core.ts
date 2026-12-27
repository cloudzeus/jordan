/**
 * «Καρτέλα έργου»: τι μπήκε και τι βγήκε σε κάθε έργο, και αν βγάζει κέρδος. Καθαρό module.
 *
 * ΚΑΘΑΡΗ ή ΜΙΚΤΗ ΑΞΙΑ. Το περιθώριο μετριέται σε ΚΑΘΑΡΕΣ αξίες (ο ΦΠΑ δεν είναι ούτε έσοδο ούτε
 * κόστος — τον εισπράττουμε για το κράτος). Η ταμειακή εικόνα μετριέται σε ΜΙΚΤΕΣ: ο πελάτης
 * πληρώνει το συνολικό ποσό του τιμολογίου, όχι την καθαρή αξία. Γι' αυτό υπάρχουν και τα δύο.
 */

export type ProjectRow = {
  prjc: number;
  code: string;
  name: string;
  customer: string | null;
  isActive: boolean;
  /** Ημερομηνία λήξης από το SoftOne· «κλειστό» έργο με εκκρεμότητες είναι καμπανάκι. */
  closeDate: string | null;
  /** Καθαρές αξίες — για το περιθώριο. */
  quoted: number;
  ordered: number;
  revenue: number;
  purchases: number;
  expenses: number;
  cost: number;
  margin: number;
  /** Περιθώριο ως ποσοστό του εσόδου· null όταν δεν υπάρχει έσοδο για να διαιρεθεί. */
  marginPct: number | null;
  /** Μικτές αξίες — για το ταμείο. */
  charged: number;
  received: number;
  payments: number;
  /** Χρεώθηκε μείον εισπράχθηκε: θετικό = μας χρωστάει, αρνητικό = προκαταβολή. */
  customerBalance: number;
  docs: number;
  firstDate: string | null;
  lastDate: string | null;
};

export type ProjectTotals = {
  projects: number;
  quoted: number;
  ordered: number;
  revenue: number;
  purchases: number;
  expenses: number;
  cost: number;
  margin: number;
  marginPct: number | null;
  charged: number;
  received: number;
  payments: number;
  customerBalance: number;
};

/** Ό,τι δεν φορτώθηκε σε έργο — η διαρροή που πρέπει να μηδενίσει. */
export type ProjectLeak = {
  revenue: number;
  purchases: number;
  expenses: number;
  received: number;
  payments: number;
  docs: number;
};

export type ProjectsReport = {
  rows: ProjectRow[];
  totals: ProjectTotals;
  leak: ProjectLeak;
  /** Τα έτη με κίνηση, νεότερο πρώτο. */
  years: number[];
  year: number | null;
  /** Πόσα έργα δεν έχουν ούτε μία δαπάνη — όσο μένει ψηλό, το κόστος είναι ελλιπές. */
  withoutExpenses: number;
  asOf: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Πάνω από αυτό το ποσό το ανοιχτό υπόλοιπο αξίζει να το δει άνθρωπος. */
export const OPEN_BALANCE_ALERT = 500;

/**
 * Περιθώριο σε ποσοστό. Χωρίς έσοδο δεν υπάρχει ποσοστό — επιστρέφει null αντί για «−100%» ή
 * διαίρεση με το μηδέν, γιατί «κόστος χωρίς έσοδο» είναι άλλο πρόβλημα και το λέει η σημαία.
 */
export function marginPct(revenue: number, margin: number): number | null {
  if (Math.abs(revenue) < 0.005) return null;
  return Math.round((margin / revenue) * 1000) / 10;
}

/** Τι φωνάζει σε αυτό το έργο, με απλά ελληνικά. Κενό = όλα καλά. */
export function projectFlags(row: Pick<ProjectRow,
  'revenue' | 'cost' | 'margin' | 'customerBalance' | 'closeDate' | 'expenses'>): string[] {
  const out: string[] = [];
  if (row.cost > 0.005 && Math.abs(row.revenue) < 0.005) out.push('Κόστος χωρίς τιμολόγηση');
  if (row.revenue > 0.005 && row.margin < -0.005) out.push('Ζημιογόνο έργο');
  if (row.customerBalance > OPEN_BALANCE_ALERT) out.push('Τιμολογήθηκε, δεν εισπράχθηκε');
  if (row.customerBalance < -OPEN_BALANCE_ALERT) out.push('Προκαταβολή χωρίς τιμολόγιο');
  if (row.closeDate && (Math.abs(row.customerBalance) > OPEN_BALANCE_ALERT || out.length > 0)) {
    out.push('Κλειστό με εκκρεμότητα');
  }
  return out;
}

export function projectTotals(rows: ProjectRow[]): ProjectTotals {
  const sum = (pick: (r: ProjectRow) => number) => r2(rows.reduce((t, r) => t + pick(r), 0));
  const revenue = sum((r) => r.revenue);
  const cost = sum((r) => r.cost);
  const margin = r2(revenue - cost);
  return {
    projects: rows.length,
    quoted: sum((r) => r.quoted),
    ordered: sum((r) => r.ordered),
    revenue,
    purchases: sum((r) => r.purchases),
    expenses: sum((r) => r.expenses),
    cost,
    margin,
    marginPct: marginPct(revenue, margin),
    charged: sum((r) => r.charged),
    received: sum((r) => r.received),
    payments: sum((r) => r.payments),
    customerBalance: sum((r) => r.customerBalance),
  };
}
