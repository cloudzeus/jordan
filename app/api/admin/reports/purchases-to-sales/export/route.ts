import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { purchaseToSalesReport } from '@/lib/reports/purchase-to-sales';
import { RESOLUTION_LABEL, SOLD_STATE_LABEL } from '@/lib/reports/purchase-to-sales-core';
import { addSheet, xlsxResponse, MONEY, QTY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** «Αγορές → Πωλήσεις» σε Excel: τα προϊόντα, οι εκκρεμότητες ανά έργο, και οι ενώσεις κωδικών. */
export async function GET(request: Request) {
  await requirePermission('metadata.read');
  const asked = Number(new URL(request.url).searchParams.get('year'));
  const year = Number.isInteger(asked) ? asked : null;
  const report = await purchaseToSalesReport({ year });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  addSheet(wb, 'Προϊόντα',
    [
      { header: 'Κωδικός', key: 'code', width: 18 },
      { header: 'Προϊόν', key: 'name', width: 44 },
      { header: 'Μονάδα', key: 'unit', width: 10 },
      { header: 'Αγοράστηκαν', key: 'purchasedQty', width: 13, numFmt: QTY },
      { header: 'Αξία αγορών', key: 'purchasedValue', width: 15, numFmt: MONEY },
      { header: 'Πουλήθηκαν', key: 'soldQty', width: 13, numFmt: QTY },
      { header: 'Αξία πωλήσεων', key: 'soldValue', width: 15, numFmt: MONEY },
      { header: 'Κατάσταση', key: 'state', width: 18 },
      { header: '% πουλημένο', key: 'soldPct', width: 13 },
      { header: 'Κόστος μονάδας', key: 'unitCost', width: 15, numFmt: MONEY },
      { header: 'Κέρδος', key: 'margin', width: 15, numFmt: MONEY },
      { header: 'Μένει στο ράφι', key: 'stillOwnedValue', width: 16, numFmt: MONEY },
      { header: 'Προς τιμολόγηση', key: 'suggestedValue', width: 16, numFmt: MONEY },
      { header: 'Προμηθευτές', key: 'suppliers', width: 40 },
      { header: 'Πελάτες', key: 'customers', width: 40 },
      { header: 'Έργα', key: 'projects', width: 40 },
      { header: 'Τελευταία αγορά', key: 'lastPurchase', width: 15 },
      { header: 'Τελευταία πώληση', key: 'lastSale', width: 15 },
    ],
    report.rows.map((r) => ({
      code: r.code, name: r.name, unit: r.unit ?? '',
      purchasedQty: r.purchasedQty, purchasedValue: r.purchasedValue,
      soldQty: r.soldQty, soldValue: r.soldValue,
      state: SOLD_STATE_LABEL[r.state], soldPct: r.soldPct / 100,
      unitCost: r.unitCost ?? '', margin: r.margin ?? '', stillOwnedValue: r.stillOwnedValue,
      suggestedValue: r.suggestedValue,
      suppliers: r.suppliers.join(' · '), customers: r.customers.join(' · '), projects: r.projects.join(' · '),
      lastPurchase: r.lastPurchase ?? '', lastSale: r.lastSale ?? '',
    })),
    {
      code: 'Σύνολο',
      purchasedValue: report.totals.purchasedValue,
      soldValue: report.totals.soldValue,
      suggestedValue: report.totals.suggestedValue,
    },
  );

  addSheet(wb, 'Εκκρεμότητες',
    [
      { header: 'Κωδικός', key: 'code', width: 18 },
      { header: 'Προϊόν', key: 'name', width: 44 },
      { header: 'Έργο', key: 'project', width: 36 },
      { header: 'Υπόλοιπο', key: 'openQty', width: 13, numFmt: QTY },
      { header: 'Μονάδα', key: 'unit', width: 10 },
      { header: 'Αξία', key: 'value', width: 15, numFmt: MONEY },
      { header: 'Τακτοποίηση', key: 'resolved', width: 26 },
    ],
    report.rows.flatMap((r) => r.remainders.map((rm) => ({
      code: r.code, name: r.name, project: rm.label, openQty: rm.openQty, unit: r.unit ?? '',
      value: rm.suggestedValue ?? '', resolved: rm.resolved ? RESOLUTION_LABEL[rm.resolved.kind] : '',
    }))),
    { code: 'Σύνολο', value: report.totals.suggestedValue },
  );

  const merged = [...new Set(report.rows.map((r) => r.family).filter((f) => f != null))]
    .flatMap((f) => [f.merged, ...(f.mergedOthers ?? [])].filter((m) => m != null));
  if (merged.length) {
    addSheet(wb, 'Ενωμένοι κωδικοί',
      [
        { header: 'Κωδικοί', key: 'codes', width: 44 },
        { header: 'Κωδικός που μένει', key: 'primaryCode', width: 20 },
        { header: 'Μονάδα', key: 'unit', width: 10 },
        { header: 'Αγοράστηκαν', key: 'purchasedQty', width: 13, numFmt: QTY },
        { header: 'Πουλήθηκαν', key: 'soldQty', width: 13, numFmt: QTY },
        { header: 'Μένουν', key: 'openQty', width: 12, numFmt: QTY },
        { header: 'Αξία', key: 'openValue', width: 15, numFmt: MONEY },
      ],
      merged.map((m) => ({
        codes: m.codes.join(' + '), primaryCode: m.primaryCode, unit: m.unit ?? '',
        purchasedQty: m.purchasedQty, soldQty: m.soldQty, openQty: m.openQty, openValue: m.openValue,
      })),
    );
  }

  return xlsxResponse(wb, year ? `agores-poliseis-${year}` : 'agores-poliseis');
}
