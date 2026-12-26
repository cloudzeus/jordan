import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Δένει μια είσπραξη/έμβασμα πελάτη με έργο, όταν το παραστατικό του SoftOne δεν το έχει.
 * Μόνο μέσα στην εφαρμογή — το SoftOne ΔΕΝ αλλάζει. `prjc: null` λύνει την αντιστοίχιση.
 */
export async function POST(req: Request) {
  const user = await requirePermission('metadata.read');
  const body = (await req.json().catch(() => null)) as { findoc?: unknown; prjc?: unknown; note?: unknown } | null;
  const findoc = Number(body?.findoc);
  const prjc = body?.prjc == null ? null : Number(body.prjc);
  if (!Number.isInteger(findoc) || findoc <= 0) return NextResponse.json({ message: 'Λάθος παραστατικό.' }, { status: 400 });

  const head = await prisma.softoneFindoc.findUnique({ where: { findoc }, select: { fincode: true, trdr: true } });
  if (!head) return NextResponse.json({ message: 'Το παραστατικό δεν υπάρχει στον καθρέφτη.' }, { status: 404 });

  if (prjc == null) {
    await prisma.paymentProjectMatch.deleteMany({ where: { findoc } });
  } else {
    // Ο πελάτης της είσπραξης είναι στη γραμμή (η κεφαλή κρατά τον χρηματικό λογαριασμό).
    const line = await prisma.softoneTrdLine.findFirst({ where: { findoc, trdr: { not: null } }, select: { trdr: true } });
    const trdr = line?.trdr ?? head.trdr;
    if (trdr == null) return NextResponse.json({ message: 'Η είσπραξη δεν έχει πελάτη.' }, { status: 400 });
    const project = await prisma.softoneProject.findUnique({ where: { prjc }, select: { prjc: true } });
    if (!project) return NextResponse.json({ message: 'Το έργο δεν υπάρχει.' }, { status: 404 });
    await prisma.paymentProjectMatch.upsert({
      where: { findoc },
      create: { findoc, trdr, prjc, userId: user.id, userEmail: user.email },
      update: { prjc, userId: user.id, userEmail: user.email },
    });
  }

  await logAudit({
    userId: user.id, userEmail: user.email,
    action: prjc == null ? 'report.payment.unassign' : 'report.payment.assign',
    resource: 'PaymentProjectMatch', resourceId: String(findoc),
    metadata: { fincode: head.fincode, prjc },
  });
  return NextResponse.json({ ok: true, findoc, prjc });
}
