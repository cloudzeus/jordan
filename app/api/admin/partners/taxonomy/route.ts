import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { addTaxonomyEntry, partnerTaxonomy, taxonomyInput } from '@/lib/partner-taxonomy';

export const dynamic = 'force-dynamic';

export async function GET() {
  await requirePermission('partners.read');
  return NextResponse.json(await partnerTaxonomy());
}

export async function POST(req: Request) {
  await requirePermission('partners.manage');
  const parsed = taxonomyInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Μη έγκυρα στοιχεία' }, { status: 400 });
  return NextResponse.json(await addTaxonomyEntry(parsed.data));
}
