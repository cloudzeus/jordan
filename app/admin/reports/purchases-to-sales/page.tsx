import { FiTrendingUp } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { purchaseToSalesReport } from '@/lib/reports/purchase-to-sales';
import { getSetting } from '@/lib/settings';
import { PurchaseToSalesReport } from '@/components/admin/purchase-to-sales-report';
import { ReportExportLink } from '@/components/admin/report-export-link';

export const dynamic = 'force-dynamic';

/**
 * «Αγορές → Πωλήσεις»: τι προϊόντα αγοράσαμε και τι από αυτά βγήκε σε πώληση — σε ποιον πελάτη και
 * ποιο έργο, και τι μένει να τιμολογηθεί. Όλα από τον καθρέφτη παραστατικών: καμία κλήση στο
 * SoftOne στο άνοιγμα της σελίδας. Το `?year=` φιλτράρει οικονομικό έτος στον server, ώστε τα
 * σύνολα να βγαίνουν σωστά (όχι κόβοντας γραμμές στον browser).
 */
export default async function PurchasesToSalesReportPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  await requirePermission('metadata.read');
  const { year: yearParam } = await searchParams;
  const asked = Number(yearParam);
  const [report, grouping] = await Promise.all([
    purchaseToSalesReport({ year: Number.isInteger(asked) ? asked : null }),
    // Προσωρινός έλεγχος διπλοκαταχωρημένων ειδών· κλείνει από τις ρυθμίσεις όταν ολοκληρωθεί.
    getSetting<boolean>('reports.itemGrouping', true),
  ]);
  const { totals, year, asOf } = report;

  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = asOf
    ? new Date(asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiTrendingUp />}
        title="Αγορές → Πωλήσεις"
        description={
          `${year ?? 'Όλα τα έτη'} · ${totals.items.toLocaleString('el-GR')} προϊόντα αγορασμένα`
          + ` · ${(totals.byState.full + totals.byState.partial).toLocaleString('el-GR')} βγήκαν σε πώληση`
          + (totals.suggestedValue > 0 ? ` · ${eur.format(totals.suggestedValue)} προς τιμολόγηση` : '')
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href={`/api/admin/reports/purchases-to-sales/export${year ? `?year=${year}` : ''}`} />}
        helpAnchor="purchases-to-sales"
      />
      <PurchaseToSalesReport report={report} grouping={grouping !== false} />
    </div>
  );
}
