import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { emailBrand } from '@/lib/email/brand';
import { renderOrderPdf } from '@/lib/contracts/order-pdf';
import { contractRef, siteText } from '@/lib/contracts/core';
import { ContractError } from '@/lib/contracts/service';
import { fail, idOf } from '../../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Ποια είδη και πόσα: η ποσότητα είναι αυτή που λείπει από το απόθεμα (υπολογισμένη στη φόρμα).
// Ονόματα, κωδικοί, προμηθευτής και κόστη έρχονται από τη βάση — ποτέ από τον browser.
const body = z.object({
  trdr: z.number().int().positive().nullish().transform((v) => v ?? null),
  items: z.array(z.object({ mtrl: z.number().int().positive(), qty: z.number().positive() })).min(1).max(300),
});

// POST { trdr, items } → PDF παραγγελίας για έναν προμηθευτή.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await requirePermission('projects.manage');
  const id = await idOf(ctx);
  try {
    const { trdr, items } = body.parse(await req.json().catch(() => ({})));
    const c = await prisma.contract.findUnique({ where: { id }, select: { number: true, title: true, siteAddress: true, siteZip: true, siteCity: true, siteDistrict: true, endDate: true } });
    if (!c) throw new ContractError('Η σύμβαση δεν βρέθηκε', 404);
    // Μόνο είδη ΑΥΤΗΣ της σύμβασης: το PDF φέρει τον αριθμό της, δεν γίνεται παραγγελία για άσχετα είδη.
    const own = new Set((await prisma.contractLine.findMany({ where: { contractId: id, mtrl: { not: null } }, select: { mtrl: true } })).map((l) => l.mtrl!));
    const unknown = items.filter((i) => !own.has(i.mtrl));
    if (unknown.length) throw new ContractError('Κάποια είδη δεν ανήκουν σε αυτή τη σύμβαση', 400);
    const mtrls = items.map((i) => i.mtrl);
    const [brand, products, supplier, costs] = await Promise.all([
      emailBrand(),
      prisma.softoneItem.findMany({ where: { mtrl: { in: mtrls } }, select: { mtrl: true, code: true, name: true, unit1: true, unitBuy: true } }),
      trdr ? prisma.softoneTrader.findUnique({ where: { trdr }, select: { name: true, code: true, email: true, phone: true } }) : null,
      prisma.supplierProduct.findMany({ where: { mtrl: { in: mtrls }, ...(trdr ? { trdr } : {}) }, orderBy: [{ mtrl: 'asc' }, { invoiceValue: 'desc' }], select: { mtrl: true, lastCost: true } }),
    ]);
    const byMtrl = new Map(products.map((p) => [p.mtrl, p]));
    const cost = new Map<number, number | null>();
    for (const r of costs) if (!cost.has(r.mtrl)) cost.set(r.mtrl, r.lastCost);
    const lines = items.map((i) => {
      const p = byMtrl.get(i.mtrl);
      return { code: p?.code ?? null, name: p?.name ?? `Είδος ${i.mtrl}`, qty: i.qty, unit: p?.unitBuy ?? p?.unit1 ?? null, lastCost: cost.get(i.mtrl) ?? null };
    });
    const total = Math.round(lines.reduce((t, l) => t + (l.lastCost ?? 0) * l.qty, 0) * 100) / 100;
    const ref = contractRef(c.number);
    const pdf = await renderOrderPdf({
      ref, issuedOn: new Date(), company: brand,
      supplier: supplier ? { name: supplier.name, code: supplier.code ?? null, email: supplier.email ?? null, phone: supplier.phone ?? null } : null,
      projectTitle: c.title, site: siteText(c), wantedBy: c.endDate?.toISOString().slice(0, 10).split('-').reverse().join('/') ?? null,
      lines, total,
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${ref}-paraggelia.pdf"`,
      },
    });
  } catch (e) { return fail(e); }
}
