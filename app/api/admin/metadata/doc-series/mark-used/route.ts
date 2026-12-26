import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { markSeriesUsedFromDocuments } from '@/lib/doc-series-usage';

export const dynamic = 'force-dynamic';

// POST — ανάβει το «σε χρήση» σε όσες σειρές έχουν πραγματικά παραστατικά. Δεν σβήνει καμία.
export async function POST() {
  const u = await requirePermission('metadata.manage');
  const r = await markSeriesUsedFromDocuments();
  await logAudit({
    userId: u.id, userEmail: u.email, action: 'doc_series.mark_used', resource: 'doc_series',
    metadata: { marked: r.marked, already: r.already, used: r.used, unknown: r.unknown.length },
  }).catch(() => null);
  return NextResponse.json(r);
}
