import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/rbac';
import { relevantKnowhow, saveKnowhow } from '@/lib/contracts/knowhow';
import { fail } from '../contracts/_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET ?name=&materialKind=&areaKind=&materials=a,b — οι σχετικές γνώσεις για μια εργασία.
export async function GET(req: Request) {
  await requirePermission('projects.manage');
  try {
    const u = new URL(req.url);
    const hits = await relevantKnowhow({
      name: (u.searchParams.get('name') ?? '').slice(0, 200),
      materialKind: u.searchParams.get('materialKind'),
      areaKind: u.searchParams.get('areaKind'),
      materials: (u.searchParams.get('materials') ?? '').split('|').filter(Boolean).slice(0, 8).map((name) => ({ name })),
    }, 5);
    return NextResponse.json({ hits });
  } catch (e) { return fail(e); }
}

// POST — νέα γνώση (από εύρημα αναζήτησης ή από τον ιδιοκτήτη).
export async function POST(req: Request) {
  const u = await requirePermission('projects.manage');
  try {
    const n = await saveKnowhow(await req.json().catch(() => ({})), u.id);
    return NextResponse.json({ id: n.id });
  } catch (e) { return fail(e); }
}
