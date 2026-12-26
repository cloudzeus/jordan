// lib/reports/pending-invoicing-core.ts — ΚΑΘΑΡΟ (χωρίς βάση / SoftOne): τύποι και κανόνες της
// αναφοράς «Προς τιμολόγηση», ώστε να τα διαβάζει και ο client.
//
// Δύο όψεις του ίδιου προβλήματος «το παρέδωσα και δεν το τιμολόγησα»:
//  • ΠΑΡΑΔΟΣΕΙΣ — δελτία αποστολής / συνοδευτικά διακίνησης που δεν έγιναν τιμολόγιο. Ο
//    μετασχηματισμός φαίνεται στο MTRLINES.FINDOCS του τιμολογίου (δείχνει το δελτίο).
//  • ΥΛΙΚΑ ΕΡΓΩΝ — ό,τι αγοράστηκε ΓΙΑ ένα έργο (PRJC) και δεν έχει τιμολογηθεί στον πελάτη του.

/** Από πού βγήκε η προτεινόμενη τιμή — ποτέ σιωπηλά: η οθόνη το λέει σε κάθε γραμμή. */
export type PriceSource = 'line' | 'contract' | 'source' | 'catalog' | 'lastSale' | 'none';

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  line: 'από το δελτίο',
  contract: 'από τη σύμβαση',
  source: 'από το παραστατικό προέλευσης',
  catalog: 'από τον τιμοκατάλογο',
  lastSale: 'από την τελευταία πώληση',
  none: 'χωρίς τιμή',
};

export const PRICE_SOURCE_TONE: Record<PriceSource, string> = {
  line: '#047857',
  contract: '#047857',
  source: '#0369A1',
  catalog: '#B45309',
  lastSale: '#B45309',
  none: '#BE123C',
};

/** Ηλικία εκκρεμότητας — το φίλτρο που δείχνει τι ξέχασες. */
export const AGE_BUCKETS = ['all', '30', '60', '90'] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];

export const AGE_LABEL: Record<AgeBucket, string> = {
  all: 'Όλα',
  '30': '> 30 ημέρες',
  '60': '> 60 ημέρες',
  '90': '> 90 ημέρες',
};

export const AGE_MIN_DAYS: Record<AgeBucket, number> = { all: -1, '30': 30, '60': 60, '90': 90 };

export const GROUP_FILTERS = ['all', 'project', 'noProject'] as const;
export type GroupFilter = (typeof GROUP_FILTERS)[number];

export const GROUP_FILTER_LABEL: Record<GroupFilter, string> = {
  all: 'Όλα',
  project: 'Με έργο',
  noProject: 'Χωρίς έργο',
};

/** Πόση ποσότητα θεωρείται «μηδέν» — στρογγυλοποιήσεις μονάδων δεν είναι εκκρεμότητα. */
export const QTY_EPS = 0.001;

export type PendingLine = {
  mtrl: number;
  code: string;
  name: string;
  unit: string | null;
  deliveredQty: number;
  invoicedQty: number;
  openQty: number;
  unitPrice: number | null;
  priceSource: PriceSource;
  /** `openQty × unitPrice`, ή `null` όταν δεν βρέθηκε τιμή. */
  amount: number | null;
};

export type PendingDelivery = {
  findoc: number;
  fincode: string;
  date: string | null;
  /** Πόσες ημέρες κρατά η εκκρεμότητα. */
  ageDays: number;
  series: string;
  seriesName: string | null;
  customer: string | null;
  trdr: number | null;
  prjc: number | null;
  project: string | null;
  /** `softone` = PRJC του παραστατικού · `app` = αντιστοίχιση μέσα στην εφαρμογή. */
  projectFrom: 'softone' | 'app' | null;
  lines: PendingLine[];
  openQty: number;
  /** Άθροισμα των γραμμών που ΕΧΟΥΝ τιμή. */
  amount: number;
  /** Πόσες γραμμές δεν έχουν τιμή — το ποσό είναι ελλιπές. */
  unpricedLines: number;
};

export type PendingGroup = {
  key: string;
  kind: 'project' | 'customer';
  label: string;
  prjc: number | null;
  /** Οι πελάτες των δελτίων της ομάδας. */
  customers: string[];
  docs: PendingDelivery[];
  docCount: number;
  lineCount: number;
  openQty: number;
  amount: number;
  unpricedLines: number;
  oldest: string | null;
  ageDays: number;
};

/** Υλικό αγορασμένο για έργο που δεν έχει τιμολογηθεί στον πελάτη του. */
export type ProjectMaterial = {
  mtrl: number;
  code: string;
  name: string;
  unit: string | null;
  boughtQty: number;
  invoicedQty: number;
  openQty: number;
  /** Κόστος των μη τιμολογημένων τεμαχίων (μέσο κόστος αγοράς του έργου). */
  openCost: number;
};

export type ProjectMaterialsRow = {
  prjc: number;
  code: string;
  name: string;
  customer: string | null;
  boughtCost: number;
  invoicedRevenue: number;
  /** Κόστος υλικών του έργου που δεν τιμολογήθηκαν. */
  openCost: number;
  items: ProjectMaterial[];
};

export type PendingInvoicingReport = {
  groups: PendingGroup[];
  materials: ProjectMaterialsRow[];
  /** Οι σειρές παράδοσης που βρέθηκαν — φίλτρο τύπου παραστατικού στην οθόνη. */
  seriesOptions: { code: string; name: string; docs: number }[];
  /** Ενεργά έργα για την αντιστοίχιση. */
  projectOptions: { prjc: number; label: string }[];
  asOf: string | null;
};

export type PendingTotals = {
  groups: number;
  docs: number;
  lines: number;
  amount: number;
  unpricedLines: number;
  withoutProject: number;
};

export function totalsOf(groups: PendingGroup[]): PendingTotals {
  const t: PendingTotals = { groups: groups.length, docs: 0, lines: 0, amount: 0, unpricedLines: 0, withoutProject: 0 };
  for (const g of groups) {
    t.docs += g.docCount;
    t.lines += g.lineCount;
    t.amount += g.amount;
    t.unpricedLines += g.unpricedLines;
    if (g.kind === 'customer') t.withoutProject += g.docCount;
  }
  return t;
}

/** Τα φίλτρα της οθόνης, σε ένα σημείο ώστε λίστα και εξαγωγή να συμφωνούν. */
export function filterGroups(
  groups: PendingGroup[],
  opts: { group: GroupFilter; age: AgeBucket; series: string[] },
): PendingGroup[] {
  const minAge = AGE_MIN_DAYS[opts.age];
  const wanted = new Set(opts.series);
  const out: PendingGroup[] = [];
  for (const g of groups) {
    if (opts.group === 'project' && g.kind !== 'project') continue;
    if (opts.group === 'noProject' && g.kind !== 'customer') continue;
    const docs = g.docs.filter((d) => d.ageDays >= minAge && (wanted.size === 0 || wanted.has(d.series)));
    if (docs.length === 0) continue;
    out.push(regroup(g, docs));
  }
  return out;
}

/** Ξαναμετρά τα σύνολα μιας ομάδας για το υποσύνολο δελτίων που πέρασε τα φίλτρα. */
function regroup(g: PendingGroup, docs: PendingDelivery[]): PendingGroup {
  let lineCount = 0; let openQty = 0; let amount = 0; let unpricedLines = 0; let oldest: string | null = null; let ageDays = 0;
  for (const d of docs) {
    lineCount += d.lines.length;
    openQty += d.openQty;
    amount += d.amount;
    unpricedLines += d.unpricedLines;
    if (d.date && (oldest == null || d.date < oldest)) oldest = d.date;
    if (d.ageDays > ageDays) ageDays = d.ageDays;
  }
  return { ...g, docs, docCount: docs.length, lineCount, openQty, amount, unpricedLines, oldest, ageDays };
}

export const daysSince = (iso: string | null, now = Date.now()): number =>
  (iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000)) : 0);
