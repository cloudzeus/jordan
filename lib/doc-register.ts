import 'server-only';
import { prisma } from '@/lib/db';
import { sosourceLabel } from '@/lib/softone';
import { softoneUsers } from '@/lib/softone-action';
import { purchaseSeriesMap } from '@/lib/purchase-kinds';
import { DOC_LIMIT, PURCHASES, groupOf, type DocRegister, type DocRegisterRow } from '@/lib/doc-register-core';

/**
 * Μητρώο καταχωρίσεων SoftOne — «τι μπήκε, από ποιον».
 *
 * Διαβάζει ΜΟΝΟ τον καθρέφτη (`SoftoneFindoc`): το SoftOne δεν ρωτιέται καθόλου, οπότε η σελίδα
 * ανοίγει αμέσως. Ο καταχωρητής είναι το `FINDOC.INSUSER` (ο χρήστης SoftOne) — το όνομά του έρχεται
 * από τον πίνακα USERS (`softoneUsers`, cache 5′). Οι ομάδες (tabs): lib/doc-register-core.
 */

export async function docRegister(): Promise<DocRegister> {
  const [docs, total, traders, projects, series, purchaseSeries, users] = await Promise.all([
    prisma.softoneFindoc.findMany({
      orderBy: [{ insDate: 'desc' }, { findoc: 'desc' }],
      take: DOC_LIMIT,
      select: {
        findoc: true, fincode: true, trnDate: true, sosource: true, series: true, trdr: true, prjc: true,
        net: true, vat: true, total: true, isCancel: true, insDate: true, insUser: true, updUser: true,
      },
    }),
    prisma.softoneFindoc.count(),
    prisma.softoneTrader.findMany({ select: { trdr: true, name: true } }),
    prisma.softoneProject.findMany({ select: { prjc: true, code: true, name: true } }),
    prisma.softoneDocSeries.findMany({ select: { sosource: true, code: true, name: true, section: true } }),
    purchaseSeriesMap(),
    softoneUsers().catch(() => []),
  ]);

  const trdrName = new Map(traders.map((t) => [t.trdr, t.name]));
  const prjcName = new Map(projects.map((p) => [p.prjc, p.name || p.code]));
  const seriesName = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s.name]));
  const seriesSection = new Map(series.map((s) => [`${s.sosource}:${s.code}`, s.section ?? s.name]));
  const userName = new Map(users.map((u) => [u.id, u.name]));

  const rows = docs.map((d): DocRegisterRow => {
    const key = `${d.sosource}:${d.series}`;
    const purchase = d.sosource === PURCHASES ? purchaseSeries.get(d.series) : undefined;
    const name = purchase?.name ?? seriesName.get(key) ?? null;
    const section = purchase?.section ?? seriesSection.get(key) ?? name;
    const ins = d.insUser != null ? userName.get(d.insUser) ?? `Χρήστης #${d.insUser}` : null;
    const upd = d.updUser != null && d.updUser !== d.insUser ? userName.get(d.updUser) ?? `Χρήστης #${d.updUser}` : null;
    return {
      findoc: d.findoc,
      fincode: d.fincode,
      trnDate: d.trnDate ? d.trnDate.toISOString() : null,
      sosource: d.sosource,
      module: sosourceLabel(d.sosource),
      series: d.series,
      seriesName: name,
      trdrName: d.trdr != null ? trdrName.get(d.trdr) ?? `#${d.trdr}` : null,
      projectName: d.prjc != null ? prjcName.get(d.prjc) ?? `#${d.prjc}` : null,
      net: d.net,
      vat: d.vat,
      total: d.total,
      isCancel: d.isCancel !== 0,
      insAt: d.insDate ? d.insDate.toISOString() : null,
      insUser: ins,
      updUser: upd,
      group: groupOf(d.sosource, section),
    };
  });

  return { rows, truncated: total > rows.length, missingUser: rows.filter((r) => r.insUser == null).length };
}
