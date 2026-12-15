import { NextResponse } from 'next/server';
import { buildZipStream, loadPack } from '@/lib/accounting-pack-server';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';
import { attachment, parseMonth } from '../shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Ο μήνας κατεβαίνει αρχείο-αρχείο από το Bunny· σε μεγάλο μήνα θέλει χρόνο. */
export const maxDuration = 800;

export async function GET(req: Request) {
  const user = await requirePermission('accounting.export');
  const month = parseMonth(req);
  if (!month) return NextResponse.json({ message: 'Λείπει ή είναι λάθος ο μήνας (YYYY-MM).' }, { status: 400 });

  const { rows, docs, totals } = await loadPack(month);
  await logAudit({
    userId: user.id, userEmail: user.email, action: 'accounting.export', resource: 'AccountingPack',
    resourceId: month, metadata: { format: 'zip', count: totals.count, total: totals.total },
  });

  return new NextResponse(buildZipStream(rows, docs, month), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': attachment(`φάκελος λογιστή ${month}.zip`, `fakelos-logisti-${month}.zip`),
      'Cache-Control': 'no-store',
    },
  });
}
