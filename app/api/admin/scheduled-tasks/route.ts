import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { listTasks } from '@/lib/scheduled-tasks/runner';

export const dynamic = 'force-dynamic';

export async function GET() {
  await requirePermission('system.settings');
  return NextResponse.json({ tasks: await listTasks() });
}
