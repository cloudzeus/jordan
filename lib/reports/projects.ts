import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { classifyByFincode, classifyPurchase, purchaseSeriesMap, type PurchaseKind } from '@/lib/purchase-kinds';
import { marginPct, projectTotals, type ProjectLeak, type ProjectRow, type ProjectsReport } from './projects-core';

const PURCHASES = 1251;
const SALES = 1351;
/** Παραστατικά εξόδων και παραστατικά πιστωτών: εκεί θα μπουν οι δαπάνες από το 2027. */
const EXPENSES = [1261, 1653];
/** Χρήματα μέσα: εισπράξεις πελατών και χρεωστών. */
const CASH_IN = [1413, 1415];
/** Χρήματα έξω: εμβάσματα προμηθευτών, πιστωτών και πληρωμές πιστωτών. */
const CASH_OUT = [1412, 1416, 1681];
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Μία μοιρασιά αξίας σε έργο: από τη γραμμή όταν υπάρχει γραμμή, αλλιώς από την κεφαλή. */
type Share = { prjc: number | null; net: number; gross: number };

/**
 * «Καρτέλα έργου»: έσοδα, κόστος, περιθώριο και ταμείο για κάθε έργο.
 *
 * ΑΠΟ ΠΟΥ ΒΓΑΙΝΕΙ ΤΟ ΕΡΓΟ. Πρώτα από τη ΓΡΑΜΜΗ του παραστατικού (ένα τιμολόγιο μπορεί να μοιράζεται
 * σε δύο έργα), αλλιώς από την ΚΕΦΑΛΗ. Παραστατικό χωρίς γραμμές — όπως θα είναι τα παραστατικά
 * δαπανών που καταχωρούνται συγκεντρωτικά — μετριέται ολόκληρο από την κεφαλή του.
 *
 * Στις εισπράξεις το έργο μπορεί να έχει μπει και με το χέρι (`PaymentProjectMatch`) όταν ο
 * υπάλληλος δεν το συμπλήρωσε στο SoftOne· αυτή η αντιστοίχιση μετράει κανονικά.
 *
 * Διαβάζει μόνο τον καθρέφτη· δεν γράφει πουθενά και δεν αγγίζει το SoftOne.
 */
export async function projectsReport(year: number | null = null): Promise<ProjectsReport> {
  const sources = [PURCHASES, SALES, ...EXPENSES, ...CASH_IN, ...CASH_OUT];
  const [projects, heads, series, purchaseSeries, matches, mirror] = await Promise.all([
    prisma.softoneProject.findMany({ select: { prjc: true, code: true, name: true, trdr: true, isActive: true, closeDate: true } }),
    prisma.softoneFindoc.findMany({
      where: { sosource: { in: sources }, isCancel: 0 },
      select: { findoc: true, fincode: true, series: true, sosource: true, trdr: true, prjc: true, net: true, total: true, trnDate: true },
    }),
    prisma.softoneDocSeries.findMany({ select: { sosource: true, code: true, name: true } }),
    purchaseSeriesMap(),
    prisma.paymentProjectMatch.findMany({ select: { findoc: true, prjc: true } }),
    docMirror(),
  ]);

  const findocs = heads.map((h) => h.findoc);
  const [mtrLines, trdLines, traders] = await Promise.all([
    prisma.softoneMtrLine.findMany({
      where: { findoc: { in: findocs } },
      select: { findoc: true, netLineVal: true, vatAmnt: true, prjc: true },
    }),
    prisma.softoneTrdLine.findMany({
      where: { findoc: { in: findocs } },
      select: { findoc: true, lineVal: true, prjc: true },
    }),
    prisma.softoneTrader.findMany({ where: { sodtype: { in: [12, 13] } }, select: { trdr: true, name: true } }),
  ]);

  const seriesName = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s.name]));
  const matchedPrjc = new Map(matches.map((m) => [m.findoc, m.prjc]));
  const traderName = new Map(traders.map((t) => [t.trdr, t.name]));
  const known = new Set(projects.map((p) => p.prjc));

  const mtrByDoc = new Map<number, typeof mtrLines>();
  for (const l of mtrLines) {
    const list = mtrByDoc.get(l.findoc) ?? [];
    list.push(l);
    mtrByDoc.set(l.findoc, list);
  }
  const trdByDoc = new Map<number, typeof trdLines>();
  for (const l of trdLines) {
    const list = trdByDoc.get(l.findoc) ?? [];
    list.push(l);
    trdByDoc.set(l.findoc, list);
  }

  /** Τι είδους παραστατικό είναι — ίδια κατάταξη με τις άλλες αναφορές. */
  const kindOf = (sosource: number, code: string, fincode: string): PurchaseKind => {
    if (sosource === PURCHASES) return purchaseSeries.get(code)?.kind ?? classifyByFincode(fincode) ?? 'movement';
    const name = seriesName.get(`${sosource}:${code}`);
    return name ? classifyPurchase(name) : classifyByFincode(fincode) ?? 'movement';
  };

  type Acc = {
    quoted: number; ordered: number; revenue: number; purchases: number; expenses: number;
    charged: number; received: number; payments: number;
    docs: Set<number>; first: string | null; last: string | null;
  };
  const blank = (): Acc => ({
    quoted: 0, ordered: 0, revenue: 0, purchases: 0, expenses: 0,
    charged: 0, received: 0, payments: 0, docs: new Set(), first: null, last: null,
  });
  const acc = new Map<number, Acc>();
  const leak: ProjectLeak = { revenue: 0, purchases: 0, expenses: 0, received: 0, payments: 0, docs: 0 };
  const leakDocs = new Set<number>();
  const years = new Set<number>();

  for (const h of heads) {
    const day = h.trnDate ? h.trnDate.toISOString().slice(0, 10) : null;
    if (day) years.add(Number(day.slice(0, 4)));
    if (year != null && day && Number(day.slice(0, 4)) !== year) continue;

    const kind = kindOf(h.sosource, h.series, h.fincode);
    const isCash = CASH_IN.includes(h.sosource) || CASH_OUT.includes(h.sosource);
    const isExpense = EXPENSES.includes(h.sosource);
    // Στα ταμειακά το έργο κάθεται στη γραμμή εμβάσματος, αλλού στη γραμμή είδους.
    const lines: Share[] = isCash
      ? (trdByDoc.get(h.findoc) ?? []).map((l) => ({ prjc: l.prjc ?? null, net: l.lineVal, gross: l.lineVal }))
      : (mtrByDoc.get(h.findoc) ?? []).map((l) => ({ prjc: l.prjc ?? null, net: l.netLineVal, gross: l.netLineVal + l.vatAmnt }));
    // Παραστατικό χωρίς γραμμές στον καθρέφτη μετριέται ολόκληρο από την κεφαλή του.
    const shares: Share[] = lines.length
      ? lines.map((s) => ({ ...s, prjc: s.prjc ?? h.prjc ?? matchedPrjc.get(h.findoc) ?? null }))
      : [{ prjc: h.prjc ?? matchedPrjc.get(h.findoc) ?? null, net: h.net, gross: h.total }];

    for (const s of shares) {
      if (Math.abs(s.net) < 0.005 && Math.abs(s.gross) < 0.005) continue;
      // Έργο σβησμένο από το SoftOne: δεν το κρύβουμε, μετριέται στη διαρροή.
      const prjc = s.prjc != null && known.has(s.prjc) ? s.prjc : null;
      const sign = kind === 'credit' ? -1 : 1;
      const target = prjc != null ? acc.get(prjc) ?? blank() : null;
      if (prjc != null && target) acc.set(prjc, target);

      if (isCash) {
        const into = CASH_IN.includes(h.sosource);
        // Η επιστροφή γυρίζει τη φορά: είσπραξη-επιστροφή είναι λεφτά που φεύγουν.
        const refund = /επιστροφ/.test((seriesName.get(`${h.sosource}:${h.series}`) ?? '').toLocaleLowerCase('el'));
        const inflow = into !== refund;
        if (target) {
          if (inflow) target.received += s.gross; else target.payments += s.gross;
        } else if (inflow) leak.received += s.gross; else leak.payments += s.gross;
      } else if (isExpense) {
        /*
         * Στα παραστατικά δαπανών ΚΑΘΕ έγγραφο είναι χρέωση: δεν υπάρχουν προσφορές ή παραγγελίες
         * εκεί. Μόνο τα πιστωτικά αφαιρούν, γι' αυτό δεν περνάμε από το `kind` — οι ονομασίες των
         * σειρών («Λήψη Υπηρεσιών…», «Δαπάνες Κ.Ε.Π.Υ.Ο») δεν περιέχουν τη λέξη «τιμολόγιο».
         */
        if (target) target.expenses += sign * s.net; else leak.expenses += sign * s.net;
      } else if (kind === 'invoice' || kind === 'credit') {
        if (h.sosource === SALES) {
          if (target) { target.revenue += sign * s.net; target.charged += sign * s.gross; } else leak.revenue += sign * s.net;
        } else if (target) target.purchases += sign * s.net; else leak.purchases += sign * s.net;
      } else if (h.sosource === SALES && target) {
        if (kind === 'quote') target.quoted += s.net;
        if (kind === 'order') target.ordered += s.net;
      }

      if (target) {
        target.docs.add(h.findoc);
        if (day) {
          if (target.first == null || day < target.first) target.first = day;
          if (target.last == null || day > target.last) target.last = day;
        }
      } else {
        leakDocs.add(h.findoc);
      }
    }
  }
  leak.docs = leakDocs.size;

  const rows: ProjectRow[] = projects
    .map((p) => {
      const v = acc.get(p.prjc) ?? blank();
      const revenue = r2(v.revenue);
      const purchases = r2(v.purchases);
      const expenses = r2(v.expenses);
      const cost = r2(purchases + expenses);
      const margin = r2(revenue - cost);
      const charged = r2(v.charged);
      const received = r2(v.received);
      return {
        prjc: p.prjc,
        code: p.code,
        name: p.name,
        customer: p.trdr != null ? traderName.get(p.trdr) ?? null : null,
        isActive: p.isActive,
        closeDate: p.closeDate ? p.closeDate.toISOString().slice(0, 10) : null,
        quoted: r2(v.quoted),
        ordered: r2(v.ordered),
        revenue,
        purchases,
        expenses,
        cost,
        margin,
        marginPct: marginPct(revenue, margin),
        charged,
        received,
        payments: r2(v.payments),
        customerBalance: r2(charged - received),
        docs: v.docs.size,
        firstDate: v.first,
        lastDate: v.last,
      };
    })
    .filter((r) => r.docs > 0)
    .sort((a, b) => b.revenue - a.revenue || b.cost - a.cost || a.code.localeCompare(b.code, 'el'));

  return {
    rows,
    totals: projectTotals(rows),
    leak: {
      revenue: r2(leak.revenue), purchases: r2(leak.purchases), expenses: r2(leak.expenses),
      received: r2(leak.received), payments: r2(leak.payments), docs: leak.docs,
    },
    years: [...years].sort((a, b) => b - a),
    year,
    withoutExpenses: rows.filter((r) => Math.abs(r.expenses) < 0.005).length,
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}
