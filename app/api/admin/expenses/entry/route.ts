import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { toLegacy } from '@/lib/ocr/canonical';
import { expenseDocument, expenseTotals, type ExpenseEntryLine } from '@/lib/expense-entry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * ΚΑΤΑΧΩΡΙΣΗ ΔΑΠΑΝΗΣ ΧΩΡΙΣ ΣΚΑΝΑΡΙΣΜΑ.
 *
 * Φτιάχνει το ίδιο `OcrDocument` που θα έφτιαχνε η ανάγνωση και επιστρέφει το id του. Η ΑΠΟΣΤΟΛΗ στο
 * SoftOne ΔΕΝ γίνεται εδώ: ο χρήστης προσγειώνεται στην κάρτα του παραστατικού, όπου ζουν ήδη η
 * προεπισκόπηση (`GET …/post-softone?dryRun=1`), τα εμπόδια και το κουμπί καταχώρισης. Έτσι η
 * χειροκίνητη δαπάνη περνά από τους ΙΔΙΟΥΣ ελέγχους με ένα σκαναρισμένο τιμολόγιο.
 */
const Body = z.object({
  trdr: z.number().int(),
  /** `"<sosource>:<code>"` — ίδια μορφή με τον επιλογέα σειράς της κάρτας. */
  seriesKey: z.string().trim().regex(/^\d+:.+$/, 'Διάλεξε σειρά παραστατικού.'),
  number: z.string().trim().min(1, 'Λείπει ο αριθμός του παραστατικού.').max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Λείπει η ημερομηνία.'),
  comments: z.string().trim().max(255).nullable().optional(),
  lines: z.array(z.object({
    lin: z.number().int(),
    net: z.number().finite().refine((n) => n !== 0, 'Η καθαρή αξία δεν μπορεί να είναι μηδέν.'),
    vatRate: z.number().min(0).max(100),
    prjc: z.number().int().nullable().optional(),
    prjcStage: z.number().int().nullable().optional(),
  })).min(1, 'Χρειάζεται τουλάχιστον μία γραμμή.').max(50),
});

export async function POST(req: Request) {
  const user = await requirePermission('ocr.create');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: parsed.error.issues[0]?.message ?? 'Άκυρο αίτημα.' }, { status: 400 });
  }
  const { trdr, seriesKey, number, date, comments, lines } = parsed.data;
  const sep = seriesKey.indexOf(':');
  const seriesSource = Number(seriesKey.slice(0, sep));
  const seriesCode = seriesKey.slice(sep + 1);

  const [trader, registry] = await Promise.all([
    prisma.softoneTrader.findUnique({ where: { trdr }, select: { trdr: true, code: true, name: true, kind: true, afm: true } }),
    prisma.softoneLineItem.findMany({
      where: { mtrl: { in: [...new Set(lines.map((l) => l.lin))] } },
      select: { mtrl: true, code: true, name: true },
    }),
  ]);
  if (!trader) {
    return NextResponse.json({ message: 'Ο συναλλασσόμενος δεν υπάρχει στο τοπικό μητρώο.' }, { status: 400 });
  }
  const byMtrl = new Map(registry.map((r) => [r.mtrl, r]));
  const unknown = lines.find((l) => !byMtrl.has(l.lin));
  if (unknown) {
    return NextResponse.json({ message: 'Μια γραμμή δείχνει σε χρεοπίστωση που δεν υπάρχει στο μητρώο.' }, { status: 400 });
  }

  const entryLines: ExpenseEntryLine[] = lines.map((l) => {
    const reg = byMtrl.get(l.lin)!;
    return { lin: l.lin, code: reg.code, name: reg.name, net: l.net, vatRate: l.vatRate, prjc: l.prjc ?? null, prjcStage: l.prjcStage ?? null };
  });
  const document = expenseDocument({ trdr, supplierName: trader.name,
    supplierVat: trader.afm, number, date, comments, lines: entryLines });
  const totals = expenseTotals(entryLines);

  const doc = await prisma.ocrDocument.create({
    data: {
      // Δεν υπάρχει αρχείο: η δαπάνη πληκτρολογήθηκε. Το `storageKey` είναι μοναδικό στο schema,
      // οπότε παίρνει δικό του πρόθεμα ώστε να ξεχωρίζει από ανεβασμένο έγγραφο με μια ματιά.
      fileName: `Δαπάνη ${number}`,
      originalName: `Δαπάνη ${number}`,
      storageKey: `manual-expense/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      publicUrl: '',
      mimeType: 'application/x-manual-expense',
      size: 0,
      docType: 'INVOICE',
      status: 'COMPLETED',
      completedAt: new Date(),
      category: 'EXPENSE',
      document: document as object,
      // Η κάρτα, οι ουρές και ο έλεγχος ποσών διαβάζουν ακόμη την ΠΑΛΙΑ μορφή — χωρίς αυτήν η
      // διόρθωση πεδίων έδειχνε κενά και ο έλεγχος έλεγε «τα ποσά δεν κλείνουν».
      extractedData: toLegacy(document) as object,
      notes: comments ?? null,
      // Πληκτρολογημένο από άνθρωπο = ήδη επιβεβαιωμένο· δεν υπάρχει ανάγνωση να ελεγχθεί.
      verifiedAt: new Date(),
      verifiedById: user.id,
      createdById: user.id,
      softoneTrdr: trader.trdr,
      softoneCode: trader.code,
      softoneName: trader.name,
      softoneKind: trader.kind,
      softoneChecked: new Date(),
      issuerAfm: trader.afm?.replace(/\D/g, '') || null,
      softoneSeries: seriesCode,
      seriesSource,
      seriesBy: 'manual',
      itemsTotal: entryLines.length,
      itemsMatched: entryLines.length,
      items: {
        create: entryLines.map((l, i) => ({
          rowIndex: i,
          code: l.code,
          name: l.name,
          quantity: 1,
          price: l.net,
          vatRate: l.vatRate,
          total: l.net,
          softoneLinMtrl: l.lin,
          softoneMatchedBy: 'manual',
          softonePrjc: l.prjc,
          softonePrjcStage: l.prjcStage,
        })),
      },
    },
    select: { id: true },
  });

  await logAudit({
    userId: user.id, userEmail: user.email, action: 'ocr.create', resource: 'OcrDocument', resourceId: doc.id,
    metadata: { source: 'manual-expense', trdr, series: seriesKey, number, total: totals.total, lines: entryLines.length },
  });
  return NextResponse.json({ ok: true, id: doc.id, totals });
}
