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
  /** Ο τύπος της σειράς, για το χρωματιστό badge της στήλης «Τύπος». */
  kind: DocKind;
  /** Θέση στη ροή (flowStepOf)· `null` = εκτός ροής, δεν ελέγχεται για πηγή. */
  flowStep: number | null;
  /** Το παραστατικό από το οποίο μετασχηματίστηκε (`MTRLINES.FINDOCS`). */
  sourceCode: string | null;
  /** Πρόταση πηγής, μόνο όταν λείπει το `sourceCode`. */
  hint: SourceHint | null;
};

export type DocRegister = {
  rows: DocRegisterRow[];
  /** `true` όταν κόπηκαν εγγραφές στο `DOC_LIMIT`. */
  truncated: boolean;
  /** Πόσα παραστατικά δεν έχουν καταχωρητή (ο καθρέφτης δεν τα έχει ξανακατεβάσει ακόμη). */
  missingUser: number;
  /** Πόσα παραστατικά της ροής δεν ήρθαν από μετασχηματισμό. */
  noSource: number;
  /** Τα έργα, για το combo ανάθεσης στο expand. */
  projects: { prjc: number; code: string; name: string }[];
};

/** Μη ακυρωμένο παραστατικό χωρίς έργο — αυτό είναι που κρατά τα ποσά έξω από την καρτέλα του έργου. */
export function isProjectless(r: Pick<DocRegisterRow, 'projectName' | 'isCancel'>): boolean {
  return !r.isCancel && r.projectName == null;
}

/** Είναι παραστατικό της ροής που θα έπρεπε να έχει πηγή, και δεν έχει; */
export function isOrphan(r: Pick<DocRegisterRow, 'flowStep' | 'sourceCode' | 'isCancel'>): boolean {
  return !r.isCancel && r.flowStep != null && r.flowStep >= 2 && r.sourceCode == null;
}

/** Σε ποια ομάδα ανήκει το παραστατικό. */
export function groupOf(sosource: number, section: string | null | undefined): Exclude<DocGroup, 'all'> | 'other' {
  if (EXPENSE_SOURCES.has(sosource)) return 'expenses';
  if (sosource === PURCHASES) return SERVICE_SECTION.test(section ?? '') ? 'expenses' : 'purchases';
  if (SALES.has(sosource)) return 'sales';
  return 'other';
}

// ── Ροή παραστατικών: προσφορά → παραγγελία → δελτίο → τιμολόγιο ──────────────────────────────
//
// Το SoftOne γράφει την πηγή ΜΟΝΟ τη στιγμή του μετασχηματισμού (`MTRLINES.FINDOCS`) και δεν
// ξανασυνδέει δύο ήδη καταχωρημένα παραστατικά. Όταν λοιπόν ένα τιμολόγιο γράφτηκε από την αρχή, η
// αλυσίδα έχει χαθεί οριστικά: εδώ ΠΡΟΤΕΙΝΟΥΜΕ πηγή για να μπει το έργο στην κεφαλή — δεν γράφουμε
// τίποτα πίσω στο SoftOne.

/** Τι ΕΙΝΑΙ το παραστατικό, από την ονομασία/υποενότητα της σειράς του. */
export type DocKind = 'quote' | 'order' | 'delivery' | 'invoice' | 'credit' | 'other';

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  quote: 'Προσφορά',
  order: 'Παραγγελία',
  delivery: 'Δελτίο / διακίνηση',
  invoice: 'Τιμολόγιο / απόδειξη',
  credit: 'Πιστωτικό',
  other: 'Άλλο',
};

/**
 * Ο τύπος της σειράς. Δεν ξαναχρησιμοποιούμε το `classifyPurchase`: εκεί ό,τι δεν αναγνωρίζεται
 * πέφτει σε «διακίνηση», που εδώ θα σήμαινε «παραστατικό της ροής που του λείπει η πηγή».
 */
export function docKindOf(group: Exclude<DocGroup, 'all'> | 'other', section: string | null | undefined): DocKind {
  if (group === 'other') return 'other';
  const s = (section ?? '').toLocaleLowerCase('el').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/πιστωτικ|επιστροφ|ακυρωτικ/.test(s)) return 'credit';
  if (/προσφορ/.test(s)) return 'quote';
  if (/παραγγελ/.test(s)) return 'order';
  if (/δελτ|αποστολ|παραλαβ|διακινησ/.test(s)) return 'delivery';
  if (/τιμολ|αποδειξ/.test(s)) return 'invoice';
  return 'other';
}

/** Θέση στη ροή: 1 προσφορά · 2 παραγγελία · 3 δελτίο · 4 τιμολόγιο. `null` = εκτός ροής και δεν
 *  ελέγχεται για πηγή — εμβάσματα, λοιπές χρεοπιστώσεις, και τα πιστωτικά που στέκονται νόμιμα μόνα. */
const STEP: Partial<Record<DocKind, number>> = { quote: 1, order: 2, delivery: 3, invoice: 4 };

export function flowStepOf(group: Exclude<DocGroup, 'all'> | 'other', section: string | null | undefined): number | null {
  return STEP[docKindOf(group, section)] ?? null;
}

/** Παραστατικό όπως μπαίνει στη σύγκριση ροής. `items`: κωδικοί ειδών (MTRL) των γραμμών του. */
export type FlowDoc = {
  findoc: number;
  fincode: string;
  trdr: number | null;
  prjc: number | null;
  net: number;
  /** ISO ημερομηνία παραστατικού (TRNDATE). */
  date: string | null;
  step: number;
  items: Set<number>;
};

/** Προτεινόμενη πηγή: ποιο παραστατικό μοιάζει να είναι η αρχή της αλυσίδας, και γιατί. */
export type SourceHint = {
  findoc: number;
  fincode: string;
  /** Οι ενδείξεις που ταίριαξαν, σε απλά ελληνικά. */
  why: string;
  /** Πόσοι ακόμη υποψήφιοι ισοβαθμούν — όσο μεγαλύτερο, τόσο λιγότερο σίγουρη η πρόταση. */
  others: number;
};

/** Πάνω από 12 μήνες απόσταση δεν είναι η ίδια δουλειά. */
const MAX_DAYS = 365;
/** Κάτω από αυτό δεν δίνουμε πρόταση: μία μόνο αδύναμη ένδειξη (π.χ. κοινά είδη) δεν φτάνει. */
const MIN_SCORE = 3;

/**
 * Υποψήφια πηγή για παραστατικό που δεν ήρθε από μετασχηματισμό. Υποψήφιοι: ο ΙΔΙΟΣ
 * συναλλασσόμενος, προηγούμενο βήμα της ροής, ως 12 μήνες πριν. Βαθμολογία: ίδιο έργο 3, ίδιο
 * καθαρό ποσό 3, κοινά είδη 2 (+1 αν τα καλύπτει όλα). Ισοβαθμία → το πιο κοντινό σε ημερομηνία.
 */
export function suggestSource(target: FlowDoc, candidates: FlowDoc[]): SourceHint | null {
  if (target.step < 2 || target.trdr == null || !target.date) return null;
  const t = Date.parse(target.date);
  let best: { c: FlowDoc; score: number; why: string[]; gap: number } | null = null;
  let others = 0;
  for (const c of candidates) {
    if (c.findoc === target.findoc || c.trdr !== target.trdr || c.step >= target.step || !c.date) continue;
    const gap = t - Date.parse(c.date);
    if (gap < 0 || gap > MAX_DAYS * 86_400_000) continue;
    const why: string[] = [];
    let score = 0;
    if (target.prjc && c.prjc === target.prjc) { score += 3; why.push('ίδιο έργο'); }
    if (target.net !== 0 && Math.abs(c.net - target.net) < 0.02) { score += 3; why.push('ίδιο ποσό'); }
    const common = [...target.items].filter((m) => c.items.has(m)).length;
    if (common > 0) {
      score += common === target.items.size ? 3 : 2;
      why.push(common === target.items.size ? 'όλα τα είδη' : 'κοινά είδη');
    }
    if (score < MIN_SCORE) continue;
    if (!best || score > best.score || (score === best.score && gap < best.gap)) {
      if (best && score === best.score) others += 1;
      best = { c, score, why, gap };
    } else if (score === best.score) others += 1;
  }
  return best ? { findoc: best.c.findoc, fincode: best.c.fincode, why: best.why.join(' · '), others } : null;
}
