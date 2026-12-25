import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { listAttributes } from '@/lib/item-attributes';
import { describeItem } from '@/lib/item-web/describe';
import { badMtrl, mtrlOf } from '../media/_shared';

export const runtime = 'nodejs';
export const maxDuration = 90;

/** Ό,τι βλέπει ο χρήστης στη φόρμα τώρα — ονόματα, όχι κωδικοί (η AI διαβάζει κείμενο). */
const input = z.object({
  kind: z.enum(['short', 'long']),
  name: z.string().trim().min(1).max(300),
  name2: z.string().trim().max(300).nullish(),
  brand: z.string().trim().max(200).nullish(),
  manufacturer: z.string().trim().max(200).nullish(),
  category: z.string().trim().max(200).nullish(),
  group: z.string().trim().max(200).nullish(),
});

// POST — συντάσσει περιγραφή από τα δικά μας στοιχεία. Δεν γράφει τίποτα: ο χρήστης τη δέχεται ή όχι.
export async function POST(req: Request, { params }: { params: Promise<{ mtrl: string }> }) {
  const user = await requirePermission('metadata.manage');
  const mtrl = await mtrlOf(params);
  if (!mtrl) return badMtrl();
  const body = input.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ message: 'Λείπουν στοιχεία για τη σύνταξη.' }, { status: 400 });
  const item = await prisma.softoneItem.findUnique({ where: { mtrl }, select: { mtrl: true } });
  if (!item) return NextResponse.json({ message: 'Το είδος δεν βρέθηκε.' }, { status: 404 });
  try {
    const attributes = await listAttributes(mtrl);
    const text = await describeItem({ mtrl, ...body.data, attributes }, body.data.kind, user.id);
    await logAudit({ userId: user.id, userEmail: user.email, action: 'item.describe', resource: 'softone_item', resourceId: String(mtrl), metadata: { kind: body.data.kind, chars: text.length } }).catch(() => null);
    return NextResponse.json({ text });
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: 502 });
  }
}
