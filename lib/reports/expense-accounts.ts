import 'server-only';
import { prisma } from '@/lib/db';
import { docMirror } from '@/lib/softone-mirror/read';
import { classifyByFincode, classifyPurchase, type PurchaseKind } from '@/lib/purchase-kinds';
import {
  buildAccountRows, expenseTotals, type ExpenseAccountsReport, type ExpenseLine,
} from './expense-accounts-core';

export type { ExpenseAccountsReport };


/**
 * «Έξοδα ανά λογαριασμό και μήνα» — η κατάσταση που μπαίνει δίπλα στο ισοζύγιο του λογιστή.
 *
 * ΑΠΟ ΠΟΥ ΒΓΑΙΝΟΥΝ ΤΑ ΠΟΣΑ. Από τις γραμμές παραστατικών που φέρουν **χρεοπίστωση**
 * (`SoftoneMtrLine.mtrl` που υπάρχει στο `SoftoneLineItem`), ομαδοποιημένες κατά τον λογαριασμό
 * γενικής λογιστικής της χρεοπίστωσης (`acnmsk`) — όχι κατά τον κωδικό της. Βλ. `-core`.
 *
 * ΤΟ ΠΡΟΣΗΜΟ. Τα πιστωτικά αφαιρούν· οι παραγγελίες και οι προσφορές δεν είναι δαπάνη και μένουν
 * έξω. Η κατάταξη γίνεται από το όνομα της σειράς, με εφεδρεία το πρόθεμα του αριθμού, όπως σε
 * κάθε άλλη αναφορά.
 *
 * Διαβάζει μόνο τον καθρέφτη· δεν γράφει πουθενά και δεν αγγίζει το SoftOne.
 */
export async function expenseAccountsReport(year: number | null = null): Promise<ExpenseAccountsReport> {
  const items = await prisma.softoneLineItem.findMany({
    where: { isActive: true },
    select: { mtrl: true, code: true, name: true, acnmsk: true },
  });
  const byMtrl = new Map(items.map((i) => [i.mtrl, i]));

  const lines = await prisma.softoneMtrLine.findMany({
    where: { mtrl: { in: items.map((i) => i.mtrl) } },
    select: { findoc: true, mtrl: true, netLineVal: true, vatAmnt: true },
  });

  const heads = await prisma.softoneFindoc.findMany({
    where: { findoc: { in: [...new Set(lines.map((l) => l.findoc))] }, isCancel: 0 },
    select: { findoc: true, fincode: true, series: true, sosource: true, trnDate: true },
  });
  const [series, mirror] = await Promise.all([
    prisma.softoneDocSeries.findMany({ select: { sosource: true, code: true, name: true } }),
    docMirror(),
  ]);
  const seriesName = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s.name]));

  const kindOf = (h: { fincode: string; series: string; sosource: number }): PurchaseKind => {
    const name = seriesName.get(`${h.sosource}:${h.series}`);
    const byName = name ? classifyPurchase(name) : null;
    // Η κατάταξη από το όνομα είναι η καλή· το πρόθεμα του αριθμού πιάνει τις σειρές που λείπουν
    // από το μητρώο (`ISACTIVE=1` φιλτράρει τις παλιές).
    return byName && byName !== 'movement' ? byName : classifyByFincode(h.fincode) ?? byName ?? 'movement';
  };

  const headByDoc = new Map(heads.map((h) => [h.findoc, h]));
  const years = new Set<number>();
  const used = new Set<number>();
  const out: ExpenseLine[] = [];

  for (const l of lines) {
    const h = headByDoc.get(l.findoc);
    const item = byMtrl.get(l.mtrl!);
    if (!h || !item || !h.trnDate) continue;
    years.add(h.trnDate.getUTCFullYear());
    if (year !== null && h.trnDate.getUTCFullYear() !== year) continue;

    const kind = kindOf(h);
    if (kind === 'order' || kind === 'quote') continue;
    const sign = kind === 'credit' ? -1 : 1;

    used.add(l.mtrl!);
    out.push({
      account: item.acnmsk,
      code: item.code,
      name: item.name,
      month: h.trnDate.getUTCMonth() + 1,
      net: sign * l.netLineVal,
      vat: sign * l.vatAmnt,
      findoc: l.findoc,
    });
  }

  const rows = buildAccountRows(out);
  return {
    year,
    years: [...years].sort((a, b) => b - a),
    rows,
    totals: expenseTotals(rows),
    withoutAccount: items
      .filter((i) => !i.acnmsk?.trim())
      .map((i) => ({ code: i.code, name: i.name }))
      .sort((a, b) => a.code.localeCompare(b.code, 'el')),
    unusedAccounts: items.length - used.size,
    activeLineItems: items.length,
    asOf: mirror.syncedAt ? mirror.syncedAt.toISOString() : null,
  };
}
