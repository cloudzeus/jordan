import { FiRefreshCw } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { balancesReport } from '@/lib/reports/balances';
import { BalancesReport } from '@/components/admin/balances-report';

export const dynamic = 'force-dynamic';

/** «Υπόλοιπα»: τι μας χρωστάνε οι πελάτες και τι χρωστάμε στους προμηθευτές, με παλαίωση. */
export default async function BalancesReportPage({ searchParams }: {
  searchParams: Promise<{ year?: string }>;
}) {
  await requirePermission('metadata.read');
  const asked = Number((await searchParams).year);
  const report = await balancesReport(Number.isInteger(asked) ? asked : null);
  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = report.asOf
    ? new Date(report.asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiRefreshCw />}
        title="Υπόλοιπα"
        description={
          `${report.year ? `Κλείσιμο ${report.year}` : 'Όλες οι χρήσεις'}`
          + ` · μας χρωστάνε ${eur.format(report.customerTotals.balance)}`
          + ` · χρωστάμε ${eur.format(report.supplierTotals.balance)}`
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href={`/api/admin/reports/balances/export${report.year ? `?year=${report.year}` : ''}`} />}
        helpAnchor="balances"
      />
      <BalancesReport report={report} />
    </div>
  );
}
