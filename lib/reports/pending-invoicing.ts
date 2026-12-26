import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { classifyByFincode, classifyPurchase, creditReturnsGoods, purchaseSeriesMap, type PurchaseKind } from '@/lib/purchase-kinds';
import {
  daysSince, QTY_EPS,
  type PendingDelivery, type PendingGroup, type PendingInvoicingReport, type PendingLine,
  type PriceSource, type ProjectMaterial, type ProjectMaterialsRow,
} from './pending-invoicing-core';

/**
 * «Προς τιμολόγηση» — τι έχει φύγει ή αγοραστεί για έργο και δεν έχει τιμολογηθεί.
 *
 * ΠΑΡΑΔΟΣΕΙΣ. Δελτία αποστολής / συνοδευτικά διακίνησης (σειρές πωλήσεων που δεν είναι τιμολόγιο,
 * πιστωτικό, παραγγελία ή προσφορά — και δεν είναι *παραλαβή* από πελάτη). Τιμολογημένο θεωρείται
 * ό,τι τράβηξε τιμολόγιο μέσω `MTRLINES.FINDOCS`, που δείχνει το παραστατικό προέλευσης. Επειδή η
 * αλυσίδα είναι Προσφορά → Παραγγελία → ΔΑ → Τιμολόγιο και το τιμολόγιο μπορεί να κοπεί ΚΑΤΕΥΘΕΙΑΝ
 * από την παραγγελία, καλύπτουμε και τις δύο αναφορές: το ίδιο το δελτίο ΚΑΙ την προέλευσή του.
 *
 * ΤΙΜΗ. Τα περισσότερα δελτία φεύγουν με αξία 0. Η προτεινόμενη τιμή ψάχνεται με σειρά
 * αξιοπιστίας: γραμμή δελτίου → σύμβαση/προσφορά του έργου → παραστατικό προέλευσης →
 * τιμοκατάλογος είδους → τελευταία πώληση. Η πηγή γράφεται δίπλα σε κάθε γραμμή — ποτέ σιωπηλά.
 *
 * ΕΡΓΟ. Από το PRJC του παραστατικού (ή της γραμμής), αλλιώς από την αντιστοίχιση που έκανε ο
 * χρήστης μέσα στην εφαρμογή (`DeliveryProjectMatch`). Το SoftOne δεν γράφεται ποτέ από εδώ.
 *
 * Όλα από τον καθρέφτη παραστατικών — καμία κλήση στο SoftOne.
 */
const SALES = 1351;
const PURCHASES = 1251;
const GOODS = 51;
/** «Δελτίο ποσοτικής παραλαβής από πελάτη»: έρχεται, δεν φεύγει — δεν τιμολογείται. */
const INBOUND = /παραλαβ/i;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const iso = (d: Date | null) => (d ? d.toISOString() : null);

type Line = { findoc: number; mtrl: number | null; qty1: number; netLineVal: number; prjc: number | null; findocs: number | null; sodtype: number | null };

export async function pendingInvoicingReport(now = Date.now()): Promise<PendingInvoicingReport> {
  const [heads, saleSeries, purchaseSeries, matches, mirror] = await Promise.all([
    prisma.softoneFindoc.findMany({
      where: { sosource: { in: [SALES, PURCHASES] }, isCancel: 0 },
      select: { findoc: true, fincode: true, trnDate: true, sosource: true, series: true, trdr: true, prjc: true },
    }),
    prisma.softoneDocSeries.findMany({ where: { sosource: SALES }, select: { code: true, name: true } }),
    purchaseSeriesMap(),
    prisma.deliveryProjectMatch.findMany({ select: { findoc: true, prjc: true } }),
    docMirror(),
  ]);

  const headById = new Map(heads.map((h) => [h.findoc, h]));
  const lines: Line[] = await prisma.softoneMtrLine.findMany({
    where: { findoc: { in: [...headById.keys()] } },
    select: { findoc: true, mtrl: true, qty1: true, netLineVal: true, prjc: true, findocs: true, sodtype: true },
  });

  const saleSeriesName = new Map(saleSeries.map((s) => [s.code, s.name]));
  const kindOf = (h: { sosource: number; series: string; fincode?: string }): PurchaseKind => {
    const name = h.sosource === SALES ? saleSeriesName.get(h.series) : purchaseSeries.get(h.series)?.section;
    // Σειρά εκτός μητρώου: το πρόθεμα του αριθμού λέει τι είναι.
    if (name == null) return classifyByFincode(h.fincode) ?? 'movement';
    return h.sosource === SALES ? classifyPurchase(name) : purchaseSeries.get(h.series)?.kind ?? 'movement';
  };
  const sectionOf = (h: { sosource: number; series: string }) => (h.sosource === SALES
    ? saleSeriesName.get(h.series) ?? null
    : purchaseSeries.get(h.series)?.section ?? null);

  // ── Τι έχει ήδη τιμολογηθεί, ανά (παραστατικό προέλευσης, είδος) ───────────────────────────────
  const invoicedBySource = new Map<string, number>();
  /** Τελευταία τιμή πώλησης ανά είδος — εφεδρεία τιμολόγησης. */
  const lastSale = new Map<number, { date: string; price: number }>();
  for (const l of lines) {
    const h = headById.get(l.findoc);
    if (!h || h.sosource !== SALES || l.mtrl == null) continue;
    const kind = kindOf(h);
    if (kind !== 'invoice' && kind !== 'credit') continue;
    if (l.findocs && l.findocs > 0) {
      const key = `${l.findocs}:${l.mtrl}`;
      const sign = kind === 'credit' && creditReturnsGoods(sectionOf(h)) ? -1 : kind === 'credit' ? 0 : 1;
      invoicedBySource.set(key, (invoicedBySource.get(key) ?? 0) + sign * l.qty1);
    }
    if (kind === 'invoice' && l.qty1 > 0 && l.netLineVal > 0) {
      const date = iso(h.trnDate) ?? '';
      const prev = lastSale.get(l.mtrl);
      if (!prev || date > prev.date) lastSale.set(l.mtrl, { date, price: l.netLineVal / l.qty1 });
    }
  }

  // ── Οι ανοιχτές γραμμές παράδοσης ──────────────────────────────────────────────────────────────
  type Open = { head: typeof heads[number]; mtrl: number; delivered: number; invoiced: number; value: number; prjc: number | null; src: number | null };
  const open = new Map<string, Open>();
  const seriesSeen = new Map<string, { name: string; docs: Set<number> }>();
  for (const l of lines) {
    const h = headById.get(l.findoc);
    if (!h || h.sosource !== SALES || l.mtrl == null || l.mtrl <= 0) continue;
    // Σειρά χωρίς όνομα στο μητρώο ΔΕΝ είναι δελτίο: οι παλιές σειρές του 2024 (7061, 7099…) είναι
    // τιμολόγια («ΤΙΜ…») που έφυγαν από το μητρώο, και θα μετριόνταν ως ατιμολόγητες παραδόσεις.
    const name = saleSeriesName.get(h.series);
    if (!name || kindOf(h) !== 'movement' || INBOUND.test(name)) continue;

    const key = `${h.findoc}:${l.mtrl}`;
    const row = open.get(key) ?? {
      head: h, mtrl: l.mtrl, delivered: 0, value: 0, prjc: l.prjc ?? h.prjc, src: l.findocs && l.findocs > 0 ? l.findocs : null,
      // Τιμολογημένο: ό,τι γράφτηκε με αναφορά στο δελτίο ΚΑΙ ό,τι γράφτηκε με αναφορά στην προέλευσή του.
      invoiced: (invoicedBySource.get(`${h.findoc}:${l.mtrl}`) ?? 0)
        + (l.findocs && l.findocs > 0 ? invoicedBySource.get(`${l.findocs}:${l.mtrl}`) ?? 0 : 0),
    };
    row.delivered += l.qty1;
    row.value += l.netLineVal;
    open.set(key, row);
  }

  const pending = [...open.values()].filter((o) => o.delivered - o.invoiced > QTY_EPS);
  for (const o of pending) {
    const e = seriesSeen.get(o.head.series) ?? { name: saleSeriesName.get(o.head.series) ?? `Σειρά ${o.head.series}`, docs: new Set<number>() };
    e.docs.add(o.head.findoc);
    seriesSeen.set(o.head.series, e);
  }

  // ── Τα ονόματα και οι τιμές που χρειάζονται οι ανοιχτές γραμμές ────────────────────────────────
  const matchByDoc = new Map(matches.map((m) => [m.findoc, m.prjc]));
  /**
   * Το έργο του δελτίου. PRJC που δεν αντιστοιχεί σε έργο (τα παραστατικά κουβαλούν και σκουπίδια,
   * π.χ. PRJC 1) μετράει σαν «χωρίς έργο», ώστε να μπορεί ο χρήστης να το αντιστοιχίσει.
   */
  const prjcOf = (o: Open) => (o.prjc && projectOf.has(o.prjc) ? o.prjc : matchByDoc.get(o.head.findoc) ?? null);
  const neededMtrls = [...new Set([...pending.map((o) => o.mtrl), ...lines.filter((l) => l.sodtype === GOODS && l.mtrl).map((l) => l.mtrl!)])];

  const [items, traders, projects, units, contractLines] = await Promise.all([
    prisma.softoneItem.findMany({ where: { mtrl: { in: neededMtrls } }, select: { mtrl: true, code: true, name: true, unit1: true, price: true } }),
    prisma.softoneTrader.findMany({ select: { trdr: true, name: true } }),
    prisma.softoneProject.findMany({ select: { prjc: true, code: true, name: true, isActive: true, closeDate: true } }),
    prisma.softoneUnit.findMany({ select: { code: true, shortcut: true } }),
    prisma.contractLine.findMany({
      where: { mtrl: { not: null }, inactive: false, contract: { prjc: { not: null }, status: { notIn: ['CANCELLED'] } } },
      select: { mtrl: true, unitPrice: true, discount: true, contract: { select: { prjc: true, stage: true, updatedAt: true } } },
    }),
  ]);
  const itemOf = new Map(items.map((i) => [i.mtrl, i]));
  const traderName = new Map(traders.map((t) => [t.trdr, t.name]));
  const projectOf = new Map(projects.map((p) => [p.prjc, p]));
  const unitShortcut = new Map(units.map((u) => [String(u.code), u.shortcut]));

  /** Τιμή από σύμβαση/προσφορά του έργου· η σύμβαση (stage CONTRACT) νικά την προσφορά. */
  const contractPrice = new Map<string, { price: number; rank: number }>();
  for (const cl of contractLines) {
    const prjc = cl.contract.prjc;
    if (prjc == null || cl.mtrl == null) continue;
    const rank = (cl.contract.stage === 'CONTRACT' ? 2 : 1) * 1e13 + cl.contract.updatedAt.getTime();
    const key = `${prjc}:${cl.mtrl}`;
    const prev = contractPrice.get(key);
    if (!prev || rank > prev.rank) contractPrice.set(key, { price: cl.unitPrice * (1 - (cl.discount || 0) / 100), rank });
  }

  /** Τιμή γραμμής παραστατικού προέλευσης (παραγγελία/προσφορά) ανά (findoc, είδος). */
  const sourcePrice = new Map<string, number>();
  for (const l of lines) {
    if (l.mtrl == null || l.qty1 <= 0 || l.netLineVal <= 0) continue;
    sourcePrice.set(`${l.findoc}:${l.mtrl}`, l.netLineVal / l.qty1);
  }

  function priceFor(o: Open): { unitPrice: number | null; priceSource: PriceSource } {
    if (o.value > 0 && o.delivered > 0) return { unitPrice: round2(o.value / o.delivered), priceSource: 'line' };
    const prjc = prjcOf(o);
    const c = prjc != null ? contractPrice.get(`${prjc}:${o.mtrl}`) : undefined;
    if (c && c.price > 0) return { unitPrice: round2(c.price), priceSource: 'contract' };
    const src = o.src != null ? sourcePrice.get(`${o.src}:${o.mtrl}`) : undefined;
    if (src && src > 0) return { unitPrice: round2(src), priceSource: 'source' };
    const cat = itemOf.get(o.mtrl)?.price;
    if (cat && cat > 0) return { unitPrice: round2(cat), priceSource: 'catalog' };
    const ls = lastSale.get(o.mtrl);
    if (ls && ls.price > 0) return { unitPrice: round2(ls.price), priceSource: 'lastSale' };
    return { unitPrice: null, priceSource: 'none' };
  }

  // ── Δελτία με τις ανοιχτές γραμμές τους ────────────────────────────────────────────────────────
  const byDoc = new Map<number, PendingDelivery>();
  for (const o of pending) {
    const item = itemOf.get(o.mtrl);
    const openQty = round2(o.delivered - o.invoiced);
    const { unitPrice, priceSource } = priceFor(o);
    const line: PendingLine = {
      mtrl: o.mtrl,
      code: item?.code ?? `#${o.mtrl}`,
      name: item?.name ?? `Είδος #${o.mtrl}`,
      unit: item?.unit1 ? unitShortcut.get(item.unit1) ?? null : null,
      deliveredQty: round2(o.delivered),
      invoicedQty: round2(o.invoiced),
      openQty,
      unitPrice,
      priceSource,
      amount: unitPrice != null ? round2(openQty * unitPrice) : null,
    };

    const h = o.head;
    const prjc = prjcOf(o);
    const project = prjc != null ? projectOf.get(prjc) : undefined;
    const date = iso(h.trnDate);
    const doc = byDoc.get(h.findoc) ?? {
      findoc: h.findoc,
      fincode: h.fincode || `#${h.findoc}`,
      date,
      ageDays: daysSince(date, now),
      series: h.series,
      seriesName: saleSeriesName.get(h.series) ?? null,
      customer: h.trdr != null ? traderName.get(h.trdr) ?? `#${h.trdr}` : null,
      trdr: h.trdr,
      prjc,
      project: project ? `${project.code} · ${project.name}` : null,
      projectFrom: prjc == null ? null : (h.prjc && h.prjc > 0) || (o.prjc && o.prjc > 0) ? 'softone' : 'app',
      lines: [],
      openQty: 0,
      amount: 0,
      unpricedLines: 0,
    };
    doc.lines.push(line);
    doc.openQty = round2(doc.openQty + openQty);
    doc.amount = round2(doc.amount + (line.amount ?? 0));
    if (line.amount == null) doc.unpricedLines += 1;
    byDoc.set(h.findoc, doc);
  }

  // ── Ομαδοποίηση: ανά έργο, αλλιώς ανά πελάτη ───────────────────────────────────────────────────
  const groups = new Map<string, PendingGroup>();
  for (const doc of byDoc.values()) {
    const key = doc.prjc != null ? `p:${doc.prjc}` : `c:${doc.trdr ?? 0}`;
    const g = groups.get(key) ?? {
      key,
      kind: doc.prjc != null ? 'project' as const : 'customer' as const,
      label: doc.prjc != null ? doc.project ?? `#${doc.prjc}` : doc.customer ?? 'Χωρίς πελάτη',
      prjc: doc.prjc,
      customers: [],
      docs: [],
      docCount: 0,
      lineCount: 0,
      openQty: 0,
      amount: 0,
      unpricedLines: 0,
      oldest: null,
      ageDays: 0,
    };
    g.docs.push(doc);
    g.docCount += 1;
    g.lineCount += doc.lines.length;
    g.openQty = round2(g.openQty + doc.openQty);
    g.amount = round2(g.amount + doc.amount);
    g.unpricedLines += doc.unpricedLines;
    if (doc.customer && !g.customers.includes(doc.customer)) g.customers.push(doc.customer);
    if (doc.date && (g.oldest == null || doc.date < g.oldest)) g.oldest = doc.date;
    if (doc.ageDays > g.ageDays) g.ageDays = doc.ageDays;
    groups.set(key, g);
  }
  for (const g of groups.values()) g.docs.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

  return {
    groups: [...groups.values()].sort((a, b) => b.amount - a.amount || b.ageDays - a.ageDays),
    materials: projectMaterials(lines, headById, kindOf, { itemOf, projectOf, traderName, unitShortcut }),
    seriesOptions: [...seriesSeen].map(([code, v]) => ({ code, name: v.name, docs: v.docs.size })).sort((a, b) => b.docs - a.docs),
    projectOptions: projects
      .filter((p) => p.isActive && p.closeDate == null)
      .map((p) => ({ prjc: p.prjc, label: `${p.code} · ${p.name}` }))
      .sort((a, b) => a.label.localeCompare(b.label, 'el')),
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}

/**
 * Υλικά αγορασμένα ΓΙΑ ένα έργο που δεν έχουν τιμολογηθεί στον πελάτη του. Άλλη οπτική από τις
 * παραδόσεις: εδώ μετρά το PRJC της αγοράς, όχι το δελτίο — ένα υλικό μπορεί να φαίνεται και στις
 * δύο όψεις.
 */
function projectMaterials(
  lines: Line[],
  headById: Map<number, { findoc: number; sosource: number; series: string; trdr: number | null; prjc: number | null }>,
  kindOf: (h: { sosource: number; series: string }) => PurchaseKind,
  ref: {
    itemOf: Map<number, { code: string; name: string; unit1: string | null }>;
    projectOf: Map<number, { prjc: number; code: string; name: string }>;
    traderName: Map<number, string>;
    unitShortcut: Map<string, string>;
  },
): ProjectMaterialsRow[] {
  type Cell = { bought: number; cost: number; invoiced: number; revenue: number };
  const cells = new Map<string, Cell>();
  const projectTrdr = new Map<number, number>();
  const cell = (prjc: number, mtrl: number) => {
    const k = `${prjc}:${mtrl}`;
    const c = cells.get(k) ?? { bought: 0, cost: 0, invoiced: 0, revenue: 0 };
    cells.set(k, c);
    return c;
  };

  for (const l of lines) {
    const h = headById.get(l.findoc);
    if (!h || l.mtrl == null || l.mtrl <= 0 || l.sodtype !== GOODS) continue;
    const prjc = l.prjc ?? h.prjc;
    if (prjc == null || prjc <= 0) continue;
    const kind = kindOf(h);
    if (kind !== 'invoice' && kind !== 'credit') continue;
    const sign = kind === 'credit' ? -1 : 1;
    const c = cell(prjc, l.mtrl);
    if (h.sosource === PURCHASES) {
      c.bought += sign * l.qty1;
      c.cost += sign * l.netLineVal;
    } else {
      c.invoiced += sign * l.qty1;
      c.revenue += sign * l.netLineVal;
      if (h.trdr != null && !projectTrdr.has(prjc)) projectTrdr.set(prjc, h.trdr);
    }
  }

  const rows = new Map<number, ProjectMaterialsRow>();
  for (const [key, c] of cells) {
    const [prjcStr, mtrlStr] = key.split(':');
    const prjc = Number(prjcStr); const mtrl = Number(mtrlStr);
    if (c.bought <= QTY_EPS) continue; // μόνο ό,τι αγοράστηκε για το έργο
    const p = ref.projectOf.get(prjc);
    if (!p) continue; // PRJC που δεν είναι έργο (σκουπίδια παραστατικού)
    const item = ref.itemOf.get(mtrl);
    const openQty = round2(Math.max(0, c.bought - c.invoiced));
    const unitCost = c.bought > 0 ? c.cost / c.bought : 0;
    const row = rows.get(prjc) ?? {
      prjc,
      code: p.code,
      name: p.name,
      customer: projectTrdr.has(prjc) ? ref.traderName.get(projectTrdr.get(prjc)!) ?? null : null,
      boughtCost: 0,
      invoicedRevenue: 0,
      openCost: 0,
      items: [] as ProjectMaterial[],
    };
    row.boughtCost = round2(row.boughtCost + c.cost);
    row.invoicedRevenue = round2(row.invoicedRevenue + c.revenue);
    if (openQty > QTY_EPS) {
      const openCost = round2(openQty * unitCost);
      row.openCost = round2(row.openCost + openCost);
      row.items.push({
        mtrl,
        code: item?.code ?? `#${mtrl}`,
        name: item?.name ?? `Είδος #${mtrl}`,
        unit: item?.unit1 ? ref.unitShortcut.get(item.unit1) ?? null : null,
        boughtQty: round2(c.bought),
        invoicedQty: round2(Math.max(0, c.invoiced)),
        openQty,
        openCost,
      });
    }
    rows.set(prjc, row);
  }

  for (const r of rows.values()) r.items.sort((a, b) => b.openCost - a.openCost);
  return [...rows.values()].filter((r) => r.items.length > 0).sort((a, b) => b.openCost - a.openCost);
}
