import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';
import { RESOLUTION_LABEL, type ResolutionKind } from '@/lib/reports/purchase-to-sales-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KINDS: ResolutionKind[] = ['IN_CONTRACT', 'WRITE_OFF', 'IGNORE'];

/**
 * Τακτοποιεί μια εκκρεμότητα χωρίς τιμολόγιο: μπήκε στη συνολική τιμή του έργου, γράφτηκε στις
 * απώλειες ή ήταν λάθος καταχώρηση. `kind: null` την ξανανοίγει. Το SoftOne ΔΕΝ αλλάζει.
 */
export async function POST(req: Request) {
  const user = await requirePermission('metadata.read');
  const body = (await req.json().catch(() => null)) as { mtrl?: unknown; prjc?: unknown; kind?: unknown; note?: unknown } | null;
  const mtrl = Number(body?.mtrl);
  const prjc = body?.prjc == null ? 0 : Number(body.prjc);
  const kind = typeof body?.kind === 'string' ? (body.kind as ResolutionKind) : null;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) || null : null;

  if (!Number.isInteger(mtrl) || mtrl <= 0 || !Number.isInteger(prjc) || prjc < 0) {
    return NextResponse.json({ message: 'Λάθος είδος ή έργο.' }, { status: 400 });
  }
  if (kind !== null && !KINDS.includes(kind)) return NextResponse.json({ message: 'Άγνωστος τρόπος τακτοποίησης.' }, { status: 400 });

  if (kind === null) {
    await prisma.pendingResolution.deleteMany({ where: { mtrl, prjc } });
  } else {
    await prisma.pendingResolution.upsert({
      where: { mtrl_prjc: { mtrl, prjc } },
      create: { mtrl, prjc, kind, note, userId: user.id, userEmail: user.email },
      update: { kind, note, userId: user.id, userEmail: user.email },
    });
  }

  await logAudit({
    userId: user.id, userEmail: user.email,
    action: kind === null ? 'report.pending.reopen' : 'report.pending.resolve',
    resource: 'PendingResolution', resourceId: `${mtrl}:${prjc}`,
    metadata: { kind, label: kind ? RESOLUTION_LABEL[kind] : null, note },
  });
  return NextResponse.json({ ok: true, mtrl, prjc, kind });
}
