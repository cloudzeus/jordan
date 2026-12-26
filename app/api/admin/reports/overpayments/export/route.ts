import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { overpaymentsReport } from '@/lib/reports/overpayments';
import { addSheet, xlsxResponse, MONEY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Υπερπληρωμές σε Excel: πελάτες, έργα, και κάθε γραμμή πελάτη-έργου αναλυτικά. */
export async function GET() {
  await requirePermission('metadata.read');
  const report = await overpaymentsReport();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  addSheet(wb, 'Πελάτες',
    [
      { header: 'Πελάτης', key: 'name', width: 36 },
      { header: 'Χρεώθηκε', key: 'charged', width: 16, numFmt: MONEY },
      { header: 'Πλήρωσε', key: 'paid', width: 16, numFmt: MONEY },
      { header: 'Περίσσευμα', key: 'diff', width: 16, numFmt: MONEY },
      { header: 'Χωρίς έργο', key: 'unassigned', width: 16, numFmt: MONEY },
      { header: 'Τελευταία είσπραξη', key: 'lastPayment', width: 18 },
    ],
    report.rows.map((r) => ({ ...r, lastPayment: r.lastPayment ?? '' })),
    {
      name: 'Σύνολο', charged: report.totals.charged, paid: report.totals.paid,
      diff: report.totals.diff, unassigned: report.totals.unassigned,
    },
  );

  addSheet(wb, 'Έργα',
    [
      { header: 'Έργο', key: 'label', width: 36 },
      { header: 'Πελάτης', key: 'customer', width: 30 },
      { header: 'Χρεώθηκε', key: 'charged', width: 16, numFmt: MONEY },
      { header: 'Πλήρωσε', key: 'paid', width: 16, numFmt: MONEY },
      { header: 'Περίσσευμα', key: 'diff', width: 16, numFmt: MONEY },
    ],
    report.projects,
  );

  addSheet(wb, 'Ανάλυση',
    [
      { header: 'Πελάτης', key: 'customer', width: 30 },
      { header: 'Έργο', key: 'label', width: 36 },
      { header: 'Χρεώθηκε', key: 'charged', width: 16, numFmt: MONEY },
      { header: 'Πλήρωσε', key: 'paid', width: 16, numFmt: MONEY },
      { header: 'Διαφορά', key: 'diff', width: 16, numFmt: MONEY },
    ],
    report.rows.flatMap((r) => r.projects.map((p) => ({ customer: r.name, ...p }))),
  );

  return xlsxResponse(wb, 'yperpliromes');
}
