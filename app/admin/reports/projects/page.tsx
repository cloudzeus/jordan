import { FiBriefcase } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ReportExportLink } from '@/components/admin/report-export-link';
import { projectsReport } from '@/lib/reports/projects';
import { ProjectsReport } from '@/components/admin/projects-report';

export const dynamic = 'force-dynamic';

/** «Καρτέλα έργου»: έσοδα, κόστος, περιθώριο και ταμείο ανά έργο, από τον καθρέφτη. */
export default async function ProjectsReportPage({ searchParams }: {
  searchParams: Promise<{ year?: string }>;
}) {
  await requirePermission('metadata.read');
  const asked = Number((await searchParams).year);
  const report = await projectsReport(Number.isInteger(asked) ? asked : null);
  const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const when = report.asOf
    ? new Date(report.asOf).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiBriefcase />}
        title="Καρτέλα έργου"
        description={
          `${report.year ? `Χρήση ${report.year}` : 'Όλες οι χρήσεις'}`
          + ` · ${report.totals.projects} έργα`
          + ` · τιμολογήθηκαν ${eur.format(report.totals.revenue)}`
          + ` · περιθώριο ${eur.format(report.totals.margin)}`
          + (when ? ` · στοιχεία ${when}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        actions={<ReportExportLink href={`/api/admin/reports/projects/export${report.year ? `?year=${report.year}` : ''}`} />}
        helpAnchor="project-card"
      />
      <ProjectsReport report={report} />
    </div>
  );
}
