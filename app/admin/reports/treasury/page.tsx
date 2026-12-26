import { FiDollarSign } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { treasuryReport } from '@/lib/reports/treasury';
import { TreasuryReport } from '@/components/admin/treasury-report';

export const dynamic = 'force-dynamic';

/** «Ταμειακά»: τράπεζες και ταμείο — τι πρέπει να έχω, τι μπήκε και τι βγήκε. */
export default async function TreasuryReportPage() {
  await requirePermission('metadata.read');
  const report = await treasuryReport();
  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = report.asOf
    ? new Date(report.asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiDollarSign />}
        title="Ταμειακά"
        description={
          `${eur.format(report.totals.balance)} σε ${report.totals.accounts} λογαριασμούς`
          + ` · ${eur.format(report.totals.deposits)} καταθέσεις · ${eur.format(report.totals.withdrawals)} αναλήψεις`
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href="/api/admin/reports/treasury/export" />}
        helpAnchor="treasury"
      />
      <TreasuryReport report={report} />
    </div>
  );
}
