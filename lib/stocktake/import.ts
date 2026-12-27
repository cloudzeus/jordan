import 'server-only';
import ExcelJS from 'exceljs';
import { warehouseReport } from '@/lib/reports/warehouse';
import {
  reconcile, reconcileTotals, type BookRow, type CountedRow, type ReconcileLine, type ReconcileTotals,
} from './reconcile-core';

export interface StocktakeImport {
  lines: ReconcileLine[];
  totals: ReconcileTotals;
  /** Προειδοποιήσεις για το ίδιο το αρχείο — όχι για το απόθεμα. */
  problems: string[];
  /** Πότε διαβάστηκε το λογιστικό υπόλοιπο· η διαφορά ισχύει γι' αυτή τη στιγμή. */
  readAt: string;
}

export class StocktakeImportError extends Error {
  constructor(public code: string, message: string, public status = 422) {
    super(message);
    this.name = 'StocktakeImportError';
  }
}

// ΠΑΝΤΑ `.value`: το `Cell` έχει δικό του `result` (undefined εκτός τύπων) και το `text()`
// παρακάτω θα το διάβαζε ως κενό — ένα ολόκληρο απογραφικό θα φαινόταν άδειο.
const SHEET = 'Καταμέτρηση';
/** Οι στήλες του απογραφικού, όπως τις γράφει το `stocktake/route.ts`. */
const COL = { whouse: 'B', code: 'C', counted: 'F', note: 'G' } as const;

const text = (v: ExcelJS.CellValue): string => {
  if (v == null) return '';
  if (typeof v === 'object' && 'richText' in v) return v.richText.map((t) => t.text).join('');
  if (typeof v === 'object' && 'result' in v) return String(v.result ?? '');
  if (typeof v === 'object' && 'text' in v) return String(v.text ?? '');
  return String(v);
};

/**
 * Διαβάζει την ποσότητα. Επιστρέφει `null` για κενό (δεν μετρήθηκε) και `NaN` για σκουπίδι,
 * ώστε ο καλών να ξεχωρίσει το «άδειο» από το «κάποιος έγραψε ό,τι να ’ναι».
 */
function quantity(v: ExcelJS.CellValue): number | null | typeof NaN {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  const s = text(v).trim();
  if (!s) return null;
  // Δέχεται και «12,5» και «12.5»· ο πελάτης γράφει με ελληνικό πληκτρολόγιο.
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Διαβάζει το συμπληρωμένο απογραφικό και το αντιπαραβάλλει με το ΤΩΡΙΝΟ λογιστικό απόθεμα.
 *
 * Η ταύτιση γίνεται με (όνομα αποθήκης, κωδικός είδους) και όχι με τη σειρά των γραμμών: ο
 * πελάτης μπορεί να έχει ταξινομήσει ή να έχει προσθέσει γραμμές στη μέση. Δεν γράφει πουθενά.
 */
export async function readStocktake(buffer: ArrayBuffer): Promise<StocktakeImport> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw new StocktakeImportError('not_xlsx', 'Το αρχείο δεν είναι αναγνώσιμο βιβλίο Excel (.xlsx).');
  }

  const ws = wb.getWorksheet(SHEET);
  if (!ws) {
    throw new StocktakeImportError('no_sheet',
      `Το αρχείο δεν έχει φύλλο «${SHEET}». Χρησιμοποιήστε το απογραφικό που κατεβάσατε από εδώ, `
      + `χωρίς να μετονομάσετε τα φύλλα.`);
  }

  const problems: string[] = [];
  const counted: CountedRow[] = [];
  let garbage = 0;

  ws.eachRow((row, i) => {
    if (i === 1) return;
    const code = text(row.getCell(COL.code).value).trim();
    const whouse = text(row.getCell(COL.whouse).value).trim();
    const q = quantity(row.getCell(COL.counted).value);
    if (!code && !whouse && q == null) return;

    if (!code) {
      if (q != null) problems.push(`Γραμμή ${i}: μπήκε ποσότητα χωρίς κωδικό είδους — αγνοήθηκε.`);
      return;
    }
    if (typeof q === 'number' && Number.isNaN(q)) {
      garbage += 1;
      problems.push(`Γραμμή ${i} (${code}): η ποσότητα «${text(row.getCell(COL.counted).value)}» δεν είναι αριθμός.`);
      return;
    }
    if (typeof q === 'number' && q < 0) {
      problems.push(`Γραμμή ${i} (${code}): αρνητική καταμέτρηση — δεν γίνεται να βρεθεί αρνητική ποσότητα στο ράφι.`);
      return;
    }
    counted.push({ whouse, code, counted: q, note: text(row.getCell(COL.note).value).trim() });
  });

  if (!counted.length) {
    // Όταν ΟΛΕΣ οι γραμμές απορρίφθηκαν, ο λόγος είναι το χρήσιμο· το «δεν βρέθηκε τίποτα» από
    // μόνο του στέλνει τον χρήστη να ψάξει λάθος πράγμα.
    throw new StocktakeImportError('empty',
      problems.length
        ? `Καμία γραμμή δεν διαβάστηκε. ${problems.slice(0, 3).join(' ')}`
          + (problems.length > 3 ? ` (…και ${problems.length - 3} ακόμη παρόμοιες)` : '')
        : 'Δεν βρέθηκε καμία συμπληρωμένη γραμμή. Ελέγξτε ότι ανεβάσατε το αρχείο ΜΕΤΑ την καταμέτρηση.');
  }
  if (garbage > 10) {
    problems.push(`${garbage} γραμμές είχαν ποσότητα που δεν διαβάζεται ως αριθμός — μήπως άλλαξε η μορφή των κελιών;`);
  }

  const report = await warehouseReport();
  const whouseName = new Map(report.warehouses.map((w) => [w.id, w.name]));
  const book: BookRow[] = [];
  for (const r of report.rows) {
    for (const [id, qty] of Object.entries(r.byWhouse)) {
      book.push({
        whouseId: id,
        whouseName: whouseName.get(id) ?? id,
        mtrl: r.mtrl,
        code: r.code,
        name: r.name,
        unit: r.unit,
        book: qty,
        cost: r.cost,
      });
    }
  }

  const lines = reconcile(counted, book);
  const unknownWhouses = new Set(
    lines.filter((l) => l.status === 'unknown' && l.whouseName
      && !report.warehouses.some((w) => w.name.toLocaleLowerCase('el') === l.whouseName.toLocaleLowerCase('el')))
      .map((l) => l.whouseName),
  );
  if (unknownWhouses.size) {
    problems.push(`Άγνωστη αποθήκη: ${[...unknownWhouses].join(', ')}. `
      + `Γράψτε το όνομα ακριβώς όπως είναι στη λίστα: ${report.warehouses.map((w) => w.name).join(', ')}.`);
  }

  return { lines, totals: reconcileTotals(lines), problems, readAt: new Date().toISOString() };
}
