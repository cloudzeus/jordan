import { FiRefreshCw } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { balancesReport } from '@/lib/reports/balances';
import { BalancesReport } from '@/components/admin/balances-report';

export const dynamic = 'force-dynamic';

/** «Υπόλοιπα»: τι μας χρωστάνε οι πελάτες και τι χρωστάμε στους προμηθευτές, με παλαίωση. */
export default async function BalancesReportPage() {
  await requirePermission('metadata.read');
  const report = await balancesReport();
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
          `Μας χρωστάνε ${eur.format(report.customerTotals.balance)}`
          + ` · χρωστάμε ${eur.format(report.supplierTotals.balance)}`
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href="/api/admin/reports/balances/export" />}
        helpAnchor="balances"
      />
      <BalancesReport report={report} />
    </div>
  );
}
