import { NextResponse } from 'next/server';
import { buildWorkbook, loadPack } from '@/lib/accounting-pack-server';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';
import { attachment, parseMonth } from '../shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req: Request) {
  const user = await requirePermission('accounting.export');
  const month = parseMonth(req);
  if (!month) return NextResponse.json({ message: 'Λείπει ή είναι λάθος ο μήνας (YYYY-MM).' }, { status: 400 });

  const { rows, totals } = await loadPack(month);
  const file = await buildWorkbook(rows, month);
  await logAudit({
    userId: user.id, userEmail: user.email, action: 'accounting.export', resource: 'AccountingPack',
    resourceId: month, metadata: { format: 'xlsx', count: totals.count, total: totals.total },
  });

  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': attachment(`κατάσταση ${month}.xlsx`, `katastasi-${month}.xlsx`),
      'Cache-Control': 'no-store',
    },
  });
}
