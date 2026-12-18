import ExcelJS from 'exceljs';
import { z } from 'zod';
import { requirePermission } from '@/lib/rbac';
import { loadItemRows } from '@/lib/items-registry';
import { warehouses } from '@/lib/item-stock';
import { attachment } from '@/app/api/admin/accounting/pack/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.object({
  kind: z.enum(['products', 'services']).default('products'),
  /** Ποια είδη· κενό = ό,τι έχει η σελίδα (όλα του τύπου). */
  mtrls: z.array(z.number().int().positive()).max(5000).optional(),
});

/**
 * Φύλλο απογραφής σε Excel: μία γραμμή ανά είδος, με το υπόλοιπο του συστήματος ανά αποθήκη, ΚΕΝΗ
 * στήλη για την καταμέτρηση και τη διαφορά ως τύπο — ώστε να συμπληρώνεται στο χέρι και να βγαίνει
 * αμέσως η απόκλιση. Τα δεδομένα είναι ακριβώς αυτά της λίστας (ίδιο loadItemRows).
 */
export async function POST(req: Request) {
  await requirePermission('metadata.read');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid_body', message: 'Άκυρα στοιχεία εξαγωγής.' }, { status: 400 });
  const { kind, mtrls } = parsed.data;

  const [rows, whs] = await Promise.all([loadItemRows(kind), kind === 'products' ? warehouses() : Promise.resolve([])]);
  const wanted = mtrls?.length ? new Set(mtrls) : null;
  const picked = wanted ? rows.filter((r) => wanted.has(r.mtrl)) : rows;

  const now = new Date();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Atelier by Damask';
  wb.created = now;
  const ws = wb.addWorksheet('Απογραφή');

  ws.columns = [
    { header: 'Κωδικός', key: 'code', width: 18 },
    { header: 'Barcode / EAN', key: 'code1', width: 18 },
    { header: 'Περιγραφή', key: 'name', width: 46 },
    { header: 'Κατηγορία', key: 'group', width: 24 },
    ...whs.map((w) => ({ header: w.name, key: `wh_${w.id}`, width: 14, style: { numFmt: '#,##0.###' } })),
    { header: 'Σύνολο συστήματος', key: 'total', width: 18, style: { numFmt: '#,##0.###' } },
    { header: 'Καταμέτρηση', key: 'counted', width: 14, style: { numFmt: '#,##0.###' } },
    { header: 'Διαφορά', key: 'diff', width: 12, style: { numFmt: '#,##0.###' } },
    { header: 'Τελ. τιμή αγοράς', key: 'lastCost', width: 16, style: { numFmt: '#,##0.00" €"' } },
    { header: 'Προμηθευτής τελ. αγοράς', key: 'supplier', width: 30 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  const totalCol = ws.getColumn('total').letter;
  const countedCol = ws.getColumn('counted').letter;

  for (const r of picked) {
    const stock = r.stock ?? {};
    const total = Object.values(stock).reduce((a, b) => a + b, 0);
    const line = ws.addRow({
      code: r.code,
      code1: r.code1 ?? '',
      name: r.name,
      group: r.group?.path ?? '',
      ...Object.fromEntries(whs.map((w) => [`wh_${w.id}`, stock[w.id] ?? 0])),
      total,
      counted: null,
      // Η διαφορά βγαίνει μόνη της μόλις γραφτεί η καταμέτρηση — κενή όσο η καταμέτρηση είναι κενή.
      diff: { formula: `IF(${countedCol}${ws.rowCount + 1}="","",${countedCol}${ws.rowCount + 1}-${totalCol}${ws.rowCount + 1})` },
      lastCost: r.lastBuy?.cost ?? null,
      supplier: r.lastBuy?.supplier ?? '',
    });
    line.getCell('counted').border = { bottom: { style: 'thin' }, top: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
  }

  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

  const day = now.toISOString().slice(0, 10);
  const label = kind === 'services' ? 'υπηρεσίες' : 'είδη';
  const buffer = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': attachment(`απογραφή ${label} ${day}.xlsx`, `apografi-${kind}-${day}.xlsx`),
      'Cache-Control': 'no-store',
    },
  });
}
