import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { buildFamilies } from './item-families-core';
import { classifyPurchase, creditReturnsGoods, purchaseSeriesMap, PURCHASE_KIND_LABEL, type PurchaseKind } from '@/lib/purchase-kinds';
import {
  LINES_PER_ITEM, soldStateOf, totalsOf,
  type ProjectRemainder, type PurchaseToSalesReport, type PurchaseToSalesRow, type ReportLine,
} from './purchase-to-sales-core';
import type { PriceSource } from './pending-invoicing-core';

/**
 * «Αγορές → Πωλήσεις»: κάθε ΠΡΟΪΟΝ που αγοράσαμε, πόσο από αυτό πουλήθηκε, σε ποιους πελάτες και
 * ποια έργα.
 *
 * Διαβάζει ΜΟΝΟ τον καθρέφτη (`SoftoneFindoc` + `SoftoneMtrLine`), όπως το μητρώο παραστατικών: η
 * αναφορά σαρώνει όλη τη χρήση, οπότε ζωντανή κλήση στο SoftOne δεν έχει νόημα — η σελίδα λέει πόσο
 * φρέσκος είναι ο καθρέφτης.
 *
 * Τι μετράει: ΜΟΝΟ παραστατικά που κινούν την ποσότητα του είδους στο SoftOne — τιμολόγια,
 * **αποδείξεις λιανικής** (οι περισσότερες πωλήσεις γίνονται με απόδειξη) και πιστωτικά/επιστροφές.
 * Παραγγελίες, προσφορές και δελτία ΔΕΝ εμφανίζονται καν: δεν αλλάζουν απόθεμα και θα μετρούσαν την
 * ίδια κίνηση δύο και τρεις φορές (lib/purchase-kinds). Τα πιστωτικά έκπτωσης αλλάζουν μόνο αξία,
 * οπότε λείπουν από τις λίστες και μετριούνται χωριστά (`valueOnlyDocs`).
 *
 * Ποσότητες στη ΒΑΣΙΚΗ μονάδα (QTY1), ώστε αγορά και πώληση να συγκρίνονται ακόμη κι όταν
 * αγοράζουμε σε κιβώτια και πουλάμε σε τεμάχια.
 */
const PURCHASES = 1251;
const SALES = 1351;
/** Γραμμές ειδών (SODTYPE 51). Οι υπηρεσίες (52) και τα έξοδα (53) δεν είναι εμπόρευμα. */
const GOODS = 51;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Ανοχή ποσότητας: στρογγυλοποιήσεις μονάδων δεν είναι εκκρεμότητα. */
const EPS = 0.001;

type Head = {
  findoc: number; fincode: string; trnDate: Date | null; sosource: number; series: string;
  trdr: number | null; prjc: number | null;
};

export async function purchaseToSalesReport(opts: { year?: number | null } = {}): Promise<PurchaseToSalesReport> {
  const [heads, purchaseSeries, saleSeries, mirror] = await Promise.all([
    prisma.softoneFindoc.findMany({
      where: { sosource: { in: [PURCHASES, SALES] }, isCancel: 0 },
      select: { findoc: true, fincode: true, trnDate: true, sosource: true, series: true, trdr: true, prjc: true },
    }),
    purchaseSeriesMap(),
    prisma.softoneDocSeries.findMany({ where: { sosource: SALES }, select: { code: true, name: true, section: true } }),
    docMirror(),
  ]);

  const headById = new Map<number, Head>(heads.map((h) => [h.findoc, h]));
  // Οικονομικό έτος = ημερολογιακό. Τα παραστατικά τα φορτώνουμε ΟΛΑ (η τελευταία τιμή πώλησης
  // χρειάζεται όλη τη χρήση) και κόβουμε το έτος στη συγκέντρωση.
  const years = [...new Set(heads.map((h) => h.trnDate?.getUTCFullYear()).filter((y): y is number => y != null))]
    .sort((a, b) => b - a);
  const year = opts.year != null && years.includes(opts.year) ? opts.year : null;
  const inYear = (h: Head) => year == null || h.trnDate?.getUTCFullYear() === year;

  const lines = await prisma.softoneMtrLine.findMany({
    where: { sodtype: GOODS, findoc: { in: [...headById.keys()] } },
    select: { findoc: true, mtrl: true, qty1: true, netLineVal: true, prjc: true },
  });

  const mtrls = [...new Set(lines.map((l) => l.mtrl).filter((n): n is number => n != null && n > 0))];
  const [items, traders, projects, units, contractLines, sameAs, stock] = await Promise.all([
    prisma.softoneItem.findMany({ where: { mtrl: { in: mtrls } }, select: { mtrl: true, code: true, name: true, unit1: true, price: true } }),
    prisma.softoneTrader.findMany({ select: { trdr: true, name: true } }),
    prisma.softoneProject.findMany({ select: { prjc: true, code: true, name: true } }),
    prisma.softoneUnit.findMany({ select: { code: true, shortcut: true } }),
    prisma.contractLine.findMany({
      where: { mtrl: { not: null }, inactive: false, contract: { prjc: { not: null }, status: { notIn: ['CANCELLED'] } } },
      select: { mtrl: true, unitPrice: true, discount: true, contract: { select: { prjc: true, stage: true, updatedAt: true } } },
    }),
    // Ποιους κωδικούς έχει επιβεβαιώσει ο χρήστης ως το ίδιο προϊόν.
    prisma.itemSameAs.findMany({ select: { mtrl: true, groupKey: true } }),
    // Απόθεμα όλων των αποθηκών. ΜΟΝΟ ΘΕΤΙΚΟ μετράει: αρνητικό υπόλοιπο σημαίνει ότι το SoftOne
    // έχει χρεώσει περισσότερα απ' όσα παρέλαβε, όχι ότι χρωστάμε κι άλλη τιμολόγηση.
    prisma.softoneStock.groupBy({ by: ['mtrl'], _sum: { qty: true } }),
  ]);
  const stockOf = new Map(stock.map((s) => [s.mtrl, Math.max(0, s._sum.qty ?? 0)]));
  const itemOf = new Map(items.map((i) => [i.mtrl, i]));
  // Το `unit1` του είδους είναι ο ΚΩΔΙΚΟΣ της μονάδας (MTRUNIT) — η σύντμηση («τεμ.», «m²») ζει εδώ.
  const unitShortcut = new Map(units.map((u) => [String(u.code), u.shortcut]));
  const traderName = new Map(traders.map((t) => [t.trdr, t.name]));
  const projectName = new Map(projects.map((p) => [p.prjc, p.name || p.code]));

  /** Σειρά → τι είναι και πώς λέγεται. Οι αγορές από το μητρώο τύπων, οι πωλήσεις από τις σειρές. */
  const saleKind = new Map(saleSeries.map((s) => [s.code, { kind: classifyPurchase(s.name), name: s.name, section: s.section ?? s.name }]));
  const seriesInfo = (h: Head) => {
    const row = h.sosource === PURCHASES ? purchaseSeries.get(h.series) : saleKind.get(h.series);
    return { kind: (row?.kind ?? 'movement') as PurchaseKind, name: row?.name ?? null, section: row?.section ?? row?.name ?? null };
  };

  /** Τιμή τελευταίας πώλησης ανά είδος — ΟΛΗ η χρήση, ανεξάρτητα από το φίλτρο έτους. */
  const lastSalePrice = new Map<number, { date: string; price: number }>();
  /**
   * (είδος, έργο) → τι αγοράστηκε για το έργο και τι τιμολογήθηκε σε αυτό, σε ΟΛΗ τη χρήση. Η
   * εκκρεμότητα είναι σωρευτική ερώτηση: αν την κόψει το φίλτρο έτους, ένα υλικό που αγοράστηκε
   * πέρσι και τιμολογήθηκε φέτος φαίνεται ατιμολόγητο — χειρότερα, το «υπόλοιπο» μεγαλώνει όταν
   * στενεύεις το έτος.
   */
  type Cell = { bought: number; invoiced: number };
  const byProject = new Map<number, Map<number, Cell>>();
  for (const l of lines) {
    const head = headById.get(l.findoc);
    if (!head || l.mtrl == null || l.mtrl <= 0) continue;
    const { kind, section } = seriesInfo(head);
    if (kind !== 'invoice' && kind !== 'credit') continue;
    const sign = kind === 'credit' ? -1 : 1;
    const qtySign = kind === 'credit' && !creditReturnsGoods(section) ? 0 : sign;

    if (head.sosource === SALES && kind === 'invoice' && l.qty1 > 0 && l.netLineVal > 0) {
      const date = head.trnDate ? head.trnDate.toISOString() : '';
      const prev = lastSalePrice.get(l.mtrl);
      if (!prev || date > prev.date) lastSalePrice.set(l.mtrl, { date, price: l.netLineVal / l.qty1 });
    }

    const prjc = l.prjc ?? head.prjc;
    // Μόνο ΕΡΓΑ: ό,τι αγοράστηκε χωρίς έργο είναι απόθεμα («Μένει στο ράφι»), όχι εκκρεμότητα
    // τιμολόγησης — δεν υπάρχει κάποιος να τιμολογηθεί.
    if (prjc == null || prjc <= 0) continue;
    const perItem = byProject.get(l.mtrl) ?? new Map<number, Cell>();
    byProject.set(l.mtrl, perItem);
    const cell = perItem.get(prjc) ?? { bought: 0, invoiced: 0 };
    if (head.sosource === PURCHASES) cell.bought += qtySign * l.qty1;
    else cell.invoiced += qtySign * l.qty1;
    perItem.set(prjc, cell);
  }

  /** Τιμή από σύμβαση/προσφορά του έργου· η σύμβαση νικά την προσφορά, η πιο πρόσφατη την παλιά. */
  const contractPrice = new Map<string, { price: number; rank: number }>();
  for (const cl of contractLines) {
    const prjc = cl.contract.prjc;
    if (prjc == null || cl.mtrl == null) continue;
    const rank = (cl.contract.stage === 'CONTRACT' ? 2 : 1) * 1e13 + cl.contract.updatedAt.getTime();
    const key = `${prjc}:${cl.mtrl}`;
    const prev = contractPrice.get(key);
    if (!prev || rank > prev.rank) contractPrice.set(key, { price: cl.unitPrice * (1 - (cl.discount || 0) / 100), rank });
  }

  type Bucket = {
    qty: number; value: number; docs: Set<number>; parties: Set<string>; projects: Set<string>;
    last: string | null; lines: ReportLine[]; dropped: number;
  };
  const empty = (): Bucket => ({ qty: 0, value: 0, docs: new Set(), parties: new Set(), projects: new Set(), last: null, lines: [], dropped: 0 });
  const buckets = new Map<number, { buy: Bucket; sell: Bucket; valueOnly: number }>();

  for (const l of lines) {
    const head = headById.get(l.findoc);
    if (!head || l.mtrl == null || l.mtrl <= 0 || !inYear(head)) continue;
    const { kind, name, section } = seriesInfo(head);
    // Μόνο τιμολόγια, αποδείξεις και πιστωτικά κινούν ποσότητα ή αξία του είδους.
    if (kind !== 'invoice' && kind !== 'credit') continue;
    const sign = kind === 'credit' ? -1 : 1;
    // Πιστωτικό έκπτωσης αφαιρεί μόνο αξία· πιστωτικό με επιστροφή υλικού αφαιρεί και ποσότητα.
    const qtySign = kind === 'credit' && !creditReturnsGoods(section) ? 0 : sign;

    const b = buckets.get(l.mtrl) ?? { buy: empty(), sell: empty(), valueOnly: 0 };
    buckets.set(l.mtrl, b);
    const side = head.sosource === PURCHASES ? b.buy : b.sell;

    const date = head.trnDate ? head.trnDate.toISOString() : null;
    const party = head.trdr != null ? traderName.get(head.trdr) ?? `#${head.trdr}` : null;
    const prjc = l.prjc ?? head.prjc;
    const project = prjc != null && prjc > 0 ? projectName.get(prjc) ?? `#${prjc}` : null;

    side.qty += qtySign * l.qty1;
    side.value += sign * l.netLineVal;
    side.docs.add(head.findoc);
    if (party) side.parties.add(party);
    if (project) side.projects.add(project);
    if (date && (side.last == null || date > side.last)) side.last = date;

    if (qtySign === 0) {
      // Πιστωτικό έκπτωσης: αλλάζει αξία χωρίς κίνηση ποσότητας — δεν μπαίνει στις λίστες.
      b.valueOnly += 1;
    } else if (side.lines.length < LINES_PER_ITEM) {
      side.lines.push({
        findoc: head.findoc, fincode: head.fincode || `#${head.findoc}`, date,
        series: head.series, seriesName: name, party, project,
        qty: round2(qtySign * l.qty1), value: round2(sign * l.netLineVal),
        kind, kindLabel: PURCHASE_KIND_LABEL[kind],
      });
    } else {
      side.dropped += 1;
    }
  }

  const rows: PurchaseToSalesRow[] = [];
  for (const [mtrl, b] of buckets) {
    // Μόνο ό,τι ΑΓΟΡΑΣΤΗΚΕ: η αναφορά ρωτά «τι απέγιναν οι αγορές μας». Είδη που πουλήθηκαν χωρίς
    // αγορά στον καθρέφτη (π.χ. παλιότερη χρήση) δεν έχουν αγορά να παρακολουθήσουμε.
    if (b.buy.qty <= 0 && b.buy.value <= 0) continue;
    const item = itemOf.get(mtrl);
    const purchasedQty = round2(b.buy.qty);
    const purchasedValue = round2(b.buy.value);
    const soldQty = round2(Math.max(0, b.sell.qty));
    const soldValue = round2(b.sell.value);
    const unitCost = purchasedQty > 0 ? purchasedValue / purchasedQty : null;
    const costOfSold = unitCost != null ? round2(unitCost * Math.min(soldQty, purchasedQty)) : null;

    // Ανά έργο: τι μένει να τιμολογηθεί και σε τι τιμή. Σειρά αξιοπιστίας τιμής, ίδια λογική με την
    // αναφορά «Προς τιμολόγηση»: σύμβαση/προσφορά του έργου → τιμοκατάλογος → τελευταία πώληση.
    // Ό,τι κάθεται ακόμη στην αποθήκη ΔΕΝ είναι εκκρεμότητα: δεν παραδόθηκε, άρα δεν τιμολογείται.
    // Το απόθεμα είναι ένα σύνολο ανά είδος, χωρίς έργο, οπότε μοιράζεται ΑΝΑΛΟΓΙΚΑ στα υπόλοιπα.
    const perProject = [...(byProject.get(mtrl) ?? [])]
      .map(([prjc, c]) => ({ prjc, c, gross: round2(c.bought - c.invoiced) }))
      .filter((r) => r.c.bought > EPS && r.gross > EPS);
    const grossTotal = perProject.reduce((t, r) => t + r.gross, 0);
    const itemStock = grossTotal > EPS ? Math.min(stockOf.get(mtrl) ?? 0, grossTotal) : 0;

    const remainders: ProjectRemainder[] = [];
    for (const { prjc, c, gross } of perProject) {
      const inStock = round2(itemStock * (gross / grossTotal));
      const openQty = round2(gross - inStock);
      if (openQty <= EPS) continue;
      const contract = contractPrice.get(`${prjc}:${mtrl}`);
      const catalog = item?.price ?? 0;
      const last = lastSalePrice.get(mtrl)?.price ?? 0;
      let suggestedPrice: number | null = null;
      let priceSource: PriceSource = 'none';
      if (contract && contract.price > 0) { suggestedPrice = round2(contract.price); priceSource = 'contract'; }
      else if (catalog > 0) { suggestedPrice = round2(catalog); priceSource = 'catalog'; }
      else if (last > 0) { suggestedPrice = round2(last); priceSource = 'lastSale'; }
      remainders.push({
        prjc,
        label: projectName.get(prjc) ?? `#${prjc}`,
        boughtQty: round2(c.bought),
        invoicedQty: round2(Math.max(0, c.invoiced)),
        inStock,
        openQty,
        openCost: unitCost != null ? round2(unitCost * openQty) : 0,
        suggestedPrice,
        priceSource,
        suggestedValue: suggestedPrice != null ? round2(openQty * suggestedPrice) : null,
      });
    }
    remainders.sort((x, y) => (y.suggestedValue ?? 0) - (x.suggestedValue ?? 0) || y.openQty - x.openQty);

    rows.push({
      mtrl,
      code: item?.code ?? `#${mtrl}`,
      name: item?.name ?? `Είδος #${mtrl}`,
      unit: item?.unit1 ? unitShortcut.get(item.unit1) ?? null : null,
      purchasedQty,
      purchasedValue,
      purchaseDocs: b.buy.docs.size,
      suppliers: [...b.buy.parties].sort((a, c) => a.localeCompare(c, 'el')),
      purchaseProjects: [...b.buy.projects].sort((a, c) => a.localeCompare(c, 'el')),
      lastPurchase: b.buy.last,
      soldQty,
      soldValue,
      saleDocs: b.sell.docs.size,
      customers: [...b.sell.parties].sort((a, c) => a.localeCompare(c, 'el')),
      projects: [...b.sell.projects].sort((a, c) => a.localeCompare(c, 'el')),
      lastSale: b.sell.last,
      state: soldStateOf(purchasedQty, soldQty),
      soldPct: purchasedQty > 0 ? Math.min(100, (soldQty / purchasedQty) * 100) : 0,
      unitCost: unitCost != null ? round2(unitCost) : null,
      margin: costOfSold != null ? round2(soldValue - costOfSold) : null,
      stillOwnedValue: round2(Math.max(0, purchasedValue - (costOfSold ?? 0))),
      remainders,
      suggestedValue: round2(remainders.reduce((sum, r) => sum + (r.suggestedValue ?? 0), 0)),
      openQty: round2(remainders.reduce((sum, r) => sum + r.openQty, 0)),
      purchaseLines: b.buy.lines.sort(byDateDesc),
      saleLines: b.sell.lines.sort(byDateDesc),
      moreLines: b.buy.dropped + b.sell.dropped,
      valueOnlyDocs: b.valueOnly,
    });
  }

  /**
   * Το ίδιο προϊόν σε δύο κωδικούς, με τις αγορές στον έναν και τις πωλήσεις στον άλλον. Δεν
   * ενώνουμε τα νούμερα — θα κρύβαμε το λάθος· σημαδεύουμε τη γραμμή για να μη διαβαστεί στραβά.
   */
  /*
   * Τροφοδοτείται από ΟΛΑ τα είδη με κίνηση, όχι από τις γραμμές: τα είδη που μόνο πουλήθηκαν δεν
   * γίνονται γραμμή (δεν έχουν αγορά να παρακολουθήσουμε), κι όμως αυτά ακριβώς είναι ο «άλλος
   * κωδικός» που κρύβει τις πωλήσεις.
   */
  const openOf = new Map(rows.map((r) => [r.mtrl, { qty: r.openQty, value: r.suggestedValue }]));
  const families = buildFamilies(
    [...buckets].map(([mtrl, b]) => ({
      mtrl,
      code: itemOf.get(mtrl)?.code ?? `#${mtrl}`,
      name: itemOf.get(mtrl)?.name ?? `Είδος #${mtrl}`,
      purchasedValue: round2(b.buy.value),
      soldValue: round2(b.sell.value),
      openQty: openOf.get(mtrl)?.qty ?? 0,
      openValue: openOf.get(mtrl)?.value ?? 0,
    })),
    new Map(sameAs.map((s) => [s.mtrl, s.groupKey])),
  );
  for (const r of rows) {
    const f = families.get(r.mtrl);
    if (!f) continue;
    r.family = f;
    // Το υπόλοιπο μπορεί να έχει ήδη τιμολογηθεί στον αδελφό κωδικό: δείξ' το δίπλα στο έργο.
    for (const rm of r.remainders) {
      const sibs = f.members
        .filter((m) => m.mtrl !== r.mtrl)
        .map((m) => ({ code: m.code, qty: round2(byProject.get(m.mtrl)?.get(rm.prjc)?.invoiced ?? 0) }))
        .filter((m) => m.qty > EPS);
      if (sibs.length) rm.siblingInvoiced = sibs.sort((a, c) => c.qty - a.qty);
    }
  }

  rows.sort((a, c) => c.purchasedValue - a.purchasedValue);
  return { rows, totals: totalsOf(rows), years, year, asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null };
}

const byDateDesc = (a: ReportLine, b: ReportLine) => (b.date ?? '').localeCompare(a.date ?? '');
