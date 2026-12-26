import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { pendingInvoicingReport } from '@/lib/reports/pending-invoicing';
import { PRICE_SOURCE_LABEL } from '@/lib/reports/pending-invoicing-core';
import { addSheet, xlsxResponse, MONEY, QTY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** «Προς τιμολόγηση» σε Excel: σύνοψη ανά ομάδα, κάθε δελτίο, και γραμμή-γραμμή. */
export async function GET() {
  await requirePermission('metadata.read');
  const report = await pendingInvoicingReport();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  addSheet(wb, 'Ομάδες',
    [
      { header: 'Ομάδα', key: 'label', width: 40 },
      { header: 'Είδος', key: 'kind', width: 12 },
      { header: 'Πελάτες', key: 'customers', width: 36 },
      { header: 'Δελτία', key: 'docCount', width: 10 },
      { header: 'Γραμμές', key: 'lineCount', width: 10 },
      { header: 'Ποσότητα', key: 'openQty', width: 14, numFmt: QTY },
      { header: 'Αξία', key: 'amount', width: 16, numFmt: MONEY },
      { header: 'Χωρίς τιμή', key: 'unpricedLines', width: 12 },
      { header: 'Παλαιότερο', key: 'oldest', width: 14 },
      { header: 'Ημέρες', key: 'ageDays', width: 10 },
    ],
    report.groups.map((g) => ({
      label: g.label, kind: g.kind === 'project' ? 'έργο' : 'πελάτης', customers: g.customers.join(' · '),
      docCount: g.docCount, lineCount: g.lineCount, openQty: g.openQty, amount: g.amount,
      unpricedLines: g.unpricedLines, oldest: g.oldest ?? '', ageDays: g.ageDays,
    })),
    {
      label: 'Σύνολο',
      docCount: report.groups.reduce((t, g) => t + g.docCount, 0),
      lineCount: report.groups.reduce((t, g) => t + g.lineCount, 0),
      amount: Math.round(report.groups.reduce((t, g) => t + g.amount, 0) * 100) / 100,
    },
  );

  addSheet(wb, 'Δελτία',
    [
      { header: 'Ομάδα', key: 'group', width: 34 },
      { header: 'Παραστατικό', key: 'fincode', width: 16 },
      { header: 'Τύπος', key: 'seriesName', width: 26 },
      { header: 'Ημερομηνία', key: 'date', width: 13 },
      { header: 'Ημέρες', key: 'ageDays', width: 9 },
      { header: 'Πελάτης', key: 'customer', width: 30 },
      { header: 'Έργο', key: 'project', width: 30 },
      { header: 'Πηγή έργου', key: 'projectFrom', width: 13 },
      { header: 'Ποσότητα', key: 'openQty', width: 13, numFmt: QTY },
      { header: 'Αξία', key: 'amount', width: 15, numFmt: MONEY },
    ],
    report.groups.flatMap((g) => g.docs.map((d) => ({
      group: g.label, fincode: d.fincode, seriesName: d.seriesName ?? d.series, date: d.date ?? '',
      ageDays: d.ageDays, customer: d.customer ?? '', project: d.project ?? '',
      projectFrom: d.projectFrom === 'app' ? 'εφαρμογή' : d.projectFrom === 'softone' ? 'SoftOne' : '',
      openQty: d.openQty, amount: d.amount,
    }))),
  );

  addSheet(wb, 'Γραμμές',
    [
      { header: 'Ομάδα', key: 'group', width: 30 },
      { header: 'Παραστατικό', key: 'fincode', width: 15 },
      { header: 'Κωδικός', key: 'code', width: 18 },
      { header: 'Προϊόν', key: 'name', width: 44 },
      { header: 'Μονάδα', key: 'unit', width: 10 },
      { header: 'Παραδόθηκαν', key: 'deliveredQty', width: 13, numFmt: QTY },
      { header: 'Τιμολογήθηκαν', key: 'invoicedQty', width: 14, numFmt: QTY },
      { header: 'Μένουν', key: 'openQty', width: 12, numFmt: QTY },
      { header: 'Τιμή', key: 'unitPrice', width: 12, numFmt: MONEY },
      { header: 'Πηγή τιμής', key: 'priceSource', width: 22 },
      { header: 'Αξία', key: 'amount', width: 15, numFmt: MONEY },
    ],
    report.groups.flatMap((g) => g.docs.flatMap((d) => d.lines.map((l) => ({
      group: g.label, fincode: d.fincode, code: l.code, name: l.name, unit: l.unit ?? '',
      deliveredQty: l.deliveredQty, invoicedQty: l.invoicedQty, openQty: l.openQty,
      unitPrice: l.unitPrice ?? '', priceSource: PRICE_SOURCE_LABEL[l.priceSource], amount: l.amount ?? '',
    })))),
  );

  addSheet(wb, 'Υλικά έργων',
    [
      { header: 'Έργο', key: 'project', width: 36 },
      { header: 'Πελάτης', key: 'customer', width: 30 },
      { header: 'Κωδικός', key: 'code', width: 18 },
      { header: 'Προϊόν', key: 'name', width: 44 },
      { header: 'Αγοράστηκαν', key: 'boughtQty', width: 13, numFmt: QTY },
      { header: 'Τιμολογήθηκαν', key: 'invoicedQty', width: 14, numFmt: QTY },
      { header: 'Μένουν', key: 'openQty', width: 12, numFmt: QTY },
      { header: 'Κόστος που μένει', key: 'openCost', width: 17, numFmt: MONEY },
    ],
    report.materials.flatMap((m) => m.items.map((i) => ({
      project: `${m.code} · ${m.name}`, customer: m.customer ?? '', code: i.code, name: i.name,
      boughtQty: i.boughtQty, invoicedQty: i.invoicedQty, openQty: i.openQty, openCost: i.openCost,
    }))),
  );

  return xlsxResponse(wb, 'pros-timologisi');
}
