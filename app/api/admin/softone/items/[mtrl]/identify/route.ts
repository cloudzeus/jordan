import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { SoftoneError } from '@/lib/softone';
import { classificationOptions } from '@/lib/item-classifications';
import { listAttributes } from '@/lib/item-attributes';
import { readSoftoneItem } from '@/lib/softone-sync/item-edit';
import { identifyItem } from '@/lib/item-web/identify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const mtrlOf = async (params: Promise<{ mtrl: string }>) => {
  const n = Number((await params).mtrl);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// POST — αναζήτηση στο web για barcode, κωδ. εργοστασίου, μάρκα, κατασκευαστή και ομάδα.
// ΔΕΝ αποθηκεύει τίποτα: ο χρήστης εγκρίνει πεδίο-πεδίο στη φόρμα και σώζει με το κουμπί της.
export async function POST(_req: Request, { params }: { params: Promise<{ mtrl: string }> }) {
  const u = await requirePermission('metadata.manage');
  const mtrl = await mtrlOf(params);
  if (!mtrl) return NextResponse.json({ error: 'bad_mtrl', message: 'Μη έγκυρο MTRL' }, { status: 400 });
  try {
    const item = await prisma.softoneItem.findUnique({ where: { mtrl }, select: { code: true, name: true, isService: true } });
    if (!item) return NextResponse.json({ error: 'not_found', message: 'Το είδος δεν βρέθηκε' }, { status: 404 });
    const [rec, opts, attributes] = await Promise.all([
      readSoftoneItem(mtrl),
      classificationOptions(item.isService ? 52 : 51),
      listAttributes(mtrl).catch(() => []),
    ]);
    const category = rec.category ? opts.categories.find((c) => c.id === rec.category)?.name ?? null : null;
    const result = await identifyItem(
      { mtrl, code: item.code, name: rec.name || item.name, name2: rec.name2 || null, category, attributes },
      opts.groups,
      u.id,
    );
    await logAudit({
      userId: u.id, userEmail: u.email, action: 'item.identify', resource: 'softone_item', resourceId: String(mtrl),
      metadata: { found: result.proposals.map((p) => p.field), group: result.group?.name ?? null },
    }).catch(() => null);
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof SoftoneError) return NextResponse.json({ error: 'softone_error', message: e.message }, { status: 502 });
    console.error('[item-identify]', e);
    return NextResponse.json({ error: 'internal_error', message: (e as Error).message }, { status: 500 });
  }
}
