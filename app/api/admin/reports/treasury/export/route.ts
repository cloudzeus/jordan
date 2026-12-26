import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { treasuryReport } from '@/lib/reports/treasury';
import { SORT_LABEL } from '@/lib/reports/treasury-core';
import { addSheet, xlsxResponse, MONEY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ταμειακά σε Excel: λογαριασμοί, μήνας προς μήνα, και οι τελευταίες κινήσεις. */
export async function GET(request: Request) {
  await requirePermission('metadata.read');
  const asked = Number(new URL(request.url).searchParams.get('year'));
  const report = await treasuryReport(Number.isInteger(asked) ? asked : null);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  addSheet(
    wb,
    'Λογαριασμοί',
    [
      { header: 'Λογαριασμός', key: 'name', width: 40 },
      { header: 'Είδος', key: 'sort', width: 12 },
      { header: 'Άνοιγμα', key: 'opening', width: 16, numFmt: MONEY },
      { header: 'Καταθέσεις', key: 'deposits', width: 16, numFmt: MONEY },
      { header: 'Αναλήψεις', key: 'withdrawals', width: 16, numFmt: MONEY },
      { header: 'Υπόλοιπο', key: 'balance', width: 16, numFmt: MONEY },
      { header: 'Κινήσεις', key: 'moves', width: 10 },
      { header: 'Τελευταία', key: 'lastMove', width: 14 },
    ],
    report.accounts.map((a) => ({ ...a, sort: SORT_LABEL[a.sort], lastMove: a.lastMove ?? '' })),
    {
      name: 'Σύνολο',
      opening: report.totals.opening,
      deposits: report.totals.deposits,
      withdrawals: report.totals.withdrawals,
      balance: report.totals.balance,
    },
  );

  addSheet(
    wb,
    'Μήνας προς μήνα',
    [
      { header: 'Μήνας', key: 'month', width: 12 },
      { header: 'Καταθέσεις', key: 'deposits', width: 16, numFmt: MONEY },
      { header: 'Αναλήψεις', key: 'withdrawals', width: 16, numFmt: MONEY },
      { header: 'Διαφορά', key: 'net', width: 16, numFmt: MONEY },
    ],
    report.months,
  );

  addSheet(
    wb,
    'Κινήσεις',
    [
      { header: 'Ημερομηνία', key: 'date', width: 13 },
      { header: 'Παραστατικό', key: 'fincode', width: 16 },
      { header: 'Τύπος', key: 'seriesName', width: 26 },
      { header: 'Λογαριασμός', key: 'account', width: 32 },
      { header: 'Από / προς', key: 'party', width: 36 },
      { header: 'Ποσό', key: 'value', width: 16, numFmt: MONEY },
    ],
    report.recent.map((m) => ({
      ...m,
      date: m.date ?? '',
      seriesName: m.seriesName ?? '',
      party: m.party ?? '',
    })),
  );

  return xlsxResponse(wb, report.year ? `tameiaka-${report.year}` : 'tameiaka');
}
