/**
 * ΦΑΚΕΛΟΣ ΛΟΓΙΣΤΗ — ό,τι χρειάζεται ο εξωτερικός λογιστής για έναν μήνα, χωρίς πρόσβαση στο SoftOne.
 *
 * ΓΙΑΤΙ ΥΠΑΡΧΕΙ: ο λογιστής κάνει τη ΓΕΝΙΚΗ λογιστική σε δικό του πρόγραμμα. Δεν του φτάνει να δει
 * την εφαρμογή — θέλει (α) μία γραμμή ανά παραστατικό για να γράψει το άρθρο και (β) το ίδιο το
 * αρχείο για τον φάκελο. Εδώ μένει ΜΟΝΟ ο καθαρός υπολογισμός, ώστε να ελέγχεται με tests· το
 * Excel και το ZIP τα φτιάχνει το `lib/accounting-pack-server.ts`.
 *
 * ΜΟΝΟ ΑΝΑΓΝΩΣΗ: τίποτα εδώ δεν γράφει σε SoftOne, σε λογαριασμούς γενικής ή στο myDATA.
 */
import { docTypeOf, fromLegacy, normalizeDate, normalizeDocument, type DocumentJson } from '@/lib/ocr/canonical';

const isObj = (v: unknown): v is Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v);
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Ό,τι διαβάζει ο φάκελος από ένα `OcrDocument` (βλ. PACK_SELECT στο server module). */
export interface PackDoc {
  id: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  storageKey: string;
  document: unknown;
  extractedData: unknown;
  docType: unknown;
  postedRef: string | null;
  softoneName: string | null;
  softoneSeries: string | null;
  items: { softoneCode: string | null; code: string | null; name: string | null; softonePrjc: number | null }[];
}

export interface PackRow {
  id: string;
  /** «YYYY-MM-DD» ή null όταν το παραστατικό δεν έχει αναγνωρίσιμη ημερομηνία. */
  date: string | null;
  issuerName: string;
  issuerVat: string;
  label: string;
  series: string;
  number: string;
  net: number;
  vatAmount: number;
  withholding: number;
  total: number;
  /** Οι λογαριασμοί εξόδου των γραμμών (64.xx), χωρίς επαναλήψεις. */
  accounts: string;
  projects: string;
  softoneRef: string;
  /** Το όνομα του αρχείου ΜΕΣΑ στο ZIP — ίδιο με τη στήλη, ώστε γραμμή και χαρτί να βρίσκονται. */
  file: string;
  vatBreakdown: { rate: number; net: number; vat: number }[];
}

export function canonicalOf(d: PackDoc): DocumentJson {
  if (isObj(d.document)) return normalizeDocument(d.document);
  return fromLegacy(isObj(d.extractedData) ? d.extractedData : {}, [], docTypeOf(d.docType));
}

/** «YYYY-MM» του παραστατικού (από την ημερομηνία έκδοσης, όχι από το ανέβασμα). */
export function monthOf(d: PackDoc): string | null {
  const date = normalizeDate(canonicalOf(d).date);
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : null;
}

/** Ό,τι δεν στέκει σε όνομα αρχείου (Windows + macOS) γίνεται «-». Τα ελληνικά μένουν. */
const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 60) || 'χωρίς-στοιχεία';

const extOf = (mime: string, name: string) => {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(name)?.[1];
  if (fromName) return fromName.toLowerCase();
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) return mime.slice(6).replace('jpeg', 'jpg');
  return 'dat';
};

function row(d: PackDoc): Omit<PackRow, 'file'> {
  const doc = canonicalOf(d);
  const accounts = [...new Set(d.items.map((i) => i.softoneCode ?? i.code).filter((v): v is string => !!v))];
  const projects = [...new Set(d.items.map((i) => i.softonePrjc).filter((v): v is number => v != null))];
  return {
    id: d.id,
    date: normalizeDate(doc.date),
    issuerName: doc.issuer?.name || d.softoneName || '',
    issuerVat: doc.issuer?.vat ?? '',
    label: doc.type?.label ?? '',
    series: doc.type?.series || d.softoneSeries || '',
    number: doc.type?.number ?? '',
    net: doc.totals?.net ?? 0,
    vatAmount: doc.totals?.vatAmount ?? 0,
    withholding: doc.totals?.withholding ?? 0,
    total: doc.totals?.total ?? 0,
    accounts: accounts.join(', '),
    projects: projects.join(', '),
    softoneRef: d.postedRef ?? '',
    vatBreakdown: doc.vatBreakdown.map((v) => ({ rate: v.rate ?? 0, net: v.net ?? 0, vat: v.vat ?? 0 })),
  };
}

/**
 * Οι γραμμές του μήνα, ταξινομημένες κατά ημερομηνία, με ΜΟΝΑΔΙΚΟ όνομα αρχείου η καθεμιά —
 * δύο παραστατικά του ίδιου προμηθευτή την ίδια μέρα με τον ίδιο αριθμό δεν πατάνε το ένα το άλλο.
 */
export function packRows(docs: PackDoc[]): PackRow[] {
  const byDate = docs.map(row).sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  const used = new Set<string>();
  return byDate.map((r, i) => {
    const src = docs.find((d) => d.id === r.id)!;
    const base = `${r.date ?? 'χωρίς-ημερομηνία'}_${safe(r.issuerName || r.issuerVat)}_${safe(r.number || String(i + 1))}`;
    let name = `${base}.${extOf(src.mimeType, src.originalName)}`;
    for (let n = 2; used.has(name); n += 1) name = `${base} (${n}).${extOf(src.mimeType, src.originalName)}`;
    used.add(name);
    return { ...r, file: name };
  });
}

/** Σύνολα μήνα + ανάλυση ΦΠΑ ανά συντελεστή, για τον έλεγχο του λογιστή. */
export function packTotals(rows: PackRow[]) {
  const byRate = new Map<number, { rate: number; net: number; vat: number }>();
  for (const r of rows) {
    for (const v of r.vatBreakdown) {
      const cur = byRate.get(v.rate) ?? { rate: v.rate, net: 0, vat: 0 };
      byRate.set(v.rate, { rate: v.rate, net: cur.net + v.net, vat: cur.vat + v.vat });
    }
  }
  return {
    count: rows.length,
    net: round2(rows.reduce((s, r) => s + r.net, 0)),
    vatAmount: round2(rows.reduce((s, r) => s + r.vatAmount, 0)),
    withholding: round2(rows.reduce((s, r) => s + r.withholding, 0)),
    total: round2(rows.reduce((s, r) => s + r.total, 0)),
    byRate: [...byRate.values()]
      .map((v) => ({ rate: v.rate, net: round2(v.net), vat: round2(v.vat) }))
      .sort((a, b) => a.rate - b.rate),
    /** Παραστατικά που δεν έχουν σταλεί στο SoftOne — ο λογιστής πρέπει να το ξέρει. */
    notPosted: rows.filter((r) => !r.softoneRef).length,
  };
}

/** «2026-12» → «Δεκέμβριος 2026». */
export function monthLabel(month: string): string {
  const names = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  return `${names[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}
