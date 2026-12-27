import { FiClipboard } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { StocktakeImport } from '@/components/admin/stocktake-import';

export const dynamic = 'force-dynamic';

/** «Φυσική απογραφή»: ανέβασμα του συμπληρωμένου απογραφικού, διαφορές, και καταχώρηση στο SoftOne. */
export default async function StocktakePage() {
  await requirePermission('metadata.read');
  return (
    <div className="w-full">
      <PageHeader
        icon={<FiClipboard />}
        title="Φυσική απογραφή"
        description="Ανεβάστε το συμπληρωμένο απογραφικό για να δείτε τις διαφορές και να τις καταχωρήσετε στο SoftOne."
        actions={<ReportExportLink href="/api/admin/reports/warehouse/stocktake" label="Κατέβασμα απογραφικού" />}
        helpAnchor="stocktake"
      />
      <StocktakeImport today={new Date().toISOString().slice(0, 10)} />
    </div>
  );
}
