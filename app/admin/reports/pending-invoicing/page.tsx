import { FiFileText } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { pendingInvoicingReport } from '@/lib/reports/pending-invoicing';
import { totalsOf } from '@/lib/reports/pending-invoicing-core';
import { PendingInvoicingReport } from '@/components/admin/pending-invoicing-report';
import { ReportExportLink } from '@/components/admin/report-export-link';

export const dynamic = 'force-dynamic';

/**
 * «Προς τιμολόγηση»: τι παραδόθηκε ή αγοράστηκε για έργο και δεν έχει τιμολογηθεί — ανά έργο και
 * πελάτη, με προτεινόμενη τιμή και εξαγωγή σε Excel. Όλα από τον καθρέφτη· το SoftOne δεν γράφεται.
 */
export default async function PendingInvoicingReportPage() {
  await requirePermission('metadata.read');
  const report = await pendingInvoicingReport();
  const totals = totalsOf(report.groups);

  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = report.asOf
    ? new Date(report.asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiFileText />}
        title="Προς τιμολόγηση"
        description={
          `${totals.docs.toLocaleString('el-GR')} δελτία χωρίς τιμολόγιο · ${eur.format(totals.amount)}`
          + (totals.withoutProject > 0 ? ` · ${totals.withoutProject} χωρίς έργο` : '')
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href="/api/admin/reports/pending-invoicing/export" />}
        helpAnchor="pending-invoicing"
      />
      <PendingInvoicingReport report={report} />
    </div>
  );
}
