import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { classifyByFincode, classifyPurchase, purchaseSeriesMap } from '@/lib/purchase-kinds';
import { isRefundSeries } from './treasury-core';
import { ageOpenDocs, balanceTotals, type BalanceDoc, type BalanceRow, type BalancesReport } from './balances-core';

const PURCHASES = 1251;
const SALES = 1351;
/** Πληρωμές σε προμηθευτές. */
const PAYOUT = 1412;
/** Εισπράξεις από πελάτες. */
const CASH = 1413;
/** Κάτω από ένα ευρώ δεν είναι οφειλή, είναι στρογγυλοποίηση. */
const EPS = 1;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * «Υπόλοιπα»: τι μας χρωστάνε οι πελάτες και τι χρωστάμε στους προμηθευτές, με παλαίωση.
 *
 * Χρέωση = τιμολόγια μείον πιστωτικά. Πληρωμή = οι εισπράξεις/πληρωμές του καθρέφτη, που κρατά
 * όλα τα παραστατικά του SoftOne από όλες τις χρήσεις — άρα το υπόλοιπο είναι σωρευτικό.
 */
export async function balancesReport(year: number | null = null, now: Date = new Date()): Promise<BalancesReport> {
  /*
   * Με επιλεγμένη χρήση δείχνουμε τα υπόλοιπα ΟΠΩΣ ΗΤΑΝ στο κλείσιμό της: μετράνε όσα παραστατικά
   * και όσες πληρωμές είχαν γίνει ως τότε. Έτσι το υπόλοιπο μένει αληθινό υπόλοιπο — αν κρατούσαμε
   * μόνο τα παραστατικά της χρονιάς, μια πληρωμή του επόμενου Ιανουαρίου θα έδειχνε χρέος.
   */
  const yearEnd = year != null ? `${year}-12-31` : null;
  const today = yearEnd != null && yearEnd < now.toISOString().slice(0, 10) ? new Date(`${yearEnd}T23:59:59Z`) : now;
  const upTo = (day: string | null) => day != null && (yearEnd == null || day <= yearEnd);
  const [heads, saleSeries, purchaseSeries, trdLines, traders, mirror] = await Promise.all([
    prisma.softoneFindoc.findMany({
      where: { sosource: { in: [PURCHASES, SALES] }, isCancel: 0 },
      select: { fincode: true, series: true, sosource: true, total: true, trdr: true, trnDate: true },
    }),
    prisma.softoneDocSeries.findMany({ where: { sosource: SALES }, select: { code: true, name: true } }),
    purchaseSeriesMap(),
    prisma.softoneTrdLine.findMany({ select: { findoc: true, trdr: true, lineVal: true } }),
    prisma.softoneTrader.findMany({ where: { sodtype: { in: [12, 13] } }, select: { trdr: true, code: true, name: true, sodtype: true } }),
    docMirror(),
  ]);
  const [cashHeads, cashSeries] = await Promise.all([
    prisma.softoneFindoc.findMany({
      where: { sosource: { in: [PAYOUT, CASH] }, isCancel: 0 },
      select: { findoc: true, sosource: true, series: true, trnDate: true },
    }),
    prisma.softoneDocSeries.findMany({
      where: { sosource: { in: [PAYOUT, CASH] } },
      select: { sosource: true, code: true, name: true },
    }),
  ]);
  const cashSeriesName = new Map(cashSeries.map((s) => [`${s.sosource}:${s.code}`, s.name]));

  const saleKind = new Map(saleSeries.map((s) => [s.code, classifyPurchase(s.name)]));
  const cashById = new Map(cashHeads.map((h) => [h.findoc, h]));

  type Acc = { charged: number; paid: number; docs: BalanceDoc[]; lastDoc: string | null; lastPayment: string | null };
  const acc = new Map<number, Acc>();
  const get = (trdr: number): Acc => {
    let a = acc.get(trdr);
    if (!a) { a = { charged: 0, paid: 0, docs: [], lastDoc: null, lastPayment: null }; acc.set(trdr, a); }
    return a;
  };

  for (const h of heads) {
    if (h.trdr == null) continue;
    if (!upTo(h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null)) continue;
    const kind = (h.sosource === PURCHASES ? purchaseSeries.get(h.series)?.kind : saleKind.get(h.series))
      ?? classifyByFincode(h.fincode);
    if (kind !== 'invoice' && kind !== 'credit') continue;
    const sign = kind === 'credit' ? -1 : 1;
    const a = get(h.trdr);
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    a.charged += sign * h.total;
    a.docs.push({ fincode: h.fincode, date: day, value: sign * h.total });
    if (day && (a.lastDoc ?? '') < day) a.lastDoc = day;
  }

  for (const l of trdLines) {
    const h = cashById.get(l.findoc);
    if (!h || l.trdr == null) continue;
    if (!upTo(h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null)) continue;
    const a = get(l.trdr);
    // Η επιστροφή χρημάτων δεν εξοφλεί: μειώνει όσα έχει πληρώσει ο συναλλασσόμενος.
    const refund = isRefundSeries(cashSeriesName.get(`${h.sosource}:${h.series}`));
    a.paid += refund ? -l.lineVal : l.lineVal;
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    if (day && (a.lastPayment ?? '') < day) a.lastPayment = day;
  }

  const rowsOf = (sodtype: number): BalanceRow[] => {
    const out: BalanceRow[] = [];
    for (const t of traders) {
      if (t.sodtype !== sodtype) continue;
      const a = acc.get(t.trdr);
      if (!a) continue;
      const balance = r2(a.charged - a.paid);
      if (balance <= EPS) continue;
      out.push({
        trdr: t.trdr, code: t.code, name: t.name,
        charged: r2(a.charged), paid: r2(a.paid), balance,
        ...ageOpenDocs(a.docs, a.paid, today),
        docs: a.docs.length, lastDoc: a.lastDoc, lastPayment: a.lastPayment,
      });
    }
    return out.sort((x, y) => y.balance - x.balance);
  };

  /** Το ανάποδο υπόλοιπο: όσα έχουν πληρωθεί παραπάνω (προκαταβολές). */
  const creditOf = (sodtype: number) => r2(traders
    .filter((t) => t.sodtype === sodtype)
    .reduce((sum, t) => {
      const a = acc.get(t.trdr);
      if (!a) return sum;
      return sum + Math.max(0, a.paid - a.charged);
    }, 0));

  const customers = rowsOf(13);
  const suppliers = rowsOf(12);
  const years = [...new Set(heads.map((h) => h.trnDate?.getFullYear()).filter((y): y is number => y != null))]
    .sort((a, b) => b - a);
  const since = heads.reduce<string | null>((min, h) => {
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    return day && (min == null || day < min) ? day : min;
  }, null);
  return {
    customers,
    suppliers,
    customerTotals: balanceTotals(customers),
    supplierTotals: balanceTotals(suppliers),
    customerCredit: creditOf(13),
    supplierCredit: creditOf(12),
    since,
    years,
    year,
    asAt: today.toISOString().slice(0, 10),
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}
