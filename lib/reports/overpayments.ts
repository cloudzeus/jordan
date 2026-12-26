import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { classifyByFincode, classifyPurchase } from '@/lib/purchase-kinds';
import { findSuspectPairs, type MatchDoc, type MatchPayment, type MatchParty } from './overpay-matches-core';
import { overpayTotals, type OverpayProject, type OverpayRow, type OverpaymentsReport } from './overpayments-core';

const SALES = 1351;
/** Εισπράξεις πελατών. */
const CASH = 1413;
/** Κάτω από ένα ευρώ δεν είναι υπερπληρωμή, είναι στρογγυλοποίηση. */
const EPS = 1;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * «Πλήρωσαν παραπάνω»: ποιος πελάτης (και ποιο έργο) έχει βάλει περισσότερα χρήματα απ’ όσα
 * παραστατικά του κόψαμε. Είναι η άλλη όψη των εκκρεμοτήτων — εκεί λείπει το τιμολόγιο, εδώ
 * περισσεύει το χρήμα.
 *
 * Χρεώθηκε = τιμολόγια μείον πιστωτικά. Πλήρωσε = εισπράξεις. Όλα από τον καθρέφτη.
 */
export async function overpaymentsReport(): Promise<OverpaymentsReport> {
  const [saleHeads, payLines, matches, saleSeries, traders, projects, mirror] = await Promise.all([
    prisma.softoneFindoc.findMany({
      where: { sosource: SALES, isCancel: 0 },
      select: { findoc: true, fincode: true, series: true, total: true, trdr: true, prjc: true, trnDate: true },
    }),
    prisma.softoneTrdLine.findMany({ select: { findoc: true, trdr: true, lineVal: true, prjc: true } }),
    prisma.paymentProjectMatch.findMany({ select: { findoc: true, prjc: true } }),
    prisma.softoneDocSeries.findMany({ where: { sosource: SALES }, select: { code: true, name: true } }),
    prisma.softoneTrader.findMany({ where: { sodtype: 13 }, select: { trdr: true, name: true } }),
    prisma.softoneProject.findMany({ select: { prjc: true, code: true, name: true } }),
    docMirror(),
  ]);
  const payHeads = await prisma.softoneFindoc.findMany({
    where: { findoc: { in: payLines.map((l) => l.findoc) }, sosource: CASH, isCancel: 0 },
    select: { findoc: true, fincode: true, trnDate: true, prjc: true },
  });

  const kindOf = new Map(saleSeries.map((s) => [s.code, classifyPurchase(s.name)]));
  const seriesName = new Map(saleSeries.map((s) => [s.code, s.name]));
  const traderName = new Map(traders.map((t) => [t.trdr, t.name]));
  const projectLabel = new Map(projects.map((p) => [p.prjc, `${p.code} · ${p.name}`]));
  const matchedTo = new Map(matches.map((m) => [m.findoc, m.prjc]));
  const payHeadById = new Map(payHeads.map((h) => [h.findoc, h]));

  type Acc = { charged: number; paid: number; unassigned: number; lastPayment: string | null; byProject: Map<number, OverpayProject> };
  const acc = new Map<number, Acc>();
  const get = (trdr: number): Acc => {
    let a = acc.get(trdr);
    if (!a) {
      a = { charged: 0, paid: 0, unassigned: 0, lastPayment: null, byProject: new Map() };
      acc.set(trdr, a);
    }
    return a;
  };
  const proj = (a: Acc, prjc: number | null): OverpayProject => {
    const key = prjc ?? 0;
    let p = a.byProject.get(key);
    if (!p) {
      p = { prjc, label: prjc != null ? projectLabel.get(prjc) ?? `#${prjc}` : 'Χωρίς έργο', charged: 0, paid: 0, diff: 0 };
      a.byProject.set(key, p);
    }
    return p;
  };

  /** Τα τιμολόγια/αποδείξεις ως υποψήφια «σε άλλο όνομα». */
  const docs: MatchDoc[] = [];
  const paymentsOf = new Map<number, MatchPayment[]>();

  // Τι τους κόψαμε. Η κεφαλή κρατά το σύνολο του παραστατικού και το έργο του.
  for (const h of saleHeads) {
    if (h.trdr == null) continue;
    // Παλιές σειρές λείπουν από το μητρώο· το πρόθεμα του αριθμού τις σώζει.
    const kind = kindOf.get(h.series) ?? classifyByFincode(h.fincode);
    if (kind !== 'invoice' && kind !== 'credit') continue;
    const sign = kind === 'credit' ? -1 : 1;
    const a = get(h.trdr);
    a.charged += sign * h.total;
    proj(a, h.prjc && h.prjc > 0 ? h.prjc : null).charged += sign * h.total;
    if (kind === 'invoice') {
      docs.push({
        fincode: h.fincode,
        date: h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null,
        total: h.total,
        trdr: h.trdr,
        retail: /λιανικ/i.test(seriesName.get(h.series) ?? '') || /^ΑΛΠ/.test(h.fincode),
      });
    }
  }

  // Τι μας έβαλαν. Στις εισπράξεις ο πελάτης είναι στη γραμμή, όχι στην κεφαλή (εκεί κάθεται ο λογαριασμός).
  for (const l of payLines) {
    const h = payHeadById.get(l.findoc);
    if (!h || l.trdr == null) continue;
    const a = get(l.trdr);
    a.paid += l.lineVal;
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    if (day && (a.lastPayment ?? '') < day) a.lastPayment = day;
    const own = l.prjc ?? h.prjc ?? null;
    const where = own && own > 0 ? own : matchedTo.get(h.findoc) ?? null;
    proj(a, where).paid += l.lineVal;
    if (where == null) a.unassigned += l.lineVal;
    const mine = paymentsOf.get(l.trdr) ?? [];
    mine.push({ findoc: h.findoc, fincode: h.fincode, date: day, value: l.lineVal });
    paymentsOf.set(l.trdr, mine);
  }

  const rows: OverpayRow[] = [];
  for (const [trdr, a] of acc) {
    const diff = r2(a.paid - a.charged);
    if (diff <= EPS) continue;
    const projectRows = [...a.byProject.values()]
      .map((p) => ({ ...p, charged: r2(p.charged), paid: r2(p.paid), diff: r2(p.paid - p.charged) }))
      .filter((p) => Math.abs(p.charged) > 0.01 || Math.abs(p.paid) > 0.01)
      .sort((x, y) => y.diff - x.diff);
    rows.push({
      trdr,
      name: traderName.get(trdr) ?? `#${trdr}`,
      charged: r2(a.charged),
      paid: r2(a.paid),
      diff,
      unassigned: r2(a.unassigned),
      lastPayment: a.lastPayment,
      projects: projectRows,
    });
  }
  rows.sort((x, y) => y.diff - x.diff);

  // Έργα με περίσσευμα — και από πελάτες που συνολικά δεν χρωστάνε τίποτα.
  const projectRows: (OverpayProject & { customer: string })[] = [];
  for (const [trdr, a] of acc) {
    for (const p of a.byProject.values()) {
      const diff = r2(p.paid - p.charged);
      if (diff <= EPS || p.prjc == null) continue;
      projectRows.push({ ...p, charged: r2(p.charged), paid: r2(p.paid), diff, customer: traderName.get(trdr) ?? `#${trdr}` });
    }
  }
  projectRows.sort((x, y) => y.diff - x.diff);

  const parties: MatchParty[] = [...acc].map(([trdr, a]) => ({
    trdr, name: traderName.get(trdr) ?? `#${trdr}`, charged: r2(a.charged), paid: r2(a.paid),
  }));

  return {
    rows,
    projects: projectRows,
    suspects: findSuspectPairs({ parties, payments: paymentsOf, docs }),
    totals: overpayTotals(rows),
    customersWithMoves: acc.size,
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}
