// lib/stocktake/reconcile-core.ts — ΚΑΘΑΡΟ (χωρίς prisma / δίκτυο / server-only).
//
// Η αντιπαραβολή της φυσικής καταμέτρησης με το λογιστικό απόθεμα.
//
// ΤΟ ΚΕΝΟ ΔΕΝ ΕΙΝΑΙ ΜΗΔΕΝ. Κελί που έμεινε άδειο σημαίνει «δεν μετρήθηκε», όχι «δεν υπάρχει».
// Αν τα μπερδέψουμε, κάθε είδος που δεν πρόλαβαν να μετρήσουν θα εμφανιστεί ως έλλειμμα και θα
// σβηστεί από την αποθήκη. Γι' αυτό το `counted` είναι `number | null` και το `null` ταξιδεύει
// μέχρι το τέλος: τα αμέτρητα ΔΕΝ μπαίνουν στο παραστατικό.
//
// ΤΟ ΛΟΓΙΣΤΙΚΟ ΥΠΟΛΟΙΠΟ ΞΑΝΑΔΙΑΒΑΖΕΤΑΙ. Δεν εμπιστευόμαστε ό,τι είχε το αρχείο όταν εξήχθη: από
// τότε μπορεί να έγιναν κινήσεις. Η διαφορά βγαίνει πάντα με το ΤΩΡΙΝΟ υπόλοιπο.

/** Μία γραμμή όπως διαβάστηκε από το συμπληρωμένο αρχείο. */
export interface CountedRow {
  /** Το όνομα της αποθήκης όπως γράφτηκε στο φύλλο. */
  whouse: string;
  code: string;
  /** `null` όταν το κελί έμεινε κενό — δεν μετρήθηκε. */
  counted: number | null;
  note: string;
}

/** Το λογιστικό απόθεμα τη στιγμή της αντιπαραβολής. */
export interface BookRow {
  whouseId: string;
  whouseName: string;
  mtrl: number;
  code: string;
  name: string;
  unit: string | null;
  book: number;
  cost: number | null;
}

export type StocktakeStatus = 'match' | 'surplus' | 'shortage' | 'uncounted' | 'unknown';

export interface ReconcileLine {
  whouseId: string | null;
  whouseName: string;
  mtrl: number | null;
  code: string;
  name: string;
  unit: string | null;
  book: number | null;
  counted: number | null;
  diff: number | null;
  cost: number | null;
  /** Η αξία της διαφοράς στο μέσο κόστος αγοράς· `null` όταν δεν ξέρουμε κόστος. */
  value: number | null;
  status: StocktakeStatus;
  note: string;
}

export interface ReconcileTotals {
  lines: number;
  counted: number;
  match: number;
  surplus: number;
  shortage: number;
  uncounted: number;
  unknown: number;
  /** Αξία πλεονασμάτων μείον ελλειμμάτων — η καθαρή επίπτωση στην αποθήκη. */
  netValue: number;
  surplusValue: number;
  shortageValue: number;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Ποσότητες σε κινητή υποδιαστολή: διαφορά κάτω από ένα χιλιοστό δεν είναι διαφορά. */
const SAME = 0.0005;

/** Κλειδί ταύτισης: αποθήκη + κωδικός, χωρίς κενά και πεζά/κεφαλαία. */
export function matchKey(whouse: string, code: string): string {
  return `${whouse.trim().toLocaleLowerCase('el')}|${code.trim().toLocaleLowerCase('el')}`;
}

/**
 * Ενώνει ό,τι μετρήθηκε με ό,τι λέει το σύστημα.
 *
 * Κάθε γραμμή του βιβλίου βγαίνει πάντα, μετρημένη ή όχι. Ό,τι γράφτηκε στο αρχείο και δεν
 * αναγνωρίζεται βγαίνει κι αυτό, με `status: 'unknown'` — είναι εύρημα, όχι σκουπίδι: σημαίνει
 * ότι λείπει καρτέλα είδους ή ότι ο κωδικός γράφτηκε λάθος.
 */
export function reconcile(counted: CountedRow[], book: BookRow[]): ReconcileLine[] {
  const byKey = new Map<string, CountedRow>();
  for (const c of counted) {
    if (!c.code.trim()) continue;
    const key = matchKey(c.whouse, c.code);
    const prev = byKey.get(key);
    // Το ίδιο είδος μετρημένο σε δύο γραμμές (δύο ράφια) αθροίζεται.
    if (prev) {
      prev.counted = prev.counted == null && c.counted == null
        ? null : (prev.counted ?? 0) + (c.counted ?? 0);
      prev.note = [prev.note, c.note].filter(Boolean).join(' · ');
    } else {
      byKey.set(key, { ...c });
    }
  }

  const out: ReconcileLine[] = [];
  const seen = new Set<string>();

  for (const b of book) {
    const key = matchKey(b.whouseName, b.code);
    seen.add(key);
    const c = byKey.get(key);
    const cnt = c?.counted ?? null;
    if (cnt == null) {
      out.push({
        whouseId: b.whouseId, whouseName: b.whouseName, mtrl: b.mtrl, code: b.code, name: b.name,
        unit: b.unit, book: r3(b.book), counted: null, diff: null, cost: b.cost, value: null,
        status: 'uncounted', note: c?.note ?? '',
      });
      continue;
    }
    const diff = r3(cnt - b.book);
    out.push({
      whouseId: b.whouseId, whouseName: b.whouseName, mtrl: b.mtrl, code: b.code, name: b.name,
      unit: b.unit, book: r3(b.book), counted: r3(cnt), diff, cost: b.cost,
      value: b.cost != null ? r2(diff * b.cost) : null,
      status: Math.abs(diff) < SAME ? 'match' : diff > 0 ? 'surplus' : 'shortage',
      note: c?.note ?? '',
    });
  }

  for (const [key, c] of byKey) {
    if (seen.has(key)) continue;
    out.push({
      whouseId: null, whouseName: c.whouse.trim(), mtrl: null, code: c.code.trim(), name: '',
      unit: null, book: null, counted: c.counted, diff: null, cost: null, value: null,
      status: 'unknown', note: c.note,
    });
  }

  const rank: Record<StocktakeStatus, number> = { unknown: 0, shortage: 1, surplus: 2, uncounted: 3, match: 4 };
  return out.sort((a, b) =>
    rank[a.status] - rank[b.status]
    || Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0)
    || a.code.localeCompare(b.code, 'el'));
}

export function reconcileTotals(lines: ReconcileLine[]): ReconcileTotals {
  const t: ReconcileTotals = {
    lines: lines.length, counted: 0, match: 0, surplus: 0, shortage: 0, uncounted: 0, unknown: 0,
    netValue: 0, surplusValue: 0, shortageValue: 0,
  };
  for (const l of lines) {
    t[l.status] += 1;
    if (l.counted != null) t.counted += 1;
    if (l.value == null) continue;
    t.netValue += l.value;
    if (l.value > 0) t.surplusValue += l.value;
    else t.shortageValue += l.value;
  }
  t.netValue = r2(t.netValue);
  t.surplusValue = r2(t.surplusValue);
  t.shortageValue = r2(t.shortageValue);
  return t;
}

/**
 * Οι γραμμές που θα μπουν στο παραστατικό φυσικής απογραφής: ΜΟΝΟ όσες μετρήθηκαν πραγματικά
 * και έχουν είδος και αποθήκη. Τα αμέτρητα και τα άγνωστα μένουν έξω — το παραστατικό δηλώνει
 * «αυτό βρήκα», και για ό,τι δεν μετρήθηκε δεν έχουμε τίποτα να δηλώσουμε.
 */
export function postableLines(lines: ReconcileLine[]): ReconcileLine[] {
  return lines.filter((l) =>
    l.counted != null && l.mtrl != null && l.whouseId != null && l.status !== 'unknown');
}
