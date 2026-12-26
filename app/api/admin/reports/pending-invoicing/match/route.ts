import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Αντιστοίχιση δελτίου αποστολής με έργο — ΜΟΝΟ μέσα στην εφαρμογή. Το SoftOne δεν αλλάζει:
 * η επιλογή ζει στο `DeliveryProjectMatch` και τροφοδοτεί την αναφορά «Προς τιμολόγηση».
 * `prjc: null` καθαρίζει την αντιστοίχιση.
 */
export async function POST(req: Request) {
  const user = await requirePermission('metadata.read');
  const body = await req.json().catch(() => null) as { findoc?: unknown; prjc?: unknown } | null;
  const findoc = Number(body?.findoc);
  if (!Number.isInteger(findoc) || findoc <= 0) {
    return NextResponse.json({ message: 'Λείπει το παραστατικό.' }, { status: 400 });
  }
  const prjc = body?.prjc == null ? null : Number(body.prjc);
  if (prjc != null && (!Number.isInteger(prjc) || prjc <= 0)) {
    return NextResponse.json({ message: 'Λάθος έργο.' }, { status: 400 });
  }

  const doc = await prisma.softoneFindoc.findUnique({ where: { findoc }, select: { fincode: true } });
  if (!doc) return NextResponse.json({ message: 'Το παραστατικό δεν υπάρχει στον καθρέφτη.' }, { status: 404 });

  if (prjc == null) {
    await prisma.deliveryProjectMatch.deleteMany({ where: { findoc } });
  } else {
    const project = await prisma.softoneProject.findUnique({ where: { prjc }, select: { code: true } });
    if (!project) return NextResponse.json({ message: 'Το έργο δεν υπάρχει.' }, { status: 404 });
    await prisma.deliveryProjectMatch.upsert({
      where: { findoc },
      create: { findoc, prjc, userId: user.id, userEmail: user.email },
      update: { prjc, userId: user.id, userEmail: user.email },
    });
  }

  await logAudit({
    userId: user.id, userEmail: user.email,
    action: prjc == null ? 'delivery.project.clear' : 'delivery.project.match',
    resource: 'DeliveryProjectMatch', resourceId: String(findoc), metadata: { fincode: doc.fincode, prjc },
  });
  return NextResponse.json({ ok: true, findoc, prjc });
}
