import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { accountSort, treasuryTotals, type CashAccount, type CashMonth, type CashMove, type TreasuryReport } from './treasury-core';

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
export async function treasuryReport(): Promise<TreasuryReport> {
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

  type Acc = { deposits: number; withdrawals: number; moves: number; lastMove: string | null };
  const acc = new Map<number, Acc>();
  const byMonth = new Map<string, CashMonth>();
  const all: (CashMove & { account: string })[] = [];

  for (const h of heads) {
    if (h.trdr == null) continue;
    const account = accountOf.get(h.trdr);
    // Κίνηση σε λογαριασμό που δεν είναι χρηματικός: δεν είναι ταμειακή, την αφήνουμε.
    if (!account) continue;
    const inflow = h.sosource === CASH;
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    let a = acc.get(h.trdr);
    if (!a) { a = { deposits: 0, withdrawals: 0, moves: 0, lastMove: null }; acc.set(h.trdr, a); }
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
      seriesName: seriesName.get(`${h.sosource}:${h.series}`) ?? null,
      account: account.name,
    });
  }

  const rows: CashAccount[] = accounts
    .map((a) => {
      const v = acc.get(a.trdr) ?? { deposits: 0, withdrawals: 0, moves: 0, lastMove: null };
      return {
        trdr: a.trdr, code: a.code, name: a.name, sort: accountSort(a.name),
        deposits: r2(v.deposits), withdrawals: r2(v.withdrawals),
        balance: r2(v.deposits - v.withdrawals),
        moves: v.moves, lastMove: v.lastMove,
      };
    })
    .filter((a) => a.moves > 0)
    .sort((x, y) => y.balance - x.balance);

  const months = [...byMonth.values()]
    .map((m) => ({ ...m, deposits: r2(m.deposits), withdrawals: r2(m.withdrawals), net: r2(m.net) }))
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-24);

  const recent = all
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.findoc - a.findoc)
    .slice(0, RECENT);

  const since = all.reduce<string | null>((min, m) => (m.date && (min == null || m.date < min) ? m.date : min), null);
  return {
    accounts: rows, months, recent, totals: treasuryTotals(rows), since,
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}
