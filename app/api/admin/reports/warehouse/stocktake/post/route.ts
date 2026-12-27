import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { readStocktake, StocktakeImportError } from '@/lib/stocktake/import';
import { postStocktake, StocktakePostError } from '@/lib/stocktake/post';
import { postableLines } from '@/lib/stocktake/reconcile-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Καταχωρεί τη φυσική απογραφή στο SoftOne. ΚΙΝΕΙ ΑΠΟΘΕΜΑ.
 *
 * Παίρνει ΞΑΝΑ το αρχείο και το ξαναδιαβάζει, αντί να εμπιστευτεί ποσότητες που γυρνάει ο
 * browser: ό,τι καταχωρείται είναι ό,τι γράφει το αρχείο που είδε ο χρήστης. Θέλει ρητό
 * `confirm`, δικαίωμα `metadata.manage`, και αφήνει ίχνος στο μητρώο ενεργειών.
 */
export async function POST(request: Request) {
  const user = await requirePermission('metadata.manage');

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return Response.json({ error: 'Δεν στάλθηκε αρχείο.' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: 'Το αρχείο είναι πολύ μεγάλο (όριο 10 MB).' }, { status: 413 });
  }
  if (String(form?.get('confirm')) !== 'true') {
    return Response.json({ error: 'Λείπει η ρητή επιβεβαίωση.' }, { status: 400 });
  }
  const trnDate = String(form?.get('trnDate') ?? '');
  const comments = form?.get('comments') ? String(form.get('comments')) : undefined;

  try {
    const read = await readStocktake(await file.arrayBuffer());
    const result = await postStocktake(read.lines, { trnDate, comments });
    await logAudit({
      action: 'softone.stocktake.post',
      resource: 'SoftoneFindoc',
      resourceId: result.docs.map((d) => d.findoc ?? '—').join(','),
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
      metadata: {
        trnDate,
        lines: postableLines(read.lines).length,
        posted: result.posted,
        failed: result.failed,
        docs: result.docs.map((d) => ({ whouse: d.whouseId, findoc: d.findoc, lines: d.lines, ok: d.ok })),
      },
    });
    return Response.json(result, { status: result.failed ? 207 : 200 });
  } catch (e) {
    if (e instanceof StocktakeImportError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof StocktakePostError) return Response.json({ error: e.message }, { status: 422 });
    throw e;
  }
}
