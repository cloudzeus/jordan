import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { balancesReport } from '@/lib/reports/balances';
import { BUCKET_LABEL, type BalanceRow } from '@/lib/reports/balances-core';
import { addSheet, xlsxResponse, MONEY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const columns = (who: string) => [
  { header: who, key: 'name', width: 40 },
  { header: 'Κωδικός', key: 'code', width: 14 },
  { header: 'Χρεώθηκε', key: 'charged', width: 16, numFmt: MONEY },
  { header: 'Πληρώθηκε', key: 'paid', width: 16, numFmt: MONEY },
  { header: 'Υπόλοιπο', key: 'balance', width: 16, numFmt: MONEY },
  ...BUCKET_LABEL.map((b, i) => ({ header: b, key: `b${i}`, width: 14, numFmt: MONEY })),
  { header: 'Παλαιότερο ανοιχτό', key: 'oldest', width: 18 },
  { header: 'Ημέρες', key: 'ageDays', width: 10 },
  { header: 'Τελευταία πληρωμή', key: 'lastPayment', width: 18 },
];

const toRow = (r: BalanceRow) => ({
  name: r.name, code: r.code, charged: r.charged, paid: r.paid, balance: r.balance,
  ...Object.fromEntries(r.buckets.map((b, i) => [`b${i}`, b])),
  oldest: r.oldest ?? '', ageDays: r.ageDays, lastPayment: r.lastPayment ?? '',
});

/** Υπόλοιπα σε Excel: ένα φύλλο για όσα μας χρωστάνε, ένα για όσα χρωστάμε. */
export async function GET(request: Request) {
  await requirePermission('metadata.read');
  const asked = Number(new URL(request.url).searchParams.get('year'));
  const report = await balancesReport(Number.isInteger(asked) ? asked : null);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  addSheet(wb, 'Μας χρωστάνε', columns('Πελάτης'), report.customers.map(toRow), {
    name: 'Σύνολο', charged: report.customerTotals.charged, paid: report.customerTotals.paid,
    balance: report.customerTotals.balance,
    ...Object.fromEntries(report.customerTotals.buckets.map((b, i) => [`b${i}`, b])),
  });
  addSheet(wb, 'Χρωστάμε', columns('Προμηθευτής'), report.suppliers.map(toRow), {
    name: 'Σύνολο', charged: report.supplierTotals.charged, paid: report.supplierTotals.paid,
    balance: report.supplierTotals.balance,
    ...Object.fromEntries(report.supplierTotals.buckets.map((b, i) => [`b${i}`, b])),
  });

  return xlsxResponse(wb, report.year ? `ypoloipa-${report.year}` : 'ypoloipa');
}
