// lib/reports/purchase-to-sales-core.ts — ΚΑΘΑΡΟ (χωρίς βάση / SoftOne): τύποι και κατάταξη της
// αναφοράς «Αγορές → Πωλήσεις», ώστε να τα διαβάζει και ο client.
//
// Η ερώτηση που απαντά η αναφορά: τι ΠΡΟΪΟΝΤΑ αγοράσαμε και τι από αυτά βγήκε σε πώληση — σε ποιον
// πελάτη και σε ποιο έργο. Το SoftOne ΔΕΝ συνδέει τιμολόγιο αγοράς με τιμολόγιο πώλησης
// (MTRLINES.FINDOCS δείχνει μετασχηματισμό μέσα στην ίδια ενότητα), οπότε η σύνδεση γίνεται στο
// ΕΙΔΟΣ: ποσότητα που αγοράστηκε έναντι ποσότητας που πουλήθηκε, στη βασική μονάδα (QTY1).

import type { PriceSource } from './pending-invoicing-core';
import type { ItemFamily } from './item-families-core';

/** Πόσο από το είδος έχει βγει σε πώληση. */
export type SoldState = 'full' | 'partial' | 'none';

export const SOLD_STATES = ['all', 'none', 'partial', 'full'] as const;
export type SoldFilter = (typeof SOLD_STATES)[number];

export const SOLD_STATE_LABEL: Record<SoldFilter, string> = {
  all: 'Όλα',
  none: 'Στο ράφι',
  partial: 'Μερικώς',
  full: 'Πουλήθηκαν',
};

export const SOLD_STATE_TONE: Record<SoldState, string> = {
  none: '#BE123C',
  partial: '#B45309',
  full: '#047857',
};

/** Ανοχή στη σύγκριση ποσοτήτων: στρογγυλοποιήσεις μονάδων δεν πρέπει να δείχνουν «μερικώς». */
const EPS = 0.001;

export function soldStateOf(purchasedQty: number, soldQty: number): SoldState {
  if (soldQty <= EPS) return 'none';
  if (soldQty >= purchasedQty - EPS) return 'full';
  return 'partial';
}

/** Μία γραμμή παραστατικού (αγοράς ή πώλησης) στο αναλυτικό άνοιγμα του είδους. */
export type ReportLine = {
  findoc: number;
  fincode: string;
  date: string | null;
  series: string;
  seriesName: string | null;
  /** Προμηθευτής στις αγορές, πελάτης στις πωλήσεις. */
  party: string | null;
  project: string | null;
  qty: number;
  value: number;
  /** Τιμολόγιο / πιστωτικό — μόνο παραστατικά που κινούν την ποσότητα μπαίνουν στη λίστα. */
  kind: string;
  kindLabel: string;
};

/**
 * Τι αγοράστηκε ΓΙΑ ένα έργο και τι από αυτό τιμολογήθηκε σε αυτό — και η πρόταση τιμολόγησης για
 * το υπόλοιπο. Μόνο για πραγματικά έργα: οι αγορές χωρίς έργο είναι απόθεμα, όχι εκκρεμότητα.
 */
export type ProjectRemainder = {
  prjc: number;
  label: string;
  boughtQty: number;
  invoicedQty: number;
  /** Όσα από το υπόλοιπο κάθονται ακόμη στην αποθήκη — δεν παραδόθηκαν, άρα δεν τιμολογούνται. */
  inStock: number;
  /** Ό,τι αγοράστηκε για το έργο, δεν τιμολογήθηκε σε αυτό ΚΑΙ δεν είναι πια στην αποθήκη. */
  openQty: number;
  /** Κόστος του υπολοίπου (μέσο κόστος αγοράς του είδους). */
  openCost: number;
  /** Προτεινόμενη τιμή πώλησης και από πού βγήκε. */
  suggestedPrice: number | null;
  priceSource: PriceSource;
  /** `openQty × suggestedPrice`, ή `null` χωρίς τιμή. */
  suggestedValue: number | null;
  /**
   * Αδελφοί κωδικοί (ίδιο προϊόν, άλλη καταχώρηση) που ΕΧΟΥΝ ήδη τιμολογήσει σε ΑΥΤΟ το έργο.
   * Όταν υπάρχουν, το υπόλοιπο είναι μάλλον ήδη τιμολογημένο στον άλλον κωδικό — μην το κόψεις δεύτερη φορά.
   */
  siblingInvoiced?: { code: string; qty: number }[];
  /** Τιμολογήθηκε στον πελάτη του έργου αλλά ΧΩΡΙΣ έργο πάνω στο παραστατικό — μετρήθηκε κανονικά. */
  offProjectQty?: number;
  /** Τακτοποιήθηκε χωρίς τιμολόγιο (π.χ. μέσα στην τιμή του έργου) — βγαίνει από τα σύνολα. */
  resolved?: { kind: ResolutionKind; note: string | null };
};

export type PurchaseToSalesRow = {
  mtrl: number;
  code: string;
  name: string;
  unit: string | null;
  purchasedQty: number;
  purchasedValue: number;
  purchaseDocs: number;
  suppliers: string[];
  /** Τα έργα στα οποία χρεώθηκε η ΑΓΟΡΑ — εκεί ανήκει το υπόλοιπο που δεν τιμολογήθηκε. */
  purchaseProjects: string[];
  lastPurchase: string | null;
  soldQty: number;
  soldValue: number;
  saleDocs: number;
  customers: string[];
  projects: string[];
  lastSale: string | null;
  state: SoldState;
  /** Πόσο % της αγορασμένης ποσότητας έχει πουληθεί (0–100, κομμένο στο 100). */
  soldPct: number;
  /** Μέσο κόστος μονάδας από τις αγορές. */
  unitCost: number | null;
  /** Αξία πώλησης − κόστος των πουλημένων τεμαχίων. `null` όταν δεν ξέρουμε κόστος. */
  margin: number | null;
  /** Αξία που μένει στο ράφι: αγορασμένη αξία − κόστος των πουλημένων. */
  stillOwnedValue: number;
  /** Ανά έργο: τι μένει να τιμολογηθεί και σε τι τιμή. Φθίνουσα κατά αξία πρότασης. */
  remainders: ProjectRemainder[];
  /**
   * Συμπληρώνεται μόνο όταν το ίδιο προϊόν υπάρχει και σε άλλον κωδικό ΚΑΙ οι αγορές πάνε στον
   * έναν ενώ οι πωλήσεις στον άλλον — τότε τα νούμερα της γραμμής, μόνα τους, παραπλανούν.
   */
  family?: ItemFamily;
  /** Άθροισμα των προτάσεων τιμολόγησης του είδους. */
  suggestedValue: number;
  /** Ποσότητα που μένει να τιμολογηθεί σε έργα/πελάτες. */
  openQty: number;
  /** Αναλυτικά — κομμένα στο LINES_PER_ITEM. */
  purchaseLines: ReportLine[];
  saleLines: ReportLine[];
  moreLines: number;
  /** Πιστωτικά έκπτωσης: αλλάζουν αξία χωρίς κίνηση ποσότητας, οπότε λείπουν από τις λίστες. */
  valueOnlyDocs: number;
};

export type PurchaseToSalesTotals = {
  items: number;
  byState: Record<SoldState, number>;
  purchasedQty: number;
  purchasedValue: number;
  soldQty: number;
  soldValue: number;
  margin: number;
  stillOwnedValue: number;
  suggestedValue: number;
};

export type PurchaseToSalesReport = {
  rows: PurchaseToSalesRow[];
  totals: PurchaseToSalesTotals;
  /** Τα οικονομικά έτη που υπάρχουν στον καθρέφτη, φθίνουσα. */
  years: number[];
  /** Το έτος που δείχνει η αναφορά· `null` = όλα. */
  year: number | null;
  /** Ώρα του καθρέφτη, ή `null` όταν δεν έχει συγχρονιστεί. */
  asOf: string | null;
  /** Πελάτες και έργα για τη μοιρασιά των ατιμολόγητων — ό,τι χρειάζονται τα combo. */
  customers: { trdr: number; name: string }[];
  projectList: { prjc: number; label: string; trdr: number | null }[];
  /** Η μοιρασιά που έχει ήδη καταχωρήσει ο χρήστης. */
  splits: PendingSplit[];
  resolutions: { mtrl: number; prjc: number; kind: ResolutionKind; note: string | null }[];
};

export type ResolutionKind = 'IN_CONTRACT' | 'WRITE_OFF' | 'IGNORE';

export const RESOLUTION_LABEL: Record<ResolutionKind, string> = {
  IN_CONTRACT: 'Μέσα στην τιμή του έργου',
  WRITE_OFF: 'Απώλεια ή δείγμα',
  IGNORE: 'Λάθος καταχώρηση',
};

export type PendingSplit = {
  id: string;
  mtrl: number;
  fromPrjc: number | null;
  trdr: number;
  trdrName: string;
  prjc: number | null;
  prjcLabel: string | null;
  qty: number;
  note: string | null;
};

/** Πόσες αναλυτικές γραμμές ανά πλευρά κρατά η αναφορά για κάθε είδος. */
export const LINES_PER_ITEM = 50;

export function totalsOf(rows: PurchaseToSalesRow[]): PurchaseToSalesTotals {
  const t: PurchaseToSalesTotals = {
    items: rows.length,
    byState: { none: 0, partial: 0, full: 0 },
    purchasedQty: 0,
    purchasedValue: 0,
    soldQty: 0,
    soldValue: 0,
    margin: 0,
    stillOwnedValue: 0,
    suggestedValue: 0,
  };
  /*
   * Μια ΕΠΙΒΕΒΑΙΩΜΕΝΗ ομάδα κωδικών είναι ΕΝΑ προϊόν: η εκκρεμότητά της μετριέται μία φορά, με τα
   * ενωμένα νούμερα. Αλλιώς το σύνολο στην κορυφή βγάζει περισσότερα από το σύνολο στο τέλος, γιατί
   * κάθε κωδικός της ομάδας φέρνει ξανά το ίδιο υπόλοιπο.
   */
  const countedGroups = new Set<string>();
  for (const r of rows) {
    t.byState[r.state] += 1;
    t.purchasedQty += r.purchasedQty;
    t.purchasedValue += r.purchasedValue;
    t.soldQty += r.soldQty;
    t.soldValue += r.soldValue;
    t.margin += r.margin ?? 0;
    t.stillOwnedValue += r.stillOwnedValue;
    const blocks = [r.family?.merged, ...(r.family?.mergedOthers ?? [])].filter((m) => m != null);
    // Κάθε ένωση μετριέται μία φορά· ο κωδικός που δεν μπήκε σε καμία κρατά το δικό του υπόλοιπο.
    for (const m of blocks) {
      const key = m.codes.join('+');
      if (countedGroups.has(key)) continue;
      countedGroups.add(key);
      t.suggestedValue += m.openValue;
    }
    if (!blocks.some((m) => m.codes.includes(r.code))) t.suggestedValue += r.suggestedValue;
  }
  return t;
}
