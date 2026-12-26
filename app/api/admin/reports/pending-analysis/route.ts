import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { pendingAnalysis } from '@/lib/reports/pending-analysis';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Όλη η ιστορία μιας εκκρεμότητας σε μία κλήση, για το modal της ανάλυσης. Μόνο ανάγνωση. */
export async function GET(req: Request) {
  await requirePermission('metadata.read');
  const sp = new URL(req.url).searchParams;
  const mtrl = Number(sp.get('mtrl'));
  const prjcRaw = sp.get('prjc');
  const prjc = prjcRaw && prjcRaw !== 'null' ? Number(prjcRaw) : null;
  if (!Number.isInteger(mtrl) || mtrl <= 0) return NextResponse.json({ message: 'Λάθος είδος.' }, { status: 400 });

  const qty = Number(sp.get('openQty'));
  const val = Number(sp.get('openValue'));
  const reported = Number.isFinite(qty) && Number.isFinite(val) ? { openQty: qty, openValue: val } : undefined;
  const data = await pendingAnalysis(mtrl, prjc != null && Number.isInteger(prjc) ? prjc : null, reported);
  if (!data) return NextResponse.json({ message: 'Το είδος δεν υπάρχει στον καθρέφτη.' }, { status: 404 });
  return NextResponse.json(data);
}
