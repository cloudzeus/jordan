import { FiClock } from 'react-icons/fi';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { ScheduledTasksPanel } from '@/components/admin/scheduled-tasks-panel';
import { listTasks } from '@/lib/scheduled-tasks/runner';

export const dynamic = 'force-dynamic';

export default async function ScheduledTasksPage() {
  await requirePermission('system.settings');
  const tasks = await listTasks();
  return (
    <div className="w-full max-w-6xl">
      <PageHeader
        icon={<FiClock />}
        title="Προγραμματισμένες εργασίες"
        description="Τρέχουν μόνες τους μέσα στην εφαρμογή, σε ώρα Ελλάδας — χωρίς cron στον server. Κάθε εργασία τρέχει μία τη φορά, ακόμη κι αν σηκώνονται πολλά αντίγραφα."
        helpAnchor="scheduled-tasks"
      />
      <ScheduledTasksPanel initial={tasks} canManage generatedAt={new Date().toISOString()} />
    </div>
  );
}
