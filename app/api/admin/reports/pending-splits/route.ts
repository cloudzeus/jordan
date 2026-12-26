import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Μοιρασιά μιας εκκρεμότητας σε πελάτη + έργο, για να τιμολογηθεί. Είναι ΣΧΕΔΙΟ τιμολόγησης μέσα
 * στην εφαρμογή — κανένα παραστατικό δεν δημιουργείται και το SoftOne δεν αλλάζει.
 */
export async function POST(req: Request) {
  const user = await requirePermission('metadata.read');
  const body = (await req.json().catch(() => null)) as
    | { mtrl?: unknown; fromPrjc?: unknown; trdr?: unknown; prjc?: unknown; qty?: unknown; note?: unknown }
    | null;

  const mtrl = Number(body?.mtrl);
  const trdr = Number(body?.trdr);
  const qty = Number(body?.qty);
  const fromPrjc = body?.fromPrjc == null ? null : Number(body.fromPrjc);
  const prjc = body?.prjc == null ? null : Number(body.prjc);
  const note = typeof body?.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 300) : null;

  if (!Number.isInteger(mtrl) || mtrl <= 0) return NextResponse.json({ message: 'Λάθος είδος.' }, { status: 400 });
  if (!Number.isInteger(trdr) || trdr <= 0) return NextResponse.json({ message: 'Διάλεξε πελάτη.' }, { status: 400 });
  if (!Number.isFinite(qty) || qty <= 0) return NextResponse.json({ message: 'Η ποσότητα θέλει θετικό αριθμό.' }, { status: 400 });

  const [item, customer] = await Promise.all([
    prisma.softoneItem.findUnique({ where: { mtrl }, select: { code: true } }),
    prisma.softoneTrader.findUnique({ where: { trdr }, select: { name: true, sodtype: true } }),
  ]);
  if (!item) return NextResponse.json({ message: 'Το είδος δεν υπάρχει στον καθρέφτη.' }, { status: 404 });
  if (!customer) return NextResponse.json({ message: 'Ο πελάτης δεν υπάρχει στον καθρέφτη.' }, { status: 404 });

  const row = await prisma.pendingInvoiceSplit.create({
    data: { mtrl, fromPrjc, trdr, prjc, qty: Math.round(qty * 1000) / 1000, note, userId: user.id, userEmail: user.email },
  });
  await logAudit({
    userId: user.id, userEmail: user.email,
    action: 'report.pendingSplit.add',
    resource: 'PendingInvoiceSplit', resourceId: row.id,
    metadata: { code: item.code, customer: customer.name, prjc, qty: row.qty },
  });
  return NextResponse.json({ ok: true, id: row.id });
}

export async function DELETE(req: Request) {
  const user = await requirePermission('metadata.read');
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ message: 'Λείπει το id.' }, { status: 400 });
  const row = await prisma.pendingInvoiceSplit.findUnique({ where: { id }, select: { id: true, mtrl: true, qty: true } });
  if (!row) return NextResponse.json({ ok: true });
  await prisma.pendingInvoiceSplit.delete({ where: { id } });
  await logAudit({
    userId: user.id, userEmail: user.email,
    action: 'report.pendingSplit.remove',
    resource: 'PendingInvoiceSplit', resourceId: id,
    metadata: { mtrl: row.mtrl, qty: row.qty },
  });
  return NextResponse.json({ ok: true });
}
