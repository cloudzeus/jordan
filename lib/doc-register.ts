import 'server-only';
import { prisma } from '@/lib/db';
import { sosourceLabel } from '@/lib/softone';
import { softoneUsers } from '@/lib/softone-action';
import { purchaseSeriesMap } from '@/lib/purchase-kinds';
import {
  DOC_LIMIT, PURCHASES, groupOf, docKindOf, flowStepOf, suggestSource, isOrphan,
  type DocRegister, type DocRegisterRow, type FlowDoc,
} from '@/lib/doc-register-core';

/**
 * Μητρώο καταχωρίσεων SoftOne — «τι μπήκε, από ποιον».
 *
 * Διαβάζει ΜΟΝΟ τον καθρέφτη (`SoftoneFindoc`): το SoftOne δεν ρωτιέται καθόλου, οπότε η σελίδα
 * ανοίγει αμέσως. Ο καταχωρητής είναι το `FINDOC.INSUSER` (ο χρήστης SoftOne) — το όνομά του έρχεται
 * από τον πίνακα USERS (`softoneUsers`, cache 5′). Οι ομάδες (tabs): lib/doc-register-core.
 *
 * Η ΠΗΓΗ κάθε παραστατικού είναι το `MTRLINES.FINDOCS` των γραμμών του. Όσα της ροής δεν έχουν πηγή
 * παίρνουν ΠΡΟΤΑΣΗ (`suggestSource`) από τα υπόλοιπα παραστατικά του ίδιου συναλλασσομένου — οι
 * υποψήφιοι βγαίνουν από όσα φόρτωσε η σελίδα (DOC_LIMIT), όχι από όλο το ιστορικό.
 */

export async function docRegister(): Promise<DocRegister> {
  const [docs, total, traders, projects, series, purchaseSeries, users, lines] = await Promise.all([
    prisma.softoneFindoc.findMany({
      orderBy: [{ insDate: 'desc' }, { findoc: 'desc' }],
      take: DOC_LIMIT,
      select: {
        findoc: true, fincode: true, trnDate: true, sosource: true, series: true, trdr: true, prjc: true,
        net: true, vat: true, total: true, isCancel: true, insDate: true, insUser: true, updUser: true,
      },
    }),
    prisma.softoneFindoc.count(),
    prisma.softoneTrader.findMany({ select: { trdr: true, name: true } }),
    prisma.softoneProject.findMany({ select: { prjc: true, code: true, name: true } }),
    prisma.softoneDocSeries.findMany({ select: { sosource: true, code: true, name: true, section: true } }),
    purchaseSeriesMap(),
    softoneUsers().catch(() => []),
    prisma.softoneMtrLine.findMany({ select: { findoc: true, mtrl: true, findocs: true } }),
  ]);

  // Γραμμές → πηγές και είδη ανά παραστατικό (ο καθρέφτης έχει λίγες χιλιάδες γραμμές: όλες μαζί).
  const sourceOf = new Map<number, Set<number>>();
  const itemsOf = new Map<number, Set<number>>();
  for (const l of lines) {
    if (l.findocs) sourceOf.set(l.findoc, (sourceOf.get(l.findoc) ?? new Set()).add(l.findocs));
    if (l.mtrl) itemsOf.set(l.findoc, (itemsOf.get(l.findoc) ?? new Set()).add(l.mtrl));
  }

  const trdrName = new Map(traders.map((t) => [t.trdr, t.name]));
  const prjcName = new Map(projects.map((p) => [p.prjc, p.name || p.code]));
  const seriesName = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s.name]));
  const seriesSection = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s.section ?? s.name]));
  const userName = new Map(users.map((u) => [u.id, u.name]));

  const fincodeOf = new Map(docs.map((d) => [d.findoc, d.fincode]));

  const rows = docs.map((d): DocRegisterRow => {
    const key = `${d.sosource}:${d.series}`;
    const purchase = d.sosource === PURCHASES ? purchaseSeries.get(d.series) : undefined;
    const name = purchase?.name ?? seriesName.get(key) ?? null;
    const section = purchase?.section ?? seriesSection.get(key) ?? name;
    const ins = d.insUser != null ? userName.get(d.insUser) ?? `Χρήστης #${d.insUser}` : null;
    const upd = d.updUser != null && d.updUser !== d.insUser ? userName.get(d.updUser) ?? `Χρήστης #${d.updUser}` : null;
    return {
      findoc: d.findoc,
      fincode: d.fincode,
      trnDate: d.trnDate ? d.trnDate.toISOString() : null,
      sosource: d.sosource,
      module: sosourceLabel(d.sosource),
      series: d.series,
      seriesName: name,
      trdrName: d.trdr != null ? trdrName.get(d.trdr) ?? `#${d.trdr}` : null,
      projectName: d.prjc != null ? prjcName.get(d.prjc) ?? `#${d.prjc}` : null,
      net: d.net,
      vat: d.vat,
      total: d.total,
      isCancel: d.isCancel !== 0,
      insAt: d.insDate ? d.insDate.toISOString() : null,
      insUser: ins,
      updUser: upd,
      group: groupOf(d.sosource, section),
      // Στις πωλήσεις η υποενότητα είναι ΑΡΙΘΜΟΣ (FPRMS): εκεί ο τύπος βγαίνει από το όνομα σειράς.
      kind: docKindOf(groupOf(d.sosource, section), purchase ? section : name),
      flowStep: flowStepOf(groupOf(d.sosource, section), purchase ? section : name),
      sourceCode: [...(sourceOf.get(d.findoc) ?? [])].map((f) => fincodeOf.get(f) ?? `#${f}`).join(' · ') || null,
      hint: null,
    };
  });

  // Οι υποψήφιες πηγές είναι τα ίδια τα παραστατικά της ροής, ομαδοποιημένα ανά συναλλασσόμενο.
  const flow = new Map<number, FlowDoc[]>();
  const asFlowDoc = (d: (typeof docs)[number], step: number): FlowDoc => ({
    findoc: d.findoc, fincode: d.fincode, trdr: d.trdr, prjc: d.prjc, net: d.net,
    date: d.trnDate ? d.trnDate.toISOString() : null, step, items: itemsOf.get(d.findoc) ?? new Set(),
  });
  docs.forEach((d, i) => {
    const step = rows[i].flowStep;
    if (step == null || d.isCancel !== 0 || d.trdr == null) return;
    flow.set(d.trdr, [...(flow.get(d.trdr) ?? []), asFlowDoc(d, step)]);
  });
  docs.forEach((d, i) => {
    const r = rows[i];
    if (!isOrphan(r) || d.trdr == null) return;
    r.hint = suggestSource(asFlowDoc(d, r.flowStep!), flow.get(d.trdr) ?? []);
  });

  return {
    rows,
    truncated: total > rows.length,
    missingUser: rows.filter((r) => r.insUser == null).length,
    noSource: rows.filter(isOrphan).length,
    projects: projects
      .map((p) => ({ prjc: p.prjc, code: p.code, name: p.name || p.code }))
      .sort((a, b) => a.code.localeCompare(b.code, 'el')),
  };
}
