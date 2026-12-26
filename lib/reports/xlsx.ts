import 'server-only';
import ExcelJS from 'exceljs';

export type SheetColumn = { header: string; key: string; width?: number; numFmt?: string };

/**
 * Ένα φύλλο ανά πίνακα, με κεφαλίδα που «παγώνει» και αυτόματο φίλτρο — ο λογιστής ανοίγει το
 * αρχείο και δουλεύει αμέσως, χωρίς να στήσει τίποτα.
 */
export function addSheet(
  wb: ExcelJS.Workbook,
  name: string,
  columns: SheetColumn[],
  rows: Record<string, unknown>[],
  totals?: Record<string, unknown>,
) {
  // Το Excel κόβει στους 31 χαρακτήρες και απαγορεύει : \ / ? * [ ]
  const ws = wb.addWorksheet(name.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31));
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 14 }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of rows) ws.addRow(r);
  if (totals) {
    const row = ws.addRow(totals);
    row.font = { bold: true };
    row.border = { top: { style: 'thin' } };
  }
  for (const c of columns) {
    if (!c.numFmt) continue;
    ws.getColumn(c.key).numFmt = c.numFmt;
  }
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

export const MONEY = '#,##0.00 €';
export const QTY = '#,##0.###';

/** Το αρχείο με όνομα που δείχνει και την ημερομηνία — ο χρήστης κρατά σειρά στα κατεβασμένα. */
export async function xlsxResponse(wb: ExcelJS.Workbook, filename: string): Promise<Response> {
  const buffer = await wb.xlsx.writeBuffer();
  const day = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}-${day}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
