import 'server-only';
import { prisma } from '@/lib/db';

/** Οι σειρές αγορών ζουν στο PurchaseDocType, όχι στο SoftoneDocSeries. */
const PURCHASE_SOSOURCE = 1251;

export type MarkUsedResult = {
  /** Πόσες σειρές άναψαν τώρα. */
  marked: number;
  /** Πόσες είχαν ήδη σημανθεί «σε χρήση». */
  already: number;
  /** Πόσες διακριτές σειρές βρέθηκαν στα παραστατικά. */
  used: number;
  /** Σειρές με παραστατικά που ΔΕΝ υπάρχουν στο μητρώο — ο συγχρονισμός SERIES τις έχασε. */
  unknown: { sosource: number; series: string; docs: number }[];
};

/**
 * Σειρές που έχουν παραστατικά στον καθρέφτη αλλά ΔΕΝ υπάρχουν στο μητρώο — διαγράφηκαν από
 * το SoftOne αφού εκδόθηκαν τα παραστατικά τους. Δεν χαλάει τίποτα· απλώς η σειρά τους δεν
 * έχει πια όνομα, και το λέμε αντί να το κρύβουμε.
 */
export async function unknownUsedSeries(): Promise<MarkUsedResult['unknown']> {
  const [groups, series, purchases] = await Promise.all([
    prisma.softoneFindoc.groupBy({ by: ['sosource', 'series'], _count: { _all: true } }),
    prisma.softoneDocSeries.findMany({ select: { sosource: true, code: true } }),
    prisma.purchaseDocType.findMany({ select: { code: true } }),
  ]);
  const known = new Set(series.map((s) => `${s.sosource}|${s.code}`));
  const purchaseCodes = new Set(purchases.map((p) => p.code));
  return groups
    .filter((g) => !known.has(`${g.sosource}|${g.series}`) && !(g.sosource === PURCHASE_SOSOURCE && purchaseCodes.has(g.series)))
    .map((g) => ({ sosource: g.sosource, series: g.series, docs: g._count._all }))
    .sort((a, b) => b.docs - a.docs);
}

/**
 * Ανάβει το «σε χρήση» σε όσες σειρές έχουν πραγματικά παραστατικά στον καθρέφτη.
 * ΜΟΝΟ ανάβει: μια σειρά που ο χρήστης σήμανε χωρίς να έχει ακόμη παραστατικά μένει
 * αναμμένη — ο διακόπτης είναι δική του απόφαση, δεν τον ακυρώνουμε από τα δεδομένα.
 */
export async function markSeriesUsedFromDocuments(): Promise<MarkUsedResult> {
  const groups = await prisma.softoneFindoc.groupBy({ by: ['sosource', 'series'], _count: { _all: true } });
  if (groups.length === 0) return { marked: 0, already: 0, used: 0, unknown: [] };

  const [series, purchases] = await Promise.all([
    prisma.softoneDocSeries.findMany({ select: { id: true, sosource: true, code: true, enabled: true } }),
    prisma.purchaseDocType.findMany({ select: { id: true, code: true, enabled: true } }),
  ]);
  const byKey = new Map(series.map((s) => [`${s.sosource}|${s.code}`, s]));
  const byPurchaseCode = new Map(purchases.map((p) => [p.code, p]));

  const seriesIds: number[] = [];
  const purchaseIds: number[] = [];
  const unknown: MarkUsedResult['unknown'] = [];
  let already = 0;

  for (const g of groups) {
    const row = g.sosource === PURCHASE_SOSOURCE
      ? byPurchaseCode.get(g.series) ?? byKey.get(`${g.sosource}|${g.series}`)
      : byKey.get(`${g.sosource}|${g.series}`);
    if (!row) { unknown.push({ sosource: g.sosource, series: g.series, docs: g._count._all }); continue; }
    if (row.enabled) { already += 1; continue; }
    if (g.sosource === PURCHASE_SOSOURCE && byPurchaseCode.has(g.series)) purchaseIds.push(row.id);
    else seriesIds.push(row.id);
  }

  let marked = 0;
  if (seriesIds.length) marked += (await prisma.softoneDocSeries.updateMany({ where: { id: { in: seriesIds } }, data: { enabled: true } })).count;
  if (purchaseIds.length) marked += (await prisma.purchaseDocType.updateMany({ where: { id: { in: purchaseIds } }, data: { enabled: true } })).count;

  return { marked, already, used: groups.length, unknown: unknown.sort((a, b) => b.docs - a.docs) };
}
