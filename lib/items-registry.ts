import 'server-only';
// Γραμμές των σελίδων «Είδη» (MTRL 51) και «Υπηρεσίες» (MTRL 52): εγγραφή καθρέφτη + μικρογραφία,
// υπόλοιπα αποθηκών (μόνο είδη) και ομάδα κατηγοριοποίησης. Κοινό ώστε οι δύο σελίδες να δείχνουν
// ακριβώς τα ίδια στοιχεία.
import { prisma } from '@/lib/db';
import { primaryThumbs } from '@/lib/item-media/thumbs';
import { stockByItem } from '@/lib/item-stock';
import { lastPurchasePrices, type LastPurchase } from '@/lib/last-purchase-price';

export async function loadItemRows(kind: 'products' | 'services') {
  const isService = kind === 'services';
  const [items, thumbs, stock, groupRows] = await Promise.all([
    prisma.softoneItem.findMany({ where: { isService }, orderBy: { name: 'asc' } }),
    primaryThumbs(),
    isService ? Promise.resolve(null) : stockByItem(),
    // Ομάδα κατηγοριοποίησης ανά είδος (πρόταση ή ανατεθειμένη) — ένα ερώτημα, δείκτης στο mtrl.
    prisma.itemGroupAssignment.findMany({
      where: { groupId: { not: null } },
      select: { mtrl: true, status: true, needsReview: true, group: { select: { key: true, name: true, parent: { select: { name: true } } } } },
    }),
  ]);
  // Τελευταία αγορά (κόστος + προμηθευτής) από τα παραστατικά αγορών. Αν το SoftOne δεν απαντήσει,
  // οι δύο στήλες μένουν κενές — η σελίδα ΔΕΝ πέφτει γι' αυτές.
  const lastBuy = await lastPurchasePrices(items.map((i) => i.mtrl)).catch(() => new Map<number, LastPurchase>());
  const supplierTrdrs = [...new Set([...lastBuy.values()].map((l) => l.trdr).filter((t): t is number => t != null))];
  const supplierName = new Map(
    (supplierTrdrs.length > 0
      ? await prisma.softoneTrader.findMany({ where: { trdr: { in: supplierTrdrs } }, select: { trdr: true, name: true } })
      : []).map((t) => [t.trdr, t.name]),
  );

  // Όνομα μονάδας (MTRUNIT): το `unit1` του καθρέφτη είναι ΚΩΔΙΚΟΣ. Χωρίς τη μετάφραση, το UI δεν
  // μπορεί να καταλάβει ότι ένα είδος μετριέται με το κιλό ή με το λίτρο.
  const unitCodes = [...new Set(items.map((i) => i.unit1).filter((u): u is string => !!u))];
  const unitName = new Map(
    (unitCodes.length
      ? await prisma.softoneLookup.findMany({ where: { kind: 'MTRUNIT', code: { in: unitCodes } }, select: { code: true, name: true } })
      : []).map((u) => [u.code, u.name]),
  );

  const groupOf = new Map(groupRows.map((g) => [g.mtrl, g.group ? {
    key: g.group.key, name: g.group.name, path: [g.group.parent?.name, g.group.name].filter(Boolean).join(' › '),
    status: g.status, review: g.needsReview,
  } : null]));
  return items.map((i) => {
    const lb = lastBuy.get(i.mtrl);
    return {
      ...i, unitName: i.unit1 ? unitName.get(i.unit1) ?? null : null, thumbUrl: thumbs.get(i.mtrl) ?? null, stock: stock ? stock.get(i.mtrl) ?? {} : undefined, group: groupOf.get(i.mtrl) ?? null,
      lastBuy: lb
        ? { cost: lb.unitCost, date: lb.date, fincode: lb.fincode, supplier: (lb.trdr != null ? supplierName.get(lb.trdr) : null) ?? null }
        : null,
    };
  });
}
