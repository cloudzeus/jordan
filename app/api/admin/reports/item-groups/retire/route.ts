import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/rbac';
import { pickPrimary, isSupplierCode } from '@/lib/reports/item-families-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Αποσύρει τους διπλούς κωδικούς μιας επιβεβαιωμένης ομάδας: κρατιέται ΕΝΑΣ — του προμηθευτή — και
 * οι υπόλοιποι σημειώνονται `retired`, ώστε να μην προτείνονται σε νέα παραστατικά.
 *
 * Το SoftOne ΔΕΝ αλλάζει: τα παλιά παραστατικά και οι αναφορές μετρούν τα πάντα κανονικά.
 * `anchor` = το είδος της γραμμής· `keep` (προαιρετικό) ο κωδικός που κρατάμε, αλλιώς τον διαλέγει
 * ο κανόνας «πάντα του προμηθευτή».
 */
export async function POST(req: Request) {
  const user = await requirePermission('metadata.read');
  const body = (await req.json().catch(() => null)) as { anchor?: unknown; keep?: unknown } | null;
  const anchor = Number(body?.anchor);
  if (!Number.isInteger(anchor) || anchor <= 0) return NextResponse.json({ message: 'Λάθος είδος.' }, { status: 400 });

  const me = await prisma.itemSameAs.findUnique({ where: { mtrl: anchor }, select: { groupKey: true } });
  if (!me) return NextResponse.json({ message: 'Δεν έχει επιβεβαιωθεί ομάδα.' }, { status: 400 });

  const group = await prisma.itemSameAs.findMany({ where: { groupKey: me.groupKey }, select: { mtrl: true } });
  if (group.length < 2) return NextResponse.json({ message: 'Η ομάδα θέλει τουλάχιστον δύο κωδικούς.' }, { status: 400 });

  const mtrls = group.map((g) => g.mtrl);
  const items = await prisma.softoneItem.findMany({ where: { mtrl: { in: mtrls } }, select: { mtrl: true, code: true } });
  // Ο `keep` έρχεται από την αναφορά, που έχει ήδη εφαρμόσει τον κανόνα «πάντα του προμηθευτή» με τις
  // αγορές στο χέρι. Εδώ κρατάμε μόνο δικλείδα: αν δεν δοθεί, κρίνουμε από τη μορφή του κωδικού.
  const pool = items.map((i) => ({ mtrl: i.mtrl, code: i.code, purchasedValue: 0 }));
  const asked = Number(body?.keep);
  const keep = (Number.isInteger(asked) ? pool.find((p) => p.mtrl === asked) : undefined) ?? pickPrimary(pool);
  if (!keep) return NextResponse.json({ message: 'Δεν βρέθηκε κωδικός να κρατηθεί.' }, { status: 400 });

  const retire = pool.filter((p) => p.mtrl !== keep.mtrl);
  await prisma.$transaction([
    prisma.itemSameAs.update({ where: { mtrl: keep.mtrl }, data: { retired: false } }),
    prisma.itemSameAs.updateMany({ where: { mtrl: { in: retire.map((r) => r.mtrl) } }, data: { retired: true } }),
  ]);

  await logAudit({
    userId: user.id, userEmail: user.email,
    action: 'item.sameAs.retire',
    resource: 'ItemSameAs', resourceId: String(keep.mtrl),
    metadata: {
      keep: keep.code,
      keepIsSupplierCode: isSupplierCode(keep.code),
      retired: retire.map((r) => r.code),
    },
  });

  return NextResponse.json({ keep: keep.code, retired: retire.map((r) => r.code) });
}
