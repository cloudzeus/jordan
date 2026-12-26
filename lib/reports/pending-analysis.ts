import 'server-only';
import { prisma } from '@/lib/db';
import { classifyByFincode, classifyPurchase, purchaseSeriesMap } from '@/lib/purchase-kinds';
import { findDiscrepancies, judge, type AnalysisDoc, type PendingAnalysis } from './pending-analysis-core';

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const PURCHASES = 1251;
const SALES = 1351;
/** Εμβάσματα/εισπράξεις πελατών — από εκεί βγαίνουν οι προκαταβολές. */
const CASH = 1413;

/**
 * «Γιατί εκκρεμεί αυτό;» — όλη η ιστορία ενός είδους σε ένα έργο, σε μία κλήση: αγορές, πωλήσεις,
 * δελτία, πιστωτικά, παραγγελίες και τα εμβάσματα του πελάτη. Στο τέλος, τι προτείνουμε.
 *
 * Διαβάζει μόνο τον καθρέφτη· δεν γράφει πουθενά και δεν αγγίζει το SoftOne.
 */
export async function pendingAnalysis(
  mtrl: number,
  prjc: number | null,
  /** Το υπόλοιπο όπως το δείχνει η αναφορά (έχει ήδη αφαιρέσει αποθήκη και έχει τιμή). */
  reported?: { openQty: number; openValue: number },
): Promise<PendingAnalysis | null> {
  const item = await prisma.softoneItem.findUnique({ where: { mtrl }, select: { mtrl: true, code: true, name: true, unit1: true } });
  if (!item) return null;

  const [unit, project, lines, series, purchaseSeries, stock, sameAs] = await Promise.all([
    item.unit1 != null ? prisma.softoneUnit.findFirst({ where: { code: Number(item.unit1) }, select: { shortcut: true } }) : null,
    prjc != null ? prisma.softoneProject.findUnique({ where: { prjc }, select: { prjc: true, code: true, name: true, trdr: true } }) : null,
    prisma.softoneMtrLine.findMany({ where: { mtrl }, select: { findoc: true, qty1: true, netLineVal: true, prjc: true, sodtype: true } }),
    prisma.softoneDocSeries.findMany({ select: { sosource: true, code: true, name: true, section: true } }),
    purchaseSeriesMap(),
    prisma.softoneStock.groupBy({ by: ['whouse'], where: { mtrl }, _sum: { qty: true } }),
    prisma.itemSameAs.findMany({ where: { mtrl }, select: { groupKey: true } }),
  ]);

  const heads = await prisma.softoneFindoc.findMany({
    where: { findoc: { in: lines.map((l) => l.findoc) } },
    select: { findoc: true, fincode: true, series: true, sosource: true, trnDate: true, trdr: true, prjc: true, isCancel: true },
  });
  const headById = new Map(heads.map((h) => [h.findoc, h]));
  const seriesOf = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s]));
  /** Ίδια κατάταξη με την αναφορά: αγορές από το μητρώο τύπων, πωλήσεις από τις σειρές. */
  const kindOf = (sosource: number, code: string, fincode?: string) => {
    if (sosource === PURCHASES) {
      const r = purchaseSeries.get(code);
      return { kind: r?.kind ?? classifyByFincode(fincode) ?? ('movement' as const), name: r?.name ?? null };
    }
    const r = seriesOf.get(`${sosource}:${code}`);
    // Σειρά εκτός μητρώου (παλιά χρήση): κρίνε από το πρόθεμα του αριθμού.
    return { kind: r ? classifyPurchase(r.name) : classifyByFincode(fincode) ?? ('movement' as const), name: r?.name ?? null };
  };
  // Ο πελάτης του έργου μπαίνει κι αυτός: στις εισπράξεις η κεφαλή κρατά τον χρηματικό λογαριασμό.
  const traderIds = [...new Set([...heads.map((h) => h.trdr), project?.trdr].filter((n): n is number => n != null))];
  const traders = await prisma.softoneTrader.findMany({ where: { trdr: { in: traderIds } }, select: { trdr: true, name: true } });
  const traderName = new Map(traders.map((t) => [t.trdr, t.name]));
  const projects = await prisma.softoneProject.findMany({ select: { prjc: true, code: true, name: true } });
  const projectLabel = new Map(projects.map((p) => [p.prjc, `${p.code} · ${p.name}`]));

  const owner = project?.trdr ?? null;
  const docs: AnalysisDoc[] = [];
  let boughtQty = 0;
  let invoicedQty = 0;
  let offProjectQty = 0;
  let receivedQty = 0;   // δελτία παραλαβής από προμηθευτή
  let deliveredQty = 0;  // δελτία αποστολής στον πελάτη
  let paid = 0;

  for (const l of lines) {
    const h = headById.get(l.findoc);
    if (!h || h.isCancel !== 0) continue;
    const info = kindOf(h.sosource, h.series, h.fincode);
    const kind = info.kind;
    const linePrjc = l.prjc ?? h.prjc ?? null;
    const sameProject = prjc != null && linePrjc === prjc;
    const sameCustomer = owner != null && h.trdr === owner;
    // Κρατάμε ό,τι αφορά αυτό το έργο ή τον πελάτη του — αλλιώς ο πίνακας γεμίζει άσχετα.
    if (!sameProject && !sameCustomer) continue;

    const d: AnalysisDoc = {
      kind:
        kind === 'credit' ? 'credit'
        : kind === 'order' ? 'order'
        : kind === 'invoice' ? (h.sosource === PURCHASES ? 'purchase' : 'sale')
        : 'delivery',
      fincode: h.fincode,
      series: h.series,
      seriesName: info.name,
      date: h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null,
      party: h.trdr != null ? traderName.get(h.trdr) ?? `#${h.trdr}` : null,
      project: linePrjc != null ? projectLabel.get(linePrjc) ?? `#${linePrjc}` : null,
      qty: l.qty1,
      value: l.netLineVal,
      noProject: linePrjc == null,
    };
    docs.push(d);

    if (kind !== 'invoice' && kind !== 'credit') {
      /*
       * Δελτίο: κινεί ποσότητα χωρίς να τιμολογεί. Εδώ κρύβεται η συνηθέστερη εκκρεμότητα —
       * «το πήρε ο πελάτης, δεν κόπηκε τιμολόγιο».
       */
      if (kind === 'movement' && l.qty1 > 0) {
        if (h.sosource === PURCHASES && sameProject) receivedQty += l.qty1;
        if (h.sosource === SALES && (sameProject || sameCustomer)) deliveredQty += l.qty1;
      }
      continue;
    }
    const sign = kind === 'credit' ? -1 : 1;
    if (h.sosource === PURCHASES && sameProject) boughtQty += sign * l.qty1;
    if (h.sosource === SALES) {
      if (sameProject) invoicedQty += sign * l.qty1;
      else if (sameCustomer && linePrjc == null) offProjectQty += sign * l.qty1;
    }
  }

  // Αδελφοί κωδικοί (ίδιο προϊόν): τι τιμολόγησαν σε αυτό το έργο.
  let siblingQty = 0;
  const groupKey = sameAs[0]?.groupKey;
  if (groupKey && prjc != null) {
    const mates = await prisma.itemSameAs.findMany({ where: { groupKey, NOT: { mtrl } }, select: { mtrl: true } });
    if (mates.length) {
      const mateLines = await prisma.softoneMtrLine.findMany({
        where: { mtrl: { in: mates.map((m) => m.mtrl) } },
        select: { findoc: true, qty1: true, prjc: true },
      });
      const mateHeads = await prisma.softoneFindoc.findMany({
        where: { findoc: { in: mateLines.map((l) => l.findoc) }, sosource: SALES, isCancel: 0 },
        select: { findoc: true, series: true, prjc: true },
      });
      const mh = new Map(mateHeads.map((h) => [h.findoc, h]));
      for (const l of mateLines) {
        const h = mh.get(l.findoc);
        if (!h) continue;
        if ((l.prjc ?? h.prjc) !== prjc) continue;
        if (kindOf(SALES, h.series).kind !== 'invoice') continue;
        siblingQty += l.qty1;
      }
    }
  }

  /*
   * Χρεοπιστώσεις: και τα δύο σκέλη αφορούν ΟΛΟΝ τον πελάτη, όχι μόνο αυτό το είδος — αλλιώς
   * συγκρίνεις την αξία ενός κωδικού με όλες τις εισπράξεις και βγάζει φανταστική προκαταβολή.
   */
  let charged = 0;
  let unassignedPayments = 0;
  if (owner != null) {
    const salesHeads = await prisma.softoneFindoc.findMany({
      where: { sosource: SALES, trdr: owner, isCancel: 0 },
      select: { series: true, fincode: true, total: true },
    });
    for (const h of salesHeads) {
      const k = kindOf(SALES, h.series, h.fincode).kind;
      if (k === 'invoice') charged += h.total;
      else if (k === 'credit') charged -= h.total;
    }
  }
  if (owner != null) {
    const payLines = await prisma.softoneTrdLine.findMany({ where: { trdr: owner }, select: { findoc: true, lineVal: true, prjc: true } });
    const matched = new Map(
      (await prisma.paymentProjectMatch.findMany({ where: { trdr: owner }, select: { findoc: true, prjc: true } })).map((m) => [m.findoc, m.prjc]),
    );
    const payHeads = await prisma.softoneFindoc.findMany({
      where: { findoc: { in: payLines.map((l) => l.findoc) }, sosource: CASH, isCancel: 0 },
      select: { findoc: true, fincode: true, series: true, trnDate: true, prjc: true },
    });
    const ph = new Map(payHeads.map((h) => [h.findoc, h]));
    for (const l of payLines) {
      const h = ph.get(l.findoc);
      if (!h) continue;
      const linePrjc = l.prjc ?? h.prjc ?? null;
      const ours = matched.get(h.findoc) ?? null;
      docs.push({
        kind: 'payment',
        findoc: h.findoc,
        assignedProject: ours != null ? projectLabel.get(ours) ?? `#${ours}` : null,
        fincode: h.fincode,
        series: h.series,
        seriesName: seriesOf.get(`${CASH}:${h.series}`)?.name ?? null,
        date: h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null,
        party: traderName.get(owner) ?? `#${owner}`,
        project: linePrjc != null ? projectLabel.get(linePrjc) ?? `#${linePrjc}` : null,
        qty: null,
        value: l.lineVal,
        noProject: linePrjc == null,
      });
      // Δεμένο με έργο από εμάς = δεν είναι πια αδιάθετη προκαταβολή.
      paid += l.lineVal;
      if (linePrjc == null && ours == null) unassignedPayments += l.lineVal;
    }
  }

  docs.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

  const stockRows = stock.map((r) => ({ whouse: r.whouse, qty: round3(r._sum.qty ?? 0) })).filter((r) => Math.abs(r.qty) > 0.001);
  const stockQty = Math.max(0, stockRows.reduce((t, r) => t + r.qty, 0));
  const gross = Math.max(0, Math.round((boughtQty - invoicedQty - offProjectQty - siblingQty) * 1000) / 1000);
  // Η αναφορά έχει ήδη αφαιρέσει το απόθεμα και έχει βρει τιμή — μη βγάζεις άλλο νούμερο από αυτήν.
  const openQty = reported ? reported.openQty : gross;
  const lastSale = [...docs].reverse().find((d) => d.kind === 'sale' && d.qty && d.qty > 0);
  const price = lastSale && lastSale.qty ? lastSale.value / lastSale.qty : 0;

  const base = {
    code: item.code,
    name: item.name,
    unit: unit?.shortcut ?? null,
    project: project ? `${project.code} · ${project.name}` : null,
    customer: owner != null ? traderName.get(owner) ?? `#${owner}` : null,
    boughtQty: Math.round(boughtQty * 1000) / 1000,
    invoicedQty: Math.round(invoicedQty * 1000) / 1000,
    offProjectQty: Math.round(offProjectQty * 1000) / 1000,
    siblingQty: Math.round(siblingQty * 1000) / 1000,
    stockQty: Math.round(stockQty * 1000) / 1000,
    openQty,
    openValue: reported ? reported.openValue : Math.round(openQty * price * 100) / 100,
    unassignedPayments: Math.round(unassignedPayments * 100) / 100,
    movement: {
      purchasedQty: round3(boughtQty),
      receivedQty: round3(receivedQty),
      deliveredQty: round3(deliveredQty),
      invoicedQty: round3(invoicedQty),
      offProjectQty: round3(offProjectQty),
      siblingQty: round3(siblingQty),
      stock: stockRows,
    },
    ledger: {
      charged: Math.round(charged * 100) / 100,
      paid: Math.round(paid * 100) / 100,
      unassignedPayments: Math.round(unassignedPayments * 100) / 100,
    },
    docs,
  };
  return { ...base, ...judge(base), discrepancies: findDiscrepancies(base) };
}
