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
  for (const r of rows) {
    t.byState[r.state] += 1;
    t.purchasedQty += r.purchasedQty;
    t.purchasedValue += r.purchasedValue;
    t.soldQty += r.soldQty;
    t.soldValue += r.soldValue;
    t.margin += r.margin ?? 0;
    t.stillOwnedValue += r.stillOwnedValue;
    t.suggestedValue += r.suggestedValue;
  }
  return t;
}
