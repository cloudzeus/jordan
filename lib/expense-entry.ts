// lib/expense-entry.ts — Καταχώριση δαπάνης ΧΩΡΙΣ σκανάρισμα.
//
// ΓΙΑΤΙ ΔΕΝ ΕΧΕΙ ΔΙΚΗ ΤΟΥ ΔΙΑΔΡΟΜΗ ΑΠΟΣΤΟΛΗΣ: η χειροκίνητη δαπάνη είναι το ΙΔΙΟ πράγμα με ένα
// σκαναρισμένο τιμολόγιο δαπανών — απλώς κανείς δεν το φωτογράφισε. Οπότε φτιάχνει ΤΟ ΙΔΙΟ
// `OcrDocument` + `OcrInvoiceItem` που θα έφτιαχνε η ανάγνωση, και από εκεί και πέρα τρέχει
// αυτούσιο το υπάρχον pipeline (`lib/ocr/post-softone.ts`): εμπόδια, έλεγχος διπλού, `calculate`,
// έλεγχος ποσών, ουρά, συγχρονισμός ΜΑΡΚ. Καμία δεύτερη υλοποίηση για να αποκλίνει.
//
// ΤΟ ΕΡΓΟ ΜΠΑΙΝΕΙ ΑΝΑ ΓΡΑΜΜΗ, ΟΧΙ ΑΝΑ ΠΑΡΑΣΤΑΤΙΚΟ: ένα τιμολόγιο ρεύματος μοιράζεται σε δύο έργα,
// τα αναλώσιμα του ίδιου τιμολογίου σε ένα. Η κεφαλίδα δεν έχει πού να το κρατήσει.
//
// ΚΑΘΕ ΓΡΑΜΜΗ ΕΙΝΑΙ ΧΡΕΟΠΙΣΤΩΣΗ (MTRL SODTYPE 53), ΟΧΙ «ΕΞΟΔΟ» (EXPN): η «Ανάλυση εξόδων»
// (`EXPANAL`) του SoftOne ΔΕΝ έχει πεδία `PRJC` / `PRJCSTAGE` — μια δαπάνη που περνά από εκεί
// χάνει το έργο της. Μόνο η γραμμή `LINLINES` το κουβαλά.
import { DocumentSchema, type DocumentJson } from '@/lib/ocr/canonical';

export const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ExpenseEntryLine {
  /** MTRL της χρεοπίστωσης (μητρώο `SoftoneLineItem`). */
  lin: number;
  code?: string | null;
  name: string;
  /** Καθαρή αξία της γραμμής. */
  net: number;
  /** Συντελεστής ΦΠΑ σε ΠΟΣΟΣΤΟ (6, 13, 24 …) — ο κωδικός SoftOne βγαίνει στο payload. */
  vatRate: number;
  prjc?: number | null;
  prjcStage?: number | null;
}

export interface ExpenseEntryInput {
  trdr: number;
  supplierName: string;
  /** ΑΦΜ προμηθευτή: ο λογιστής το χρειάζεται στην κατάσταση του μήνα. */
  supplierVat?: string | null;
  /** Αριθμός παραστατικού του ΕΚΔΟΤΗ, όπως είναι τυπωμένος. */
  number: string;
  /** `yyyy-mm-dd`. */
  date: string;
  comments?: string | null;
  lines: ExpenseEntryLine[];
}

export interface ExpenseTotals {
  net: number;
  vatAmount: number;
  total: number;
}

export function expenseTotals(lines: readonly ExpenseEntryLine[]): ExpenseTotals {
  const net = round2(lines.reduce((s, l) => s + l.net, 0));
  const vatAmount = round2(lines.reduce((s, l) => s + l.net * (l.vatRate / 100), 0));
  return { net, vatAmount, total: round2(net + vatAmount) };
}

/** Τα σύνολα ανά συντελεστή ΦΠΑ — η «Ανάλυση ΦΠΑ» του παραστατικού. */
export function vatBreakdown(lines: readonly ExpenseEntryLine[]): { rate: number; net: number; vat: number }[] {
  const byRate = new Map<number, { net: number; vat: number }>();
  for (const l of lines) {
    const slot = byRate.get(l.vatRate) ?? { net: 0, vat: 0 };
    slot.net += l.net;
    slot.vat += l.net * (l.vatRate / 100);
    byRate.set(l.vatRate, slot);
  }
  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate, v]) => ({ rate, net: round2(v.net), vat: round2(v.vat) }));
}

/**
 * Το κανονικό JSON εγγράφου που θα είχε παραχθεί από ανάγνωση. Ποσότητα 1 και τιμή = η καθαρή αξία:
 * μια δαπάνη δεν έχει τεμάχια, και η γραμμή `LINLINES` παίρνει ακριβώς αυτά τα δύο πεδία.
 */
export function expenseDocument(input: ExpenseEntryInput): DocumentJson {
  const totals = expenseTotals(input.lines);
  return DocumentSchema.parse({
    kind: 'invoice',
    type: { label: 'Τιμολόγιο δαπανών', number: input.number },
    date: input.date,
    issuer: { name: input.supplierName, vat: input.supplierVat ?? null },
    lines: input.lines.map((l) => ({
      code: l.code ?? null,
      name: l.name,
      quantity: 1,
      unitPrice: round2(l.net),
      net: round2(l.net),
      vatRate: l.vatRate,
      vatAmount: round2(l.net * (l.vatRate / 100)),
      // `total` της γραμμής = η ΚΑΘΑΡΗ αξία μετά την έκπτωση, ΧΩΡΙΣ ΦΠΑ: έτσι τη διαβάζει το
      // `analyzeLine` (σύγκριση με ποσότητα × τιμή). Με ΦΠΑ μέσα, ο έλεγχος έλεγε «τα ποσά δεν κλείνουν».
      total: round2(l.net),
    })),
    totals: { net: totals.net, vatAmount: totals.vatAmount, total: totals.total, payable: totals.total },
    vatBreakdown: vatBreakdown(input.lines),
    notes: input.comments ?? null,
  });
}
