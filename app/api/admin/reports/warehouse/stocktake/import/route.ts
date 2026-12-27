import { requirePermission } from '@/lib/rbac';
import { readStocktake, StocktakeImportError } from '@/lib/stocktake/import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 10 MB: το απογραφικό με 529 είδη βγαίνει 72 KB — ό,τι είναι πολύ μεγαλύτερο δεν είναι αυτό. */
const MAX_BYTES = 10 * 1024 * 1024;

/** Διαβάζει το συμπληρωμένο απογραφικό και επιστρέφει τις διαφορές. ΔΕΝ γράφει πουθενά. */
export async function POST(request: Request) {
  await requirePermission('metadata.read');

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return Response.json({ error: 'Δεν στάλθηκε αρχείο.' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: 'Το αρχείο είναι πολύ μεγάλο (όριο 10 MB).' }, { status: 413 });
  }

  try {
    return Response.json(await readStocktake(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof StocktakeImportError) {
      return Response.json({ error: e.message, code: e.code }, { status: e.status });
    }
    throw e;
  }
}
