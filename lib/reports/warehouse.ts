import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { classifyByFincode, classifyPurchase, purchaseSeriesMap } from '@/lib/purchase-kinds';
import { warehouseTotals, type WarehouseItemRow, type WarehouseReport } from './warehouse-core';

const PURCHASES = 1251;
const SALES = 1351;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * «Αποθήκη»: τι κάθεται σε κάθε αποθήκη, σε ποσότητα και σε αξία. Η αξία βγαίνει από το ΜΕΣΟ
 * ΚΟΣΤΟΣ ΑΓΟΡΑΣ του είδους (όχι από την τιμή πώλησης) — αυτό αξίζει το εμπόρευμα για την
 * επιχείρηση. Όπου δεν υπάρχει αγορά, πέφτουμε στον τιμοκατάλογο και το λέμε.
 *
 * Όλα από τον καθρέφτη· καμία κλήση στο SoftOne.
 */
export async function warehouseReport(): Promise<WarehouseReport> {
  const [stock, lookups, mirror, purchaseSeries, saleSeries] = await Promise.all([
    prisma.softoneStock.findMany({ select: { mtrl: true, whouse: true, qty: true } }),
    prisma.softoneLookup.findMany({ where: { kind: 'WHOUSE' }, orderBy: { order: 'asc' }, select: { code: true, name: true } }),
    docMirror(),
    purchaseSeriesMap(),
    prisma.softoneDocSeries.findMany({ where: { sosource: SALES }, select: { code: true, name: true } }),
  ]);

  const mtrls = [...new Set(stock.map((s) => s.mtrl))];
  const [items, units, lines] = await Promise.all([
    prisma.softoneItem.findMany({ where: { mtrl: { in: mtrls } }, select: { mtrl: true, code: true, name: true, unit1: true, price: true } }),
    prisma.softoneUnit.findMany({ select: { code: true, shortcut: true } }),
    prisma.softoneMtrLine.findMany({ where: { mtrl: { in: mtrls } }, select: { findoc: true, mtrl: true, qty1: true, netLineVal: true } }),
  ]);
  const heads = await prisma.softoneFindoc.findMany({
    where: { findoc: { in: [...new Set(lines.map((l) => l.findoc))] }, isCancel: 0 },
    select: { findoc: true, fincode: true, sosource: true, series: true, trnDate: true },
  });
  const headById = new Map(heads.map((h) => [h.findoc, h]));
  const saleKind = new Map(saleSeries.map((s) => [s.code, classifyPurchase(s.name)]));
  const unitShortcut = new Map(units.map((u) => [String(u.code), u.shortcut]));

  /** Μέσο κόστος αγοράς ανά είδος, και πότε κινήθηκε τελευταία φορά. */
  const buy = new Map<number, { qty: number; value: number }>();
  const lastMove = new Map<number, string>();
  for (const l of lines) {
    const h = headById.get(l.findoc);
    if (!h || l.mtrl == null) continue;
    const kind = (h.sosource === PURCHASES ? purchaseSeries.get(h.series)?.kind : saleKind.get(h.series))
      ?? classifyByFincode(h.fincode);
    if (kind !== 'invoice' && kind !== 'credit') continue;
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    if (day && (lastMove.get(l.mtrl) ?? '') < day) lastMove.set(l.mtrl, day);
    if (h.sosource !== PURCHASES || kind !== 'invoice' || l.qty1 <= 0) continue;
    const cur = buy.get(l.mtrl) ?? { qty: 0, value: 0 };
    cur.qty += l.qty1;
    cur.value += l.netLineVal;
    buy.set(l.mtrl, cur);
  }

  const byItem = new Map<number, Record<string, number>>();
  for (const s of stock) {
    const m = byItem.get(s.mtrl) ?? {};
    m[s.whouse] = r3((m[s.whouse] ?? 0) + s.qty);
    byItem.set(s.mtrl, m);
  }

  const rows: WarehouseItemRow[] = [];
  for (const it of items) {
    const byWhouse = byItem.get(it.mtrl) ?? {};
    const qty = r3(Object.values(byWhouse).reduce((t, q) => t + q, 0));
    const b = buy.get(it.mtrl);
    const listPrice = it.price ?? 0;
    const cost = b && b.qty > 0 ? b.value / b.qty : listPrice > 0 ? listPrice : null;
    const costSource = b && b.qty > 0 ? ('purchases' as const) : listPrice > 0 ? ('catalog' as const) : null;
    rows.push({
      mtrl: it.mtrl,
      code: it.code,
      name: it.name,
      unit: it.unit1 ? unitShortcut.get(it.unit1) ?? null : null,
      byWhouse,
      qty,
      cost: cost != null ? r2(cost) : null,
      costSource,
      // Αρνητικό υπόλοιπο δεν είναι «αρνητική αξία» στον ισολογισμό: η αξία μετριέται στο θετικό.
      value: cost != null && qty > 0 ? r2(qty * cost) : 0,
      lastMove: lastMove.get(it.mtrl) ?? null,
    });
  }
  rows.sort((a, b) => b.value - a.value || b.qty - a.qty || a.code.localeCompare(b.code, 'el'));

  const warehouses = lookups.map((l) => ({ id: l.code, name: l.name }));
  // Αποθήκη που έχει υπόλοιπα αλλά λείπει από το μητρώο: δείξ' τη κι αυτή, με τον κωδικό της.
  for (const id of new Set(stock.map((s) => s.whouse))) {
    if (!warehouses.some((w) => w.id === id)) warehouses.push({ id, name: `Αποθήκη ${id}` });
  }

  const perWhouse = warehouses.map((w) => {
    let qty = 0;
    let value = 0;
    let n = 0;
    let negatives = 0;
    for (const r of rows) {
      const q = r.byWhouse[w.id];
      if (q == null || q === 0) continue;
      if (q > 0) n += 1;
      else negatives += 1;
      qty += q;
      if (r.cost != null && q > 0) value += q * r.cost;
    }
    return { ...w, qty: r3(qty), value: r2(value), items: n, negatives };
  });

  return {
    warehouses,
    rows,
    totals: warehouseTotals(rows),
    perWhouse,
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}
