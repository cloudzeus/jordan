import { FiAlertTriangle } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { overpaymentsReport } from '@/lib/reports/overpayments';
import { OverpaymentsReport } from '@/components/admin/overpayments-report';

export const dynamic = 'force-dynamic';

/** Ποιος πελάτης ή έργο έχει βάλει περισσότερα χρήματα απ’ όσα παραστατικά του κόψαμε. */
export default async function OverpaymentsReportPage() {
  await requirePermission('metadata.read');
  const report = await overpaymentsReport();
  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = report.asOf
    ? new Date(report.asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiAlertTriangle />}
        title="Πλήρωσαν παραπάνω"
        description={
          `${report.rows.length.toLocaleString('el-GR')} πελάτες με περίσσευμα`
          + ` · ${eur.format(report.totals.diff)} προκαταβολές χωρίς παραστατικό`
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href="/api/admin/reports/overpayments/export" />}
        helpAnchor="overpayments"
      />
      <OverpaymentsReport report={report} />
    </div>
  );
}
