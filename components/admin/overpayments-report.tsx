'use client';

import * as React from 'react';
import { FiAlertTriangle, FiDollarSign, FiHelpCircle, FiUsers, FiDownload, FiChevronRight, FiChevronDown } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import type { OverpaymentsReport as Report } from '@/lib/reports/overpayments-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const TONE = { bad: '#BE123C', warn: '#B45309', good: '#047857', info: '#0369A1' } as const;
const TD = 'px-1.5 sm:px-2 py-1.5 text-(length:--fs-12) align-middle';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const TH = 'px-1.5 sm:px-2 py-1 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground';

function Tile({ icon, label, value, hint, tone }: {
  icon: React.ReactNode; label: string; value: string; hint?: string; tone?: string;
}) {
  return (
    <div className="rounded-md border bg-card px-2.5 py-2">
      <div className="flex items-center gap-1.5 text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="shrink-0" style={{ color: tone }}>{icon}</span>
        {label}
      </div>
      <div className="mt-0.5 text-(length:--fs-16) font-semibold tabular-nums" style={{ color: tone }}>{value}</div>
      {hint ? <div className="text-(length:--fs-10) text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

/**
 * «Πλήρωσαν παραπάνω»: πελάτες και έργα με περίσσευμα χρημάτων. Κάθε γραμμή ανοίγει στα έργα της,
 * ώστε να φανεί ΠΟΥ κάθεται η προκαταβολή και τι λείπει να τιμολογηθεί.
 */
export function OverpaymentsReport({ report }: { report: Report }) {
  const { totals, rows, projects } = report;
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState<number | null>(null);
  const [tab, setTab] = React.useState<'customers' | 'projects'>('customers');

  const needle = q.trim().toLocaleLowerCase('el');
  const shownRows = rows.filter((r) => !needle || r.name.toLocaleLowerCase('el').includes(needle));
  const shownProjects = projects.filter(
    (p) => !needle || `${p.label} ${p.customer}`.toLocaleLowerCase('el').includes(needle),
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile icon={<FiAlertTriangle className="size-3" />} label="Περίσσευμα" value={eur0.format(totals.diff)}
          hint="πλήρωσαν παραπάνω απ’ όσα κόψαμε" tone={totals.diff > 0 ? TONE.warn : TONE.good} />
        <Tile icon={<FiUsers className="size-3" />} label="Πελάτες" value={rows.length.toLocaleString('el-GR')}
          hint={`από ${report.customersWithMoves.toLocaleString('el-GR')} με κίνηση`} />
        <Tile icon={<FiDollarSign className="size-3" />} label="Εισπράξεις τους" value={eur0.format(totals.paid)}
          hint={`έναντι ${eur0.format(totals.charged)} σε παραστατικά`} tone={TONE.info} />
        <Tile icon={<FiHelpCircle className="size-3" />} label="Χωρίς έργο" value={eur0.format(totals.unassigned)}
          hint="εισπράξεις που δεν ξέρουμε σε ποιο έργο πάνε"
          tone={totals.unassigned > 0 ? TONE.warn : TONE.good} />
      </div>

      <section className="rounded-md border bg-card">
        <header className="border-b px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1">
              {([['customers', `Πελάτες (${rows.length})`], ['projects', `Έργα (${projects.length})`]] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => setTab(v)} aria-pressed={tab === v}
                  className={cn('rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium',
                    tab === v ? 'border-foreground/30 bg-foreground/10' : 'hover:bg-muted')}>
                  {label}
                </button>
              ))}
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ψάξε πελάτη ή έργο…"
              className="h-8 w-56 rounded-md border bg-background px-2 text-(length:--fs-12) outline-hidden focus:ring-3 focus:ring-ring/30" />
            <a href="/api/admin/reports/overpayments/export"
              className="ml-auto inline-flex items-center gap-1 rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium hover:bg-muted">
              <FiDownload className="size-3" aria-hidden /> Excel
            </a>
          </div>
          <p className="mt-1 text-(length:--fs-11) text-muted-foreground">
            Χρεώθηκε = τιμολόγια μείον πιστωτικά. Πλήρωσε = εισπράξεις. Το περίσσευμα είναι προκαταβολή που
            περιμένει τιμολόγηση — άνοιξε τη γραμμή για να δεις σε ποιο έργο κάθεται.
          </p>
        </header>

        {tab === 'customers' ? (
          <table className="w-full">
            <thead className="bg-muted/40">
              <tr>
                <th className={TH}>Πελάτης</th>
                <th className={cn(TH, 'text-right')}>Χρεώθηκε</th>
                <th className={cn(TH, 'text-right')}>Πλήρωσε</th>
                <th className={cn(TH, 'text-right')}>Περίσσευμα</th>
                <th className={cn(TH, 'text-right')}>Χωρίς έργο</th>
                <th className={cn(TH, 'text-right')}>Τελευταία</th>
              </tr>
            </thead>
            <tbody>
              {shownRows.map((r) => {
                const isOpen = open === r.trdr;
                return (
                  <React.Fragment key={r.trdr}>
                    <tr className="border-t hover:bg-muted/20">
                      <td className={TD}>
                        <button type="button" onClick={() => setOpen(isOpen ? null : r.trdr)}
                          className="flex items-center gap-1 text-left font-medium">
                          {isOpen ? <FiChevronDown className="size-3 shrink-0" /> : <FiChevronRight className="size-3 shrink-0" />}
                          {r.name}
                          <span className="text-(length:--fs-10) font-normal text-muted-foreground">
                            {r.projects.length} έργα
                          </span>
                        </button>
                      </td>
                      <td className={cn(TD, NUM)}>{eur.format(r.charged)}</td>
                      <td className={cn(TD, NUM)}>{eur.format(r.paid)}</td>
                      <td className={cn(TD, NUM, 'font-semibold')} style={{ color: TONE.warn }}>{eur.format(r.diff)}</td>
                      <td className={cn(TD, NUM)} style={r.unassigned > 0 ? { color: TONE.warn } : undefined}>
                        {r.unassigned > 0 ? eur.format(r.unassigned) : <span className="text-muted-foreground/40">—</span>}
                      </td>
                      <td className={cn(TD, NUM, 'text-muted-foreground')}>{r.lastPayment ?? '—'}</td>
                    </tr>
                    {isOpen ? (
                      <tr className="border-t bg-muted/10">
                        <td colSpan={6} className="px-2.5 py-2">
                          <table className="w-full">
                            <thead>
                              <tr>
                                <th className={TH}>Έργο</th>
                                <th className={cn(TH, 'text-right')}>Χρεώθηκε</th>
                                <th className={cn(TH, 'text-right')}>Πλήρωσε</th>
                                <th className={cn(TH, 'text-right')}>Διαφορά</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.projects.map((p) => (
                                <tr key={p.prjc ?? 0} className="border-t border-border/40">
                                  <td className={TD}>{p.label}</td>
                                  <td className={cn(TD, NUM)}>{eur.format(p.charged)}</td>
                                  <td className={cn(TD, NUM)}>{eur.format(p.paid)}</td>
                                  <td className={cn(TD, NUM, 'font-medium')}
                                    style={{ color: p.diff > 1 ? TONE.warn : p.diff < -1 ? TONE.info : undefined }}>
                                    {eur.format(p.diff)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <p className="mt-1 text-(length:--fs-10) text-muted-foreground">
                            Αρνητική διαφορά = του κόψαμε παραστατικά που δεν έχει πληρώσει ακόμη.
                          </p>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 bg-muted/30">
              <tr>
                <td className={cn(TD, 'font-semibold')}>Σύνολο</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.charged)}</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.paid)}</td>
                <td className={cn(TD, NUM, 'font-semibold')} style={{ color: TONE.warn }}>{eur.format(totals.diff)}</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.unassigned)}</td>
                <td className={TD} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <table className="w-full">
            <thead className="bg-muted/40">
              <tr>
                <th className={TH}>Έργο</th>
                <th className={TH}>Πελάτης</th>
                <th className={cn(TH, 'text-right')}>Χρεώθηκε</th>
                <th className={cn(TH, 'text-right')}>Πλήρωσε</th>
                <th className={cn(TH, 'text-right')}>Περίσσευμα</th>
              </tr>
            </thead>
            <tbody>
              {shownProjects.map((p) => (
                <tr key={`${p.customer}:${p.prjc}`} className="border-t hover:bg-muted/20">
                  <td className={cn(TD, 'font-medium')}>{p.label}</td>
                  <td className={TD}>{p.customer}</td>
                  <td className={cn(TD, NUM)}>{eur.format(p.charged)}</td>
                  <td className={cn(TD, NUM)}>{eur.format(p.paid)}</td>
                  <td className={cn(TD, NUM, 'font-semibold')} style={{ color: TONE.warn }}>{eur.format(p.diff)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(tab === 'customers' ? shownRows : shownProjects).length === 0 ? (
          <p className="px-2.5 py-3 text-(length:--fs-12) text-muted-foreground">
            Κανείς δεν έχει πληρώσει παραπάνω — όλα δένουν.
          </p>
        ) : null}
      </section>
    </div>
  );
}
