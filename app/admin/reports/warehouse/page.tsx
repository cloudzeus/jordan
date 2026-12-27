import { FiArchive } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { warehouseReport } from '@/lib/reports/warehouse';
import { WarehouseReport } from '@/components/admin/warehouse-report';

export const dynamic = 'force-dynamic';

/** «Αποθήκη»: ποσότητες και αξία κόστους ανά προϊόν και ανά αποθήκη, από τον καθρέφτη. */
export default async function WarehouseReportPage() {
  await requirePermission('metadata.read');
  const report = await warehouseReport();
  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = report.asOf
    ? new Date(report.asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiArchive />}
        title="Αποθήκη"
        description={
          `${report.totals.withStock.toLocaleString('el-GR')} είδη στα ράφια`
          + ` · ${eur.format(report.totals.value)} σε κόστος`
          + (report.totals.negative ? ` · ${report.totals.negative} αρνητικά υπόλοιπα` : '')
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={
          <div className="flex items-center gap-1.5">
            <ReportExportLink href="/api/admin/reports/warehouse/stocktake" label="Απογραφικό" />
            <ReportExportLink href="/api/admin/reports/warehouse/export" />
          </div>
        }
        helpAnchor="warehouse-report"
      />
      <WarehouseReport report={report} />
    </div>
  );
}
