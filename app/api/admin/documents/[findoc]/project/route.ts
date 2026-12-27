import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { assignDocumentProject, AssignProjectError } from '@/lib/document-project';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PUT — βάζει ΕΡΓΟ στην κεφαλή ενός παραστατικού: { prjc }. ΓΡΑΦΕΙ ΣΤΟ SOFTONE (lib/document-project).
// Το έργο είναι στοιχείο του έργου, όχι του παραστατικού: το αλλάζει όποιος διαχειρίζεται έργα.
export async function PUT(req: Request, ctx: { params: Promise<{ findoc: string }> }) {
  const u = await requirePermission('projects.manage');
  const findoc = Number((await ctx.params).findoc);
  if (!Number.isInteger(findoc) || findoc <= 0) return NextResponse.json({ error: 'invalid_findoc' }, { status: 400 });
  const prjc = Number((await req.json().catch(() => null))?.prjc);
  if (!Number.isInteger(prjc) || prjc <= 0) {
    return NextResponse.json({ error: 'invalid_input', message: 'Διάλεξε έργο.' }, { status: 400 });
  }
  try {
    const r = await assignDocumentProject(findoc, prjc);
    await logAudit({
      userId: u.id, userEmail: u.email, action: 'document.project.assign', resource: 'document', resourceId: String(findoc),
      metadata: { fincode: r.fincode, prjc, project: r.project.code, totalChanged: r.totalChanged },
    }).catch(() => null);
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof AssignProjectError) return NextResponse.json({ error: 'assign_failed', message: e.message }, { status: e.status });
    return NextResponse.json({ error: 'softone_error', message: (e as Error).message }, { status: 502 });
  }
}
