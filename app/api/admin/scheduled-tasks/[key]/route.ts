import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { listTasks, runTask, updateTask } from '@/lib/scheduled-tasks/runner';

export const dynamic = 'force-dynamic';
// Οι βαριές (συμφωνία καθρέφτη, μητρώα) κρατούν λεπτά: το «Τρέξε τώρα» περιμένει το αποτέλεσμα.
export const maxDuration = 300;

type Ctx = { params: Promise<{ key: string }> };

/** Αλλαγή προγράμματος ή διακόπτη. */
export async function PATCH(req: Request, { params }: Ctx) {
  const u = await requirePermission('system.settings');
  const { key } = await params;
  const body = (await req.json().catch(() => ({}))) as { enabled?: boolean; dailyAt?: string | null; everyMin?: number | null };
  try {
    await updateTask(key, body);
    await logAudit({ userId: u.id, userEmail: u.email, action: 'scheduled-task.update', resource: 'scheduled-task', resourceId: key, metadata: body });
    return NextResponse.json({ ok: true, tasks: await listTasks() });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}

/** «Τρέξε τώρα». */
export async function POST(_req: Request, { params }: Ctx) {
  const u = await requirePermission('system.settings');
  const { key } = await params;
  try {
    const r = await runTask(key, 'manual');
    await logAudit({ userId: u.id, userEmail: u.email, action: 'scheduled-task.run', resource: 'scheduled-task', resourceId: key, metadata: { ok: r.ok, ms: r.ms } });
    return NextResponse.json({ ...r, tasks: await listTasks() });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
