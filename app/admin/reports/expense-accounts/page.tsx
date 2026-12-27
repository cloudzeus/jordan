import { FiBookOpen } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { expenseAccountsReport } from '@/lib/reports/expense-accounts';
import { ExpenseAccountsReport } from '@/components/admin/expense-accounts-report';

export const dynamic = 'force-dynamic';

/** «Έξοδα ανά λογαριασμό»: η κατάσταση που μπαίνει δίπλα στο ισοζύγιο του λογιστή. */
export default async function ExpenseAccountsReportPage({ searchParams }: {
  searchParams: Promise<{ year?: string }>;
}) {
  await requirePermission('metadata.read');
  const asked = Number((await searchParams).year);
  const report = await expenseAccountsReport(Number.isInteger(asked) ? asked : null);
  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = report.asOf
    ? new Date(report.asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiBookOpen />}
        title="Έξοδα ανά λογαριασμό"
        description={
          `${report.year ? `Χρήση ${report.year}` : 'Όλες οι χρήσεις'}`
          + ` · ${report.totals.accounts} λογαριασμοί με κίνηση`
          + ` · δαπάνη ${eur.format(report.totals.expenseNet)}`
          + ` · ${report.totals.docs} παραστατικά`
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href={`/api/admin/reports/expense-accounts/export${report.year ? `?year=${report.year}` : ''}`} />}
        helpAnchor="expense-accounts"
      />
      <ExpenseAccountsReport report={report} />
    </div>
  );
}
