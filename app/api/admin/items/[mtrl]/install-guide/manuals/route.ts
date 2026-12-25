import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { addManualNotes, searchItemManuals } from '@/lib/install-guide/service';
import { badMtrl, mediaError, mtrlOf } from '../../media/_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const SearchBody = z.object({ query: z.string().trim().max(300).optional() });
// Τα ευρήματα γυρίζουν από τον client, άρα επικυρώνονται ξανά: κρατιούνται μόνο όσα έχουν
// οδηγία, απόσπασμα και https πηγή.
const KeepBody = z.object({
  keep: z.array(z.object({
    topic: z.string().trim().max(120).default(''),
    instruction: z.string().trim().min(1).max(900),
    sourceUrl: z.string().trim().url().startsWith('https://').max(2000),
    sourceTitle: z.string().trim().max(300).default(''),
    evidence: z.string().trim().min(1).max(600),
  })).min(1).max(20),
});

// POST { query } → αναζήτηση στα επίσημα manual (δεν αποθηκεύει τίποτα)
// POST { keep: [...] } → τα ευρήματα που διάλεξε ο χρήστης γίνονται σημειώσεις με πηγή
export async function POST(req: Request, { params }: { params: Promise<{ mtrl: string }> }) {
  const u = await requirePermission('metadata.manage');
  const mtrl = await mtrlOf(params);
  if (!mtrl) return badMtrl();
  const body = await req.json().catch(() => null);
  try {
    const keep = KeepBody.safeParse(body);
    if (keep.success) {
      const notes = await addManualNotes(mtrl, keep.data.keep, u.id);
      await logAudit({
        userId: u.id, userEmail: u.email, action: 'item.install-guide.manual-add', resource: 'softone_item', resourceId: String(mtrl),
        metadata: { count: notes.length, sources: [...new Set(keep.data.keep.map((k) => k.sourceUrl))] },
      }).catch(() => null);
      return NextResponse.json({ notes }, { status: 201 });
    }
    const search = SearchBody.safeParse(body ?? {});
    if (!search.success) return NextResponse.json({ error: 'invalid_input', message: 'Μη έγκυρα δεδομένα' }, { status: 400 });
    const result = await searchItemManuals(mtrl, search.data.query ?? '', u.id);
    await logAudit({
      userId: u.id, userEmail: u.email, action: 'item.install-guide.manual-search', resource: 'softone_item', resourceId: String(mtrl),
      metadata: { query: search.data.query ?? '', found: result.findings.length },
    }).catch(() => null);
    return NextResponse.json(result);
  } catch (e) {
    console.error('[install-guide] manuals', e);
    return mediaError(e);
  }
}
