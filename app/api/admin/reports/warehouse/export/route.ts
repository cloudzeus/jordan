import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { warehouseReport } from '@/lib/reports/warehouse';
import { addSheet, xlsxResponse, MONEY, QTY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Η αποθήκη σε Excel: ένα φύλλο ανά αποθήκη-σύνοψη και ένα με όλα τα είδη. */
export async function GET() {
  await requirePermission('metadata.read');
  const report = await warehouseReport();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  addSheet(wb, 'Ανά αποθήκη',
    [
      { header: 'Αποθήκη', key: 'name', width: 28 },
      { header: 'Κωδικός', key: 'id', width: 10 },
      { header: 'Είδη', key: 'items', width: 10 },
      { header: 'Ποσότητα', key: 'qty', width: 14, numFmt: QTY },
      { header: 'Αξία', key: 'value', width: 16, numFmt: MONEY },
    ],
    report.perWhouse.filter((w) => w.items > 0),
    { name: 'Σύνολο', items: report.totals.withStock, qty: report.totals.qty, value: report.totals.value },
  );

  const whouses = report.warehouses.filter((w) => report.perWhouse.find((p) => p.id === w.id)?.items);
  addSheet(wb, 'Προϊόντα',
    [
      { header: 'Κωδικός', key: 'code', width: 18 },
      { header: 'Προϊόν', key: 'name', width: 46 },
      { header: 'Μονάδα', key: 'unit', width: 10 },
      ...whouses.map((w) => ({ header: w.name, key: `w${w.id}`, width: 12, numFmt: QTY })),
      { header: 'Σύνολο', key: 'qty', width: 12, numFmt: QTY },
      { header: 'Κόστος', key: 'cost', width: 12, numFmt: MONEY },
      { header: 'Πηγή κόστους', key: 'costSource', width: 16 },
      { header: 'Αξία', key: 'value', width: 16, numFmt: MONEY },
      { header: 'Τελευταία κίνηση', key: 'lastMove', width: 16 },
    ],
    report.rows.map((r) => ({
      code: r.code, name: r.name, unit: r.unit ?? '',
      ...Object.fromEntries(whouses.map((w) => [`w${w.id}`, r.byWhouse[w.id] ?? 0])),
      qty: r.qty, cost: r.cost ?? '',
      costSource: r.costSource === 'purchases' ? 'αγορές' : r.costSource === 'catalog' ? 'τιμοκατάλογος' : '—',
      value: r.value, lastMove: r.lastMove ?? '',
    })),
    { code: 'Σύνολο', qty: report.totals.qty, value: report.totals.value },
  );

  return xlsxResponse(wb, 'apothiki');
}
