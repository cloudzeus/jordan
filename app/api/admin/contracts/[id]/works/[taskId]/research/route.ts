import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { ContractError } from '@/lib/contracts/service';
import { researchWork } from '@/lib/contracts/work-research';
import type { RecipeKind } from '@/lib/install-recipes-core';
import type { AreaKind } from '@/lib/contracts/areas-core';
import { fail } from '../../../../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const body = z.object({ query: z.string().trim().max(300).nullish().transform((v) => v || null) });

// POST — τι λένε οι επίσημες πηγές για ΑΥΤΗ την εργασία. Τα ευρήματα δεν αποθηκεύονται εδώ:
// ο χρήστης διαλέγει ποια θα μπουν στην περιγραφή ή στην τεχνογνωσία.
export async function POST(req: Request, ctx: { params: Promise<{ id: string; taskId: string }> }) {
  const user = await requirePermission('projects.manage');
  const { id, taskId } = await ctx.params;
  try {
    const parsed = body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new ContractError('Μη έγκυρο ερώτημα');
    const task = await prisma.contractTask.findFirst({
      where: { id: taskId, contractId: id },
      select: { name: true, mtrl: true, mtrlCode: true, mtrlName: true, recipeId: true, area: { select: { kind: true } } },
    });
    if (!task) throw new ContractError('Η εργασία δεν βρέθηκε', 404);

    // Τα υλικά της εργασίας: το κύριο είδος και, όταν η εργασία δείχνει σε συνταγή, τα βοηθητικά της.
    const recipe = task.recipeId
      ? await prisma.installRecipe.findUnique({
          where: { id: task.recipeId },
          select: { kind: true, mtrlName: true, mtrlCode: true, lines: { select: { code: true, name: true } } },
        })
      : null;
    const materials = [
      ...(task.mtrlName ? [{ code: task.mtrlCode, name: task.mtrlName }] : []),
      ...(recipe?.mtrlName && recipe.mtrlName !== task.mtrlName ? [{ code: recipe.mtrlCode, name: recipe.mtrlName }] : []),
      ...(recipe?.lines ?? []).map((l) => ({ code: l.code, name: l.name })),
    ];
    if (!materials.length) throw new ContractError('Διάλεξε πρώτα υλικό ή συνταγή για την εργασία — χωρίς αυτό δεν υπάρχει τι να ψάξουμε', 409);

    const r = await researchWork(
      { name: task.name, areaKind: (task.area?.kind ?? 'INDOOR') as AreaKind, kind: (recipe?.kind ?? null) as RecipeKind | null, materials },
      parsed.data.query, user.id, id,
    );
    await logAudit({
      userId: user.id, userEmail: user.email, action: 'contract.work-research', resource: 'contract', resourceId: id,
      metadata: { taskId, findings: r.findings.length, sources: r.sources.length },
    }).catch(() => null);
    return NextResponse.json(r);
  } catch (e) {
    return fail(e);
  }
}
