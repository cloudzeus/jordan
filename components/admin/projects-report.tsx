'use client';

import * as React from 'react';
import { FiAlertTriangle, FiBriefcase, FiPercent, FiTrendingDown, FiTrendingUp } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { ReportTile as Tile, ReportYearFilter, TONE } from '@/components/admin/report-tile';
import { projectFlags, type ProjectRow, type ProjectsReport as Report } from '@/lib/reports/projects-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const DASH = <span className="text-muted-foreground/40">—</span>;
const TD = 'px-1.5 sm:px-2 py-1.5 text-(length:--fs-12) align-middle';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const TH = 'px-1.5 sm:px-2 py-1 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground';

/** Το περιθώριο με χρώμα: πράσινο υγιές, πορτοκαλί οριακό, κόκκινο ζημιά. */
function marginTone(pct: number | null, margin: number): string {
  if (margin < 0) return TONE.bad;
  if (pct == null) return TONE.info;
  if (pct < 15) return TONE.warn;
  return TONE.good;
}

function Row({ r }: { r: ProjectRow }) {
  const flags = projectFlags(r);
  return (
    <tr className="border-t hover:bg-muted/20">
      <td className={TD}>
        <span className="block max-w-[24rem] truncate font-medium" title={`${r.code} · ${r.name}`}>{r.name}</span>
        <span className="text-(length:--fs-10) text-muted-foreground">
          {r.code}
          {r.customer ? ` · ${r.customer}` : ''}
          {r.closeDate ? ` · έληξε ${r.closeDate}` : ''}
        </span>
        {flags.length ? (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {flags.map((f) => (
              <span key={f} className="rounded-xs px-1 py-px text-(length:--fs-10) font-medium"
                style={{ backgroundColor: `${TONE.bad}14`, color: TONE.bad }}>
                {f}
              </span>
            ))}
          </span>
        ) : null}
      </td>
      <td className={cn(TD, NUM, 'text-muted-foreground')}>{r.quoted > 0 ? eur0.format(r.quoted) : DASH}</td>
      <td className={cn(TD, NUM)}>{r.revenue !== 0 ? eur.format(r.revenue) : DASH}</td>
      <td className={cn(TD, NUM)}>
        {r.cost !== 0 ? eur.format(r.cost) : DASH}
        {r.expenses !== 0 ? (
          <span className="block text-(length:--fs-10) text-muted-foreground">δαπάνες {eur0.format(r.expenses)}</span>
        ) : null}
      </td>
      <td className={cn(TD, NUM, 'font-semibold')} style={{ color: marginTone(r.marginPct, r.margin) }}>
        {eur.format(r.margin)}
        <span className="block text-(length:--fs-10) font-normal">
          {r.marginPct != null ? `${r.marginPct.toLocaleString('el-GR')}%` : 'χωρίς τιμολόγηση'}
        </span>
      </td>
      <td className={cn(TD, NUM)}>{r.received !== 0 ? eur.format(r.received) : DASH}</td>
      <td className={cn(TD, NUM, 'font-medium')}
        style={{ color: r.customerBalance > 0 ? TONE.warn : r.customerBalance < 0 ? TONE.info : undefined }}>
        {r.customerBalance !== 0 ? eur.format(r.customerBalance) : DASH}
      </td>
    </tr>
  );
}

/**
 * «Καρτέλα έργου»: τι έφερε και τι κόστισε κάθε έργο, σε μία γραμμή το καθένα.
 *
 * Η οθόνη λέει δυνατά πόσο κόστος ΔΕΝ φορτώθηκε σε έργο, γιατί όσο αυτό είναι μεγάλο τα περιθώρια
 * δείχνουν καλύτερα απ' ό,τι είναι στην πραγματικότητα.
 */
export function ProjectsReport({ report }: { report: Report }) {
  const [q, setQ] = React.useState('');
  const [problemsOnly, setProblemsOnly] = React.useState(false);

  const needle = q.trim().toLocaleLowerCase('el');
  const rows = report.rows.filter(
    (r) => (!needle || `${r.code} ${r.name} ${r.customer ?? ''}`.toLocaleLowerCase('el').includes(needle))
      && (!problemsOnly || projectFlags(r).length > 0),
  );
  const t = report.totals;
  const cash = t.received - t.payments;
  const leakCost = report.leak.purchases + report.leak.expenses;
  // Πόσο από το συνολικό κόστος δεν ξέρουμε σε ποιο έργο ανήκει.
  const leakPct = t.cost + leakCost > 0 ? Math.round((leakCost / (t.cost + leakCost)) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Tile icon={<FiBriefcase className="size-3" />} label="Έργα με κίνηση" value={t.projects.toLocaleString('el-GR')}
          hint={`${report.rows.filter((r) => projectFlags(r).length > 0).length} με εκκρεμότητα`} tone={TONE.info} />
        <Tile icon={<FiTrendingUp className="size-3" />} label="Τιμολογήθηκε" value={eur0.format(t.revenue)}
          hint={`καθαρή αξία · προσφορές ${eur0.format(t.quoted)}`} tone={TONE.good} />
        <Tile icon={<FiTrendingDown className="size-3" />} label="Κόστος" value={eur0.format(t.cost)}
          hint={`αγορές ${eur0.format(t.purchases)} · δαπάνες ${eur0.format(t.expenses)}`} tone={TONE.bad} />
        <Tile icon={<FiPercent className="size-3" />} label="Περιθώριο" value={eur0.format(t.margin)}
          hint={t.marginPct != null ? `${t.marginPct.toLocaleString('el-GR')}% του τζίρου των έργων` : 'χωρίς τιμολόγηση'}
          tone={marginTone(t.marginPct, t.margin)} />
        <Tile icon={<FiTrendingUp className="size-3" />} label="Ταμείο έργων" value={eur0.format(cash)}
          hint={`εισπράχθηκαν ${eur0.format(t.received)} · πληρώθηκαν ${eur0.format(t.payments)}`}
          tone={cash >= 0 ? TONE.good : TONE.bad} />
      </div>

      {leakCost > 0 || report.withoutExpenses === t.projects ? (
        <div className="rounded-md border px-2.5 py-2" style={{ borderColor: `${TONE.warn}55`, backgroundColor: `${TONE.warn}0D` }}>
          <div className="flex items-start gap-1.5">
            <FiAlertTriangle className="mt-0.5 size-3.5 shrink-0" style={{ color: TONE.warn }} aria-hidden />
            <div className="text-(length:--fs-11)">
              <p className="font-semibold" style={{ color: TONE.warn }}>
                Τα περιθώρια είναι αισιόδοξα: {leakPct}% του κόστους δεν έχει έργο
              </p>
              <p className="mt-0.5 text-muted-foreground">
                {eur.format(report.leak.purchases)} αγορές
                {report.leak.expenses !== 0 ? ` και ${eur.format(report.leak.expenses)} δαπάνες` : ''} κάθονται σε
                {' '}{report.leak.docs} παραστατικά χωρίς έργο, μαζί με {eur.format(report.leak.received)} εισπράξεις
                {' '}και {eur.format(report.leak.payments)} πληρωμές. Όσο αυτά μένουν αφόρτωτα, το κέρδος κάθε έργου
                {' '}δείχνει μεγαλύτερο απ’ ό,τι είναι.
                {report.withoutExpenses === t.projects
                  ? ' Κανένα έργο δεν έχει ούτε μία δαπάνη: μισθοδοσία, μεταφορικά και γενικά έξοδα λείπουν εντελώς από το κόστος.'
                  : report.withoutExpenses > 0
                    ? ` ${report.withoutExpenses} έργα δεν έχουν καμία δαπάνη.`
                    : ''}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <ReportYearFilter years={report.years} year={report.year}
        note={report.year ? `Μόνο οι κινήσεις του ${report.year}` : 'Όλες οι κινήσεις κάθε έργου, από την αρχή'} />

      <section className="rounded-md border bg-card">
        <header className="border-b px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ψάξε έργο, κωδικό ή πελάτη…"
              className="h-8 w-60 rounded-md border bg-background px-2 text-(length:--fs-12) outline-hidden focus:ring-3 focus:ring-ring/30" />
            <button type="button" onClick={() => setProblemsOnly(!problemsOnly)} aria-pressed={problemsOnly}
              className={cn('rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium',
                problemsOnly ? 'border-foreground/30 bg-foreground/10' : 'hover:bg-muted')}>
              Μόνο με εκκρεμότητα
            </button>
            <span className="ml-auto text-(length:--fs-11) text-muted-foreground">
              {rows.length} από {report.rows.length}
            </span>
          </div>
          <p className="mt-1 text-(length:--fs-11) text-muted-foreground">
            Το περιθώριο μετριέται σε καθαρές αξίες (χωρίς ΦΠΑ). Το «χρεώθηκε μείον εισπράχθηκε» σε μικτές, όπως τα
            πληρώνει ο πελάτης: θετικό υπόλοιπο σημαίνει ότι μας χρωστάει, αρνητικό ότι προπλήρωσε χωρίς τιμολόγιο.
          </p>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[58rem]">
            <thead className="bg-muted/40">
              <tr>
                <th className={TH}>Έργο</th>
                <th className={cn(TH, 'text-right')}>Προσφορά</th>
                <th className={cn(TH, 'text-right')}>Τιμολογήθηκε</th>
                <th className={cn(TH, 'text-right')}>Κόστος</th>
                <th className={cn(TH, 'text-right')}>Περιθώριο</th>
                <th className={cn(TH, 'text-right')}>Εισπράχθηκε</th>
                <th className={cn(TH, 'text-right')}>Υπόλοιπο</th>
              </tr>
            </thead>
            <tbody>{rows.map((r) => <Row key={r.prjc} r={r} />)}</tbody>
            <tfoot className="border-t-2 bg-muted/30">
              <tr>
                <td className={cn(TD, 'font-semibold')}>Σύνολο</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(t.quoted)}</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(t.revenue)}</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(t.cost)}</td>
                <td className={cn(TD, NUM, 'font-semibold')} style={{ color: marginTone(t.marginPct, t.margin) }}>
                  {eur.format(t.margin)}
                </td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(t.received)}</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(t.customerBalance)}</td>
              </tr>
            </tfoot>
          </table>
          {rows.length === 0 ? (
            <p className="px-2.5 py-3 text-(length:--fs-12) text-muted-foreground">Κανένα έργο με αυτά τα κριτήρια.</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
