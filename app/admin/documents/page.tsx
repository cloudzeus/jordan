import { FiFileText } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { docRegister } from '@/lib/doc-register';
import { docMirror } from '@/lib/softone-mirror/read';
import { DocRegisterTabs } from '@/components/admin/doc-register-tabs';

export const dynamic = 'force-dynamic';

/**
 * «Παραστατικά SoftOne» — τι καταχωρήθηκε, από ποιον και πότε, σε tabs ανά ενότητα. Όλα από τον
 * καθρέφτη παραστατικών: καμία κλήση στο SoftOne στο άνοιγμα της σελίδας (μόνο το άνοιγμα μιας
 * γραμμής διαβάζει ζωντανά τις γραμμές της).
 */
export default async function DocumentsPage() {
  const u = await requirePermission('documents.read');
  const [{ rows, truncated, missingUser, noSource, projects }, mirror] = await Promise.all([docRegister(), docMirror()]);
  // Η ανάθεση γράφει στο SoftOne: μόνο όποιος διαχειρίζεται έργα. Χωρίς το δικαίωμα, κανένα combo.
  const canAssign = u.role.key === 'SUPER_ADMIN' || u.permissionKeys.has('projects.manage');

  const asOf = mirror.syncedAt
    ? mirror.syncedAt.toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiFileText />}
        title="Παραστατικά SoftOne"
        description={
          `${rows.length.toLocaleString('el-GR')} καταχωρίσεις`
          + (truncated ? ' (οι πιο πρόσφατες)' : '')
          + (noSource > 0 ? ` · ${noSource.toLocaleString('el-GR')} χωρίς πηγή μετασχηματισμού` : '')
          + (asOf ? ` · στοιχεία ${asOf}` : ' · ο καθρέφτης δεν έχει συγχρονιστεί ακόμη')
        }
        helpAnchor="doc-register"
      />
      <DocRegisterTabs rows={rows} truncated={truncated} missingUser={missingUser} projects={canAssign ? projects : []} />
    </div>
  );
}
