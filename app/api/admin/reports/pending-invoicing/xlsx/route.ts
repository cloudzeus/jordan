import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';
import { pendingInvoicingReport } from '@/lib/reports/pending-invoicing';
import {
  AGE_BUCKETS, GROUP_FILTERS, PRICE_SOURCE_LABEL, filterGroups,
  type AgeBucket, type GroupFilter,
} from '@/lib/reports/pending-invoicing-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const money = '#,##0.00 €';
const isAge = (v: string): v is AgeBucket => (AGE_BUCKETS as readonly string[]).includes(v);
const isGroup = (v: string): v is GroupFilter => (GROUP_FILTERS as readonly string[]).includes(v);

/** Ελληνικό όνομα αρχείου, με διαβαστό λατινικό εφεδρικό (όπως ο φάκελος λογιστή). */
const attachment = (name: string, ascii: string) =>
  `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;

/**
 * Η λίστα προς τιμολόγηση σε Excel, με τα ΙΔΙΑ φίλτρα που βλέπει ο χρήστης στην οθόνη — ένα φύλλο
 * με τις γραμμές (μία ανά είδος/δελτίο) και ένα με τα σύνολα ανά έργο/πελάτη.
 */
export async function GET(req: Request) {
  const user = await requirePermission('metadata.read');
  const sp = new URL(req.url).searchParams;
  const age = isAge(sp.get('age') ?? '') ? (sp.get('age') as AgeBucket) : 'all';
  const group = isGroup(sp.get('group') ?? '') ? (sp.get('group') as GroupFilter) : 'all';
  const series = (sp.get('series') ?? '').split(',').map((s) => s.trim()).filter(Boolean);

  const report = await pendingInvoicingReport();
  const groups = filterGroups(report.groups, { group, age, series });

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const ws = wb.addWorksheet('Προς τιμολόγηση');
  ws.columns = [
    { header: 'Έργο / Πελάτης', key: 'group', width: 34 },
    { header: 'Πελάτης', key: 'customer', width: 30 },
    { header: 'Δελτίο', key: 'fincode', width: 15 },
    { header: 'Τύπος', key: 'seriesName', width: 24 },
    { header: 'Ημερομηνία', key: 'date', width: 12 },
    { header: 'Ημέρες', key: 'ageDays', width: 8 },
    { header: 'Κωδικός', key: 'code', width: 18 },
    { header: 'Είδος', key: 'name', width: 40 },
    { header: 'Μονάδα', key: 'unit', width: 9 },
    { header: 'Παραδόθηκαν', key: 'deliveredQty', width: 12 },
    { header: 'Τιμολογήθηκαν', key: 'invoicedQty', width: 13 },
    { header: 'Υπόλοιπο', key: 'openQty', width: 11 },
    { header: 'Τιμή', key: 'unitPrice', width: 11, style: { numFmt: money } },
    { header: 'Πηγή τιμής', key: 'priceSource', width: 26 },
    { header: 'Αξία', key: 'amount', width: 13, style: { numFmt: money } },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const g of groups) {
    for (const d of g.docs) {
      for (const l of d.lines) {
        ws.addRow({
          group: g.label,
          customer: d.customer ?? '',
          fincode: d.fincode,
          seriesName: d.seriesName ?? `Σειρά ${d.series}`,
          date: d.date ? d.date.slice(0, 10) : '',
          ageDays: d.ageDays,
          code: l.code,
          name: l.name,
          unit: l.unit ?? '',
          deliveredQty: l.deliveredQty,
          invoicedQty: l.invoicedQty,
          openQty: l.openQty,
          unitPrice: l.unitPrice ?? null,
          priceSource: PRICE_SOURCE_LABEL[l.priceSource],
          amount: l.amount ?? null,
        });
      }
    }
  }
  ws.autoFilter = { from: 'A1', to: { row: 1, column: ws.columns.length } };

  const sum = wb.addWorksheet('Σύνολα ανά έργο');
  sum.columns = [
    { header: 'Έργο / Πελάτης', key: 'label', width: 40 },
    { header: 'Δελτία', key: 'docs', width: 9 },
    { header: 'Γραμμές', key: 'lines', width: 9 },
    { header: 'Παλαιότερο', key: 'oldest', width: 12 },
    { header: 'Ημέρες', key: 'age', width: 8 },
    { header: 'Γραμμές χωρίς τιμή', key: 'unpriced', width: 17 },
    { header: 'Αξία προς τιμολόγηση', key: 'amount', width: 20, style: { numFmt: money } },
  ];
  sum.getRow(1).font = { bold: true };
  for (const g of groups) {
    sum.addRow({
      label: g.label, docs: g.docCount, lines: g.lineCount,
      oldest: g.oldest ? g.oldest.slice(0, 10) : '', age: g.ageDays,
      unpriced: g.unpricedLines, amount: g.amount,
    });
  }
  const total = sum.addRow({ label: 'Σύνολο', docs: groups.reduce((s, g) => s + g.docCount, 0), amount: groups.reduce((s, g) => s + g.amount, 0) });
  total.font = { bold: true };

  const file = await wb.xlsx.writeBuffer();
  await logAudit({
    userId: user.id, userEmail: user.email, action: 'reports.pending-invoicing.export',
    resource: 'Report', resourceId: 'pending-invoicing', metadata: { group, age, series: series.join(','), groups: groups.length },
  });

  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': attachment(`προς τιμολόγηση ${day}.xlsx`, `pros-timologisi-${day}.xlsx`),
      'Cache-Control': 'no-store',
    },
  });
}
