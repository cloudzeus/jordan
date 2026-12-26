import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/db';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Ο χρήστης επιβεβαιώνει ότι δύο κωδικοί ειδών είναι το ΙΔΙΟ προϊόν — ΜΟΝΟ μέσα στην εφαρμογή.
 * Το SoftOne δεν αλλάζει· η επιλογή ζει στο `ItemSameAs` και τροφοδοτεί την αναφορά
 * «Αγορές → Πωλήσεις», ώστε η αντιστοίχιση αγορών με πωλήσεις να γίνεται στην ομάδα.
 *
 * `anchor` = το είδος της γραμμής, `mtrl` = αυτό που τσεκάρεται. `same: false` το βγάζει.
 */
export async function POST(req: Request) {
  const user = await requirePermission('metadata.read');
  const body = (await req.json().catch(() => null)) as
    | { anchor?: unknown; mtrl?: unknown; same?: unknown; factor?: unknown }
    | null;
  const anchor = Number(body?.anchor);
  const mtrl = Number(body?.mtrl);
  const same = body?.same !== false;
  const factor = body?.factor === null ? null : Number(body?.factor);
  if (!Number.isInteger(anchor) || anchor <= 0 || !Number.isInteger(mtrl) || mtrl <= 0 || anchor === mtrl) {
    return NextResponse.json({ message: 'Λάθος είδη.' }, { status: 400 });
  }

  const items = await prisma.softoneItem.findMany({ where: { mtrl: { in: [anchor, mtrl] } }, select: { mtrl: true, code: true } });
  if (items.length < 2) return NextResponse.json({ message: 'Το είδος δεν υπάρχει στον καθρέφτη.' }, { status: 404 });
  const codeOf = new Map(items.map((i) => [i.mtrl, i.code]));

  // Μόνο ο συντελεστής μετατροπής μονάδων (τετραγωνικά ↔ τεμάχια): το μέλος υπάρχει ήδη στην ομάδα.
  if (body?.factor !== undefined) {
    if (factor !== null && (!Number.isFinite(factor) || factor <= 0 || factor > 100_000)) {
      return NextResponse.json({ message: 'Λάθος συντελεστής.' }, { status: 400 });
    }
    const row = await prisma.itemSameAs.findUnique({ where: { mtrl }, select: { mtrl: true } });
    if (!row) return NextResponse.json({ message: 'Το είδος δεν είναι στην ομάδα.' }, { status: 400 });
    await prisma.itemSameAs.update({ where: { mtrl }, data: { qtyFactor: factor } });
    await logAudit({
      userId: user.id, userEmail: user.email,
      action: 'item.sameAs.factor',
      resource: 'ItemSameAs', resourceId: String(mtrl),
      metadata: { anchor, anchorCode: codeOf.get(anchor), code: codeOf.get(mtrl), factor },
    });
    return NextResponse.json({ ok: true, mtrl, factor });
  }

  if (!same) {
    const row = await prisma.itemSameAs.findUnique({ where: { mtrl }, select: { groupKey: true } });
    await prisma.itemSameAs.deleteMany({ where: { mtrl } });
    // Ομάδα με ένα μέλος δεν λέει τίποτα — καθάρισέ τη.
    if (row) {
      const left = await prisma.itemSameAs.findMany({ where: { groupKey: row.groupKey }, select: { mtrl: true } });
      if (left.length < 2) await prisma.itemSameAs.deleteMany({ where: { groupKey: row.groupKey } });
    }
  } else {
    const existing = await prisma.itemSameAs.findMany({ where: { mtrl: { in: [anchor, mtrl] } }, select: { mtrl: true, groupKey: true } });
    const groupKey = existing.find((e) => e.mtrl === anchor)?.groupKey ?? existing[0]?.groupKey ?? randomUUID();
    for (const m of [anchor, mtrl]) {
      await prisma.itemSameAs.upsert({
        where: { mtrl: m },
        create: { mtrl: m, groupKey, code: codeOf.get(m) ?? null, userId: user.id, userEmail: user.email },
        update: { groupKey, userId: user.id, userEmail: user.email },
      });
    }
  }

  await logAudit({
    userId: user.id, userEmail: user.email,
    action: same ? 'item.sameAs.confirm' : 'item.sameAs.clear',
    resource: 'ItemSameAs', resourceId: String(mtrl),
    metadata: { anchor, anchorCode: codeOf.get(anchor), code: codeOf.get(mtrl) },
  });
  return NextResponse.json({ ok: true, mtrl, same });
}
