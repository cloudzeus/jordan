import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { projectsReport } from '@/lib/reports/projects';
import { projectFlags } from '@/lib/reports/projects-core';
import { addSheet, xlsxResponse, MONEY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Η καρτέλα έργου σε Excel: ένα φύλλο με όλα τα έργα και ένα με ό,τι δεν φορτώθηκε σε έργο —
 * το δεύτερο είναι η λίστα εργασίας, όχι στατιστικό.
 */
export async function GET(request: Request) {
  await requirePermission('metadata.read');
  const asked = Number(new URL(request.url).searchParams.get('year'));
  const report = await projectsReport(Number.isInteger(asked) ? asked : null);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';

  addSheet(wb, 'Έργα',
    [
      { header: 'Κωδικός', key: 'code', width: 12 },
      { header: 'Έργο', key: 'name', width: 42 },
      { header: 'Πελάτης', key: 'customer', width: 32 },
      { header: 'Προσφορά', key: 'quoted', width: 15, numFmt: MONEY },
      { header: 'Παραγγελία', key: 'ordered', width: 15, numFmt: MONEY },
      { header: 'Τιμολογήθηκε', key: 'revenue', width: 15, numFmt: MONEY },
      { header: 'Αγορές', key: 'purchases', width: 15, numFmt: MONEY },
      { header: 'Δαπάνες', key: 'expenses', width: 15, numFmt: MONEY },
      { header: 'Κόστος', key: 'cost', width: 15, numFmt: MONEY },
      { header: 'Περιθώριο', key: 'margin', width: 15, numFmt: MONEY },
      { header: 'Περιθώριο %', key: 'marginPct', width: 13 },
      { header: 'Χρεώθηκε (με ΦΠΑ)', key: 'charged', width: 18, numFmt: MONEY },
      { header: 'Εισπράχθηκε', key: 'received', width: 16, numFmt: MONEY },
      { header: 'Πληρωμές', key: 'payments', width: 15, numFmt: MONEY },
      { header: 'Υπόλοιπο πελάτη', key: 'customerBalance', width: 17, numFmt: MONEY },
      { header: 'Παραστατικά', key: 'docs', width: 13 },
      { header: 'Πρώτη κίνηση', key: 'firstDate', width: 14 },
      { header: 'Τελευταία κίνηση', key: 'lastDate', width: 16 },
      { header: 'Έληξε', key: 'closeDate', width: 13 },
      { header: 'Εκκρεμότητες', key: 'flags', width: 46 },
    ],
    report.rows.map((r) => ({
      code: r.code, name: r.name, customer: r.customer ?? '',
      quoted: r.quoted, ordered: r.ordered, revenue: r.revenue,
      purchases: r.purchases, expenses: r.expenses, cost: r.cost,
      margin: r.margin, marginPct: r.marginPct != null ? `${r.marginPct}%` : '—',
      charged: r.charged, received: r.received, payments: r.payments,
      customerBalance: r.customerBalance, docs: r.docs,
      firstDate: r.firstDate ?? '', lastDate: r.lastDate ?? '', closeDate: r.closeDate ?? '',
      flags: projectFlags(r).join(' · '),
    })),
    {
      code: 'Σύνολο',
      quoted: report.totals.quoted, ordered: report.totals.ordered, revenue: report.totals.revenue,
      purchases: report.totals.purchases, expenses: report.totals.expenses, cost: report.totals.cost,
      margin: report.totals.margin,
      marginPct: report.totals.marginPct != null ? `${report.totals.marginPct}%` : '—',
      charged: report.totals.charged, received: report.totals.received, payments: report.totals.payments,
      customerBalance: report.totals.customerBalance,
    },
  );

  addSheet(wb, 'Χωρίς έργο',
    [
      { header: 'Τι', key: 'what', width: 34 },
      { header: 'Ποσό', key: 'value', width: 18, numFmt: MONEY },
      { header: 'Τι πρέπει να γίνει', key: 'todo', width: 62 },
    ],
    [
      { what: 'Αγορές χωρίς έργο', value: report.leak.purchases, todo: 'Φόρτωσε το έργο στη γραμμή ή στην κεφαλή του τιμολογίου αγοράς.' },
      { what: 'Δαπάνες χωρίς έργο', value: report.leak.expenses, todo: 'Καταχώρησε τη δαπάνη με έργο· για γενικά έξοδα χρησιμοποίησε έργο «ΓΕΝΙΚΑ ΕΞΟΔΑ».' },
      { what: 'Πωλήσεις χωρίς έργο', value: report.leak.revenue, todo: 'Συμπλήρωσε το έργο στο τιμολόγιο πώλησης.' },
      { what: 'Εισπράξεις χωρίς έργο', value: report.leak.received, todo: 'Δέσε την είσπραξη με το έργο της, ή αντιστοίχισέ τη από την εφαρμογή.' },
      { what: 'Πληρωμές χωρίς έργο', value: report.leak.payments, todo: 'Δέσε το έμβασμα με το έργο του προμηθευτή.' },
      { what: 'Παραστατικά χωρίς έργο', value: report.leak.docs, todo: 'Πλήθος παραστατικών που χρειάζονται έργο.' },
      { what: 'Έργα χωρίς καμία δαπάνη', value: report.withoutExpenses, todo: 'Όσο μένουν χωρίς δαπάνες, το κόστος τους είναι ελλιπές.' },
    ],
  );

  return xlsxResponse(wb, report.year ? `karteles-ergwn-${report.year}` : 'karteles-ergwn');
}
