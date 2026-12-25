import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { logAudit } from '@/lib/audit';
import { RECIPE_KINDS, type RecipeKind } from '@/lib/install-recipes-core';
import { deleteNorm, normInput, normsFor, rolesFor, seedNormsFromRecipes, upsertNorm } from '@/lib/contracts/norms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bad = (message: string) => NextResponse.json({ error: 'invalid_input', message }, { status: 400 });

// GET — τα πρότυπα που ισχύουν για μια τοποθέτηση (είδη + είδος υλικού).
export async function GET(req: Request) {
  await requirePermission('projects.read');
  const u = new URL(req.url);
  const kind = u.searchParams.get('kind') as RecipeKind | null;
  if (!kind || !(RECIPE_KINDS as readonly string[]).includes(kind)) return bad('Άγνωστο είδος υλικού');
  const mtrls = (u.searchParams.get('mtrls') ?? '').split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0);
  const [norms, roles] = await Promise.all([normsFor(mtrls, kind), rolesFor(mtrls)]);
  return NextResponse.json({ norms, roles });
}

// POST — νέο ή διορθωμένο πρότυπο· `seed` σπέρνει από τις συνταγές.
export async function POST(req: Request) {
  const user = await requirePermission('projects.manage');
  const raw = await req.json().catch(() => null);
  if (raw && typeof raw === 'object' && (raw as { seed?: unknown }).seed === true) {
    const made = await seedNormsFromRecipes(user.id);
    await logAudit({ userId: user.id, userEmail: user.email, action: 'norm.seed', resource: 'material_norm', metadata: { made } }).catch(() => null);
    return NextResponse.json({ made });
  }
  const parsed = normInput.safeParse(raw);
  if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? 'Μη έγκυρα στοιχεία');
  const norm = await upsertNorm(parsed.data, user.id);
  await logAudit({ userId: user.id, userEmail: user.email, action: 'norm.save', resource: 'material_norm', resourceId: norm.id, metadata: { role: norm.role, mtrl: norm.mtrl } }).catch(() => null);
  return NextResponse.json({ norm });
}

export async function DELETE(req: Request) {
  const user = await requirePermission('projects.manage');
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return bad('Λείπει το πρότυπο');
  await deleteNorm(id);
  await logAudit({ userId: user.id, userEmail: user.email, action: 'norm.delete', resource: 'material_norm', resourceId: id }).catch(() => null);
  return NextResponse.json({ ok: true });
}
