// lib/doc-register-core.ts — ΚΑΘΑΡΟ (χωρίς βάση / SoftOne): τύποι και ομαδοποίηση των
// καταχωρίσεων, ώστε να τα διαβάζει και ο client (components/admin/doc-register-tabs.tsx).
//
// ΟΙ ΟΜΑΔΕΣ ΔΕΝ ΕΙΝΑΙ ΟΙ ΕΝΟΤΗΤΕΣ ΕΝΑ ΠΡΟΣ ΕΝΑ: η εγκατάσταση δεν έχει ξεχωριστή ενότητα εξόδων
// (1261) — τα έξοδα καταχωρούνται μέσα στις Αγορές, σε σειρές λήψης υπηρεσιών, και σαν λοιπές
// χρεοπιστώσεις προμηθευτών (1253). Γι' αυτό το «Έξοδα» βγαίνει από τον ΤΥΠΟ της σειράς, όχι μόνο
// από το SOSOURCE.

export const DOC_GROUPS = ['purchases', 'sales', 'expenses', 'all'] as const;
export type DocGroup = (typeof DOC_GROUPS)[number];

export const DOC_GROUP_LABEL: Record<DocGroup, string> = {
  purchases: 'Αγορές',
  sales: 'Πωλήσεις',
  expenses: 'Έξοδα',
  all: 'Όλα',
};

/** Πόσα παραστατικά το πολύ φορτώνει η σελίδα (τα πιο πρόσφατα κατά ημερομηνία καταχώρισης). */
export const DOC_LIMIT = 3000;

export const PURCHASES = 1251;
const SALES = new Set([1351, 1352, 1361]);
/** Ενότητες που είναι εξ ορισμού έξοδα/χρεοπιστώσεις προμηθευτών & πιστωτών. */
const EXPENSE_SOURCES = new Set([1253, 1261, 1653]);
/** Σειρά αγορών που είναι έξοδο, όχι εμπόρευμα: «Τιμολόγιο Λήψης Υπηρεσιών», «Απόδειξη Παροχής…». */
const SERVICE_SECTION = /υπηρεσ/i;

export type DocRegisterRow = {
  findoc: number;
  fincode: string;
  trnDate: string | null;
  sosource: number;
  module: string;
  series: string;
  seriesName: string | null;
  trdrName: string | null;
  projectName: string | null;
  net: number;
  vat: number;
  total: number;
  isCancel: boolean;
  /** Ώρα καταχώρισης στο SoftOne (INSDATE). */
  insAt: string | null;
  /** Ο καταχωρητής· `null` όταν το SoftOne δεν έδωσε χρήστη (π.χ. εγγραφή πριν τον καθρέφτη). */
  insUser: string | null;
  /** Ποιος το άλλαξε τελευταίος, μόνο όταν είναι άλλος από τον καταχωρητή. */
  updUser: string | null;
  group: Exclude<DocGroup, 'all'> | 'other';
};

export type DocRegister = {
  rows: DocRegisterRow[];
  /** `true` όταν κόπηκαν εγγραφές στο `DOC_LIMIT`. */
  truncated: boolean;
  /** Πόσα παραστατικά δεν έχουν καταχωρητή (ο καθρέφτης δεν τα έχει ξανακατεβάσει ακόμη). */
  missingUser: number;
};

/** Σε ποια ομάδα ανήκει το παραστατικό. */
export function groupOf(sosource: number, section: string | null | undefined): Exclude<DocGroup, 'all'> | 'other' {
  if (EXPENSE_SOURCES.has(sosource)) return 'expenses';
  if (sosource === PURCHASES) return SERVICE_SECTION.test(section ?? '') ? 'expenses' : 'purchases';
  if (SALES.has(sosource)) return 'sales';
  return 'other';
}
