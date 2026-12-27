import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { expenseAccountsReport } from '@/lib/reports/expense-accounts';
import { MONTH_NAMES } from '@/lib/reports/expense-accounts-core';
import { addSheet, xlsxResponse, MONEY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Τα έξοδα ανά λογαριασμό σε Excel — το αρχείο που πάει στον λογιστή.
 *
 * Το πρώτο φύλλο είναι ο πίνακας λογαριασμός × μήνας, με τη στήλη «Δαπάνη;» ώστε να φιλτράρει
 * αμέσως τα ανοίγματα και τους φόρους υπό απόδοση. Το δεύτερο λέει τι ΔΕΝ μπορεί να συμφωνήσει
 * και γιατί, αντί να το αφήσει να λείπει σιωπηλά.
 */
export async function GET(request: Request) {
  await requirePermission('metadata.read');
  const asked = Number(new URL(request.url).searchParams.get('year'));
  const report = await expenseAccountsReport(Number.isInteger(asked) ? asked : null);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  const monthCols = MONTH_NAMES.map((m, i) => ({ header: m, key: `m${i}`, width: 13, numFmt: MONEY }));
  const monthValues = (months: number[]) =>
    Object.fromEntries(months.map((v, i) => [`m${i}`, v]));

  addSheet(wb, 'Έξοδα ανά λογαριασμό',
    [
      { header: 'Λογαριασμός', key: 'account', width: 18 },
      { header: 'Περιγραφή', key: 'name', width: 40 },
      { header: 'Ομάδα', key: 'groupLabel', width: 28 },
      { header: 'Δαπάνη;', key: 'isExpense', width: 10 },
      { header: 'Χρεοπιστώσεις', key: 'codes', width: 34 },
      ...monthCols,
      { header: 'Σύνολο', key: 'net', width: 16, numFmt: MONEY },
      { header: 'ΦΠΑ', key: 'vat', width: 14, numFmt: MONEY },
      { header: 'Παραστατικά', key: 'docs', width: 13 },
    ],
    report.rows.map((r) => ({
      account: r.account,
      name: r.name,
      groupLabel: r.groupLabel,
      isExpense: r.isExpense ? 'ΝΑΙ' : 'όχι',
      codes: r.codes.join(', '),
      ...monthValues(r.months),
      net: r.net,
      vat: r.vat,
      docs: r.docs,
    })),
    {
      account: 'ΣΥΝΟΛΟ',
      name: report.year ? `Χρήση ${report.year}` : 'Όλες οι χρήσεις',
      isExpense: '',
      ...monthValues(report.totals.months),
      net: report.totals.net,
      vat: report.totals.vat,
      docs: report.totals.docs,
    },
  );

  const notes: { θέμα: string; πλήθος: number | string; τι: string }[] = [
    {
      θέμα: 'Δαπάνη ομάδας 6',
      πλήθος: report.totals.expenseNet,
      τι: 'Αυτό είναι το νούμερο που συγκρίνεται με το ισοζύγιο ομάδας 6 του λογιστή. Οτιδήποτε άλλο στο πρώτο φύλλο (ανοίγματα, φόροι υπό απόδοση, λογαριασμοί τάξεως) δεν είναι έξοδο.',
    },
    {
      θέμα: 'Λογαριασμοί χωρίς καμία κίνηση',
      πλήθος: report.unusedAccounts,
      τι: `Από ${report.activeLineItems} ενεργές χρεοπιστώσεις. Όσο μένουν αχρησιμοποίητες, οι αντίστοιχες δαπάνες περνούν εκτός συστήματος ή δεν περνούν καθόλου.`,
    },
    {
      θέμα: 'Χρεοπιστώσεις χωρίς λογαριασμό γενικής λογιστικής',
      πλήθος: report.withoutAccount.length,
      τι: report.withoutAccount.length
        ? `Δεν μπορούν να αντιστοιχιστούν με τα βιβλία: ${report.withoutAccount.map((w) => `${w.code} ${w.name}`).join(' · ')}`
        : 'Καμία — κάθε χρεοπίστωση ξέρει πού γράφεται.',
    },
    {
      θέμα: 'Τι ΔΕΝ περιλαμβάνεται',
      πλήθος: '—',
      τι: 'Η «ανάλυση εξόδων» του SoftOne (παρακρατήσεις, χαρτόσημα) δεν έχει λογαριασμό γενικής λογιστικής στο μητρώο της, άρα δεν μπορεί να συμφωνήσει με ισοζύγιο και μένει έξω. Οι αγορές εμπορευμάτων επίσης: συμφωνούν μέσω του κυκλώματος προμηθευτών.',
    },
    {
      θέμα: 'Πρόσημο',
      πλήθος: '—',
      τι: 'Τα πιστωτικά αφαιρούν. Οι παραγγελίες και οι προσφορές δεν είναι δαπάνη και δεν μετρώνται.',
    },
  ];

  addSheet(wb, 'Σημειώσεις',
    [
      { header: 'Θέμα', key: 'θέμα', width: 44 },
      { header: 'Πλήθος / ποσό', key: 'πλήθος', width: 16 },
      { header: 'Τι σημαίνει', key: 'τι', width: 100 },
    ],
    notes,
  );

  return xlsxResponse(wb, `exoda-ana-logariasmo${report.year ? `-${report.year}` : ''}`);
}
