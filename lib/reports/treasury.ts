import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { accountSort, isRefundSeries, treasuryTotals, type CashAccount, type CashMonth, type CashMove, type TreasuryReport } from './treasury-core';

/** Πληρωμές (βγαίνουν χρήματα) και εισπράξεις (μπαίνουν). */
const PAYOUT = 1412;
const CASH = 1413;
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Πόσες κινήσεις δείχνουμε αναλυτικά. */
const RECENT = 60;

/**
 * «Ταμειακά»: τι πρέπει να έχει κάθε τράπεζα, τι μπήκε και τι βγήκε.
 *
 * Ο καθρέφτης κατεβάζει ΟΛΑ τα παραστατικά του SoftOne, από όλες τις χρήσεις, οπότε το υπόλοιπο
 * είναι σωρευτικό από την πρώτη κίνηση. Παραμένει «τι λένε τα παραστατικά»: η σύγκριση με το
 * extrait της τράπεζας είναι ακριβώς ο λόγος που φτιάχτηκε η αναφορά.
 */
export async function treasuryReport(year: number | null = null): Promise<TreasuryReport> {
  const [heads, accounts, series, trdLines, traders, mirror] = await Promise.all([
    prisma.softoneFindoc.findMany({
      where: { sosource: { in: [PAYOUT, CASH] }, isCancel: 0 },
      select: { findoc: true, fincode: true, series: true, sosource: true, total: true, trdr: true, trnDate: true },
    }),
    prisma.softoneTrader.findMany({ where: { sodtype: 14 }, select: { trdr: true, code: true, name: true } }),
    prisma.softoneDocSeries.findMany({ where: { sosource: { in: [PAYOUT, CASH] } }, select: { sosource: true, code: true, name: true } }),
    prisma.softoneTrdLine.findMany({ select: { findoc: true, trdr: true, lineVal: true } }),
    prisma.softoneTrader.findMany({ where: { sodtype: { in: [12, 13] } }, select: { trdr: true, name: true } }),
    docMirror(),
  ]);

  const accountOf = new Map(accounts.map((a) => [a.trdr, a]));
  const seriesName = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s.name]));
  const partyName = new Map(traders.map((t) => [t.trdr, t.name]));
  // Ο πελάτης/προμηθευτής της κίνησης κάθεται στη γραμμή· στην κεφαλή είναι ο λογαριασμός.
  const partyOf = new Map<number, string>();
  for (const l of trdLines) {
    if (l.trdr == null) continue;
    const name = partyName.get(l.trdr);
    if (name && !partyOf.has(l.findoc)) partyOf.set(l.findoc, name);
  }

  type Acc = { opening: number; deposits: number; withdrawals: number; moves: number; lastMove: string | null };
  const acc = new Map<number, Acc>();
  const byMonth = new Map<string, CashMonth>();
  const all: (CashMove & { account: string })[] = [];

  for (const h of heads) {
    if (h.trdr == null) continue;
    const account = accountOf.get(h.trdr);
    // Κίνηση σε λογαριασμό που δεν είναι χρηματικός: δεν είναι ταμειακή, την αφήνουμε.
    if (!account) continue;
    const name = seriesName.get(`${h.sosource}:${h.series}`) ?? null;
    // Η επιστροφή αντιστρέφει τη φορά: είσπραξη-επιστροφή είναι λεφτά που φεύγουν.
    const inflow = (h.sosource === CASH) !== isRefundSeries(name);
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    const moveYear = day ? Number(day.slice(0, 4)) : null;
    // Με επιλεγμένη χρήση: ό,τι έγινε πριν γίνεται άνοιγμα, ό,τι έγινε μετά δεν υπάρχει ακόμη.
    if (year != null && moveYear != null && moveYear > year) continue;
    const before = year != null && moveYear != null && moveYear < year;
    let a = acc.get(h.trdr);
    if (!a) { a = { opening: 0, deposits: 0, withdrawals: 0, moves: 0, lastMove: null }; acc.set(h.trdr, a); }
    if (before) {
      a.opening += inflow ? h.total : -h.total;
      continue;
    }
    if (inflow) a.deposits += h.total; else a.withdrawals += h.total;
    a.moves += 1;
    if (day && (a.lastMove ?? '') < day) a.lastMove = day;

    if (day) {
      const key = day.slice(0, 7);
      const m = byMonth.get(key) ?? { month: key, deposits: 0, withdrawals: 0, net: 0 };
      if (inflow) m.deposits += h.total; else m.withdrawals += h.total;
      m.net = m.deposits - m.withdrawals;
      byMonth.set(key, m);
    }

    all.push({
      findoc: h.findoc,
      fincode: h.fincode,
      date: day,
      value: inflow ? h.total : -h.total,
      party: partyOf.get(h.findoc) ?? null,
      seriesName: name,
      account: account.name,
    });
  }

  const rows: CashAccount[] = accounts
    .map((a) => {
      const v = acc.get(a.trdr) ?? { opening: 0, deposits: 0, withdrawals: 0, moves: 0, lastMove: null };
      return {
        trdr: a.trdr, code: a.code, name: a.name, sort: accountSort(a.name),
        opening: r2(v.opening), deposits: r2(v.deposits), withdrawals: r2(v.withdrawals),
        balance: r2(v.opening + v.deposits - v.withdrawals),
        moves: v.moves, lastMove: v.lastMove,
      };
    })
    .filter((a) => a.moves > 0 || Math.abs(a.opening) > 0.01)
    .sort((x, y) => y.balance - x.balance);

  const months = [...byMonth.values()]
    .map((m) => ({ ...m, deposits: r2(m.deposits), withdrawals: r2(m.withdrawals), net: r2(m.net) }))
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-24);

  const recent = all
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.findoc - a.findoc)
    .slice(0, RECENT);

  // Από όλες τις κινήσεις, όχι μόνο της επιλεγμένης χρήσης: λέει πότε αρχίζει το ιστορικό.
  const since = heads.reduce<string | null>((min, h) => {
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    return day && (min == null || day < min) ? day : min;
  }, null);
  const years = [...new Set(heads.map((h) => h.trnDate?.getFullYear()).filter((y): y is number => y != null))]
    .sort((a, b) => b - a);
  return {
    accounts: rows, months, recent, totals: treasuryTotals(rows), years, year, since,
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}
