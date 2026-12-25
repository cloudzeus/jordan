import { NextResponse } from 'next/server';
import { requireAnyPermission } from '@/lib/rbac';
import { softoneCall } from '@/lib/softone';
import { badMtrl, mtrlOf } from '../../../../items/[mtrl]/media/_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type AlternativeRow = { linenum: number | null; mtrl: number | null; code: string; name: string; qty: number };

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

/**
 * GET — τα «Εναλλακτικά είδη» του SoftOne (MTRSUBSTITUTE, παιδί του ITEM).
 * Μόνο ανάγνωση: η εγγραφή σε πίνακα-παιδί δεν έχει επαληθευτεί ζωντανά (μια λάθος σημασιολογία
 * σβήνει ή διπλογράφει γραμμές), οπότε η προσθήκη γίνεται προς το παρόν στο SoftOne.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ mtrl: string }> }) {
  await requireAnyPermission('metadata.read', 'metadata.manage');
  const mtrl = await mtrlOf(params);
  if (!mtrl) return badMtrl();
  try {
    const res = await softoneCall<Record<string, unknown>>('getData', { OBJECT: 'ITEM', KEY: String(mtrl) });
    const raw = (((res.data as Record<string, unknown>)?.MTRSUBSTITUTE) as Record<string, unknown>[]) ?? [];
    const alternatives: AlternativeRow[] = raw.map((r) => ({
      linenum: num(r.LINENUM),
      mtrl: num(r.MTRLSUB),
      code: String(r.CODE ?? '').trim(),
      name: String(r.NAME ?? '').trim(),
      qty: num(r.QTY1) ?? 1,
    }));
    return NextResponse.json({ alternatives });
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: 502 });
  }
}
