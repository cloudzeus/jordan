'use client';

import * as React from 'react';
import { FiTrendingUp, FiTrendingDown, FiClock, FiRefreshCw } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { ReportTile as Tile, ReportYearFilter, TONE } from '@/components/admin/report-tile';
import {
  BUCKET_LABEL, OVERDUE_DAYS, type BalanceRow, type BalanceTotals, type BalancesReport as Report,
} from '@/lib/reports/balances-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const DASH = <span className="text-muted-foreground/40">—</span>;
const TD = 'px-1.5 sm:px-2 py-1.5 text-(length:--fs-12) align-middle';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const TH = 'px-1.5 sm:px-2 py-1 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground';

function Table({ rows, totals, owedBy }: { rows: BalanceRow[]; totals: BalanceTotals; owedBy: 'customer' | 'supplier' }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[52rem]">
        <thead className="bg-muted/40">
          <tr>
            <th className={TH}>{owedBy === 'customer' ? 'Πελάτης' : 'Προμηθευτής'}</th>
            <th className={cn(TH, 'text-right')}>Χρεώθηκε</th>
            <th className={cn(TH, 'text-right')}>Πληρώθηκε</th>
            <th className={cn(TH, 'text-right')}>Υπόλοιπο</th>
            {BUCKET_LABEL.map((b) => <th key={b} className={cn(TH, 'text-right')}>{b}</th>)}
            <th className={cn(TH, 'text-right')}>Παλαιότερο</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const late = r.ageDays > OVERDUE_DAYS;
            return (
              <tr key={r.trdr} className="border-t hover:bg-muted/20">
                <td className={TD}>
                  <span className="block max-w-[22rem] truncate font-medium" title={r.name}>{r.name}</span>
                  <span className="text-(length:--fs-10) text-muted-foreground">
                    {r.docs} {r.docs === 1 ? 'παραστατικό' : 'παραστατικά'}{r.lastPayment ? ` · τελευταία πληρωμή ${r.lastPayment}` : ' · καμία πληρωμή'}
                  </span>
                </td>
                <td className={cn(TD, NUM)}>{eur.format(r.charged)}</td>
                <td className={cn(TD, NUM)}>{r.paid > 0 ? eur.format(r.paid) : DASH}</td>
                <td className={cn(TD, NUM, 'font-semibold')} style={{ color: late ? TONE.bad : TONE.warn }}>
                  {eur.format(r.balance)}
                </td>
                {r.buckets.map((b, i) => (
                  <td key={i} className={cn(TD, NUM)} style={b > 0 && i === 3 ? { color: TONE.bad } : undefined}>
                    {b > 0 ? eur.format(b) : DASH}
                  </td>
                ))}
                <td className={cn(TD, NUM, 'text-muted-foreground')}>
                  {r.oldest ? `${r.oldest} · ${r.ageDays} ημ.` : DASH}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t-2 bg-muted/30">
          <tr>
            <td className={cn(TD, 'font-semibold')}>Σύνολο</td>
            <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.charged)}</td>
            <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.paid)}</td>
            <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.balance)}</td>
            {totals.buckets.map((b, i) => (
              <td key={i} className={cn(TD, NUM, 'font-semibold')}>{b > 0 ? eur.format(b) : DASH}</td>
            ))}
            <td className={TD} />
          </tr>
        </tfoot>
      </table>
      {rows.length === 0 ? (
        <p className="px-2.5 py-3 text-(length:--fs-12) text-muted-foreground">Κανένα ανοιχτό υπόλοιπο.</p>
      ) : null}
    </div>
  );
}

/**
 * «Υπόλοιπα»: τι μας χρωστάνε οι πελάτες και τι χρωστάμε στους προμηθευτές, με παλαίωση — ποια
 * οφειλή είναι φρέσκια και ποια σέρνεται.
 */
export function BalancesReport({ report }: { report: Report }) {
  const [tab, setTab] = React.useState<'customers' | 'suppliers'>('customers');
  const [q, setQ] = React.useState('');
  const [lateOnly, setLateOnly] = React.useState(false);

  const needle = q.trim().toLocaleLowerCase('el');
  const pick = tab === 'customers' ? report.customers : report.suppliers;
  const rows = pick.filter(
    (r) => (!needle || `${r.code} ${r.name}`.toLocaleLowerCase('el').includes(needle)) && (!lateOnly || r.ageDays > OVERDUE_DAYS),
  );
  const totals = tab === 'customers' ? report.customerTotals : report.supplierTotals;
  const net = report.customerTotals.balance - report.supplierTotals.balance;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile icon={<FiTrendingUp className="size-3" />} label="Μας χρωστάνε"
          value={eur0.format(report.customerTotals.balance)}
          hint={`${report.customerTotals.parties} πελάτες · ${eur0.format(report.customerTotals.overdue)} πάνω από ${OVERDUE_DAYS} ημ.`}
          tone={TONE.good} />
        <Tile icon={<FiTrendingDown className="size-3" />} label="Χρωστάμε"
          value={eur0.format(report.supplierTotals.balance)}
          hint={`${report.supplierTotals.parties} προμηθευτές · ${eur0.format(report.supplierTotals.overdue)} πάνω από ${OVERDUE_DAYS} ημ.`}
          tone={TONE.bad} />
        <Tile icon={<FiRefreshCw className="size-3" />} label="Καθαρή θέση" value={eur0.format(net)}
          hint={net >= 0 ? 'μας χρωστάνε περισσότερα απ’ όσα χρωστάμε' : 'χρωστάμε περισσότερα απ’ όσα μας χρωστάνε'}
          tone={net >= 0 ? TONE.good : TONE.bad} />
        <Tile icon={<FiClock className="size-3" />} label="Προκαταβολές"
          value={eur0.format(report.customerCredit)}
          hint={`και ${eur0.format(report.supplierCredit)} δικές μας σε προμηθευτές`} tone={TONE.info} />
      </div>

      <ReportYearFilter years={report.years} year={report.year}
        note={report.year ? `Τα υπόλοιπα όπως ήταν στις 31/12/${report.year}` : undefined} />

      <section className="rounded-md border bg-card">
        <header className="border-b px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1">
              {([
                ['customers', `Μας χρωστάνε (${report.customers.length})`],
                ['suppliers', `Χρωστάμε (${report.suppliers.length})`],
              ] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => setTab(v)} aria-pressed={tab === v}
                  className={cn('rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium',
                    tab === v ? 'border-foreground/30 bg-foreground/10' : 'hover:bg-muted')}>
                  {label}
                </button>
              ))}
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ψάξε όνομα ή κωδικό…"
              className="h-8 w-56 rounded-md border bg-background px-2 text-(length:--fs-12) outline-hidden focus:ring-3 focus:ring-ring/30" />
            <button type="button" onClick={() => setLateOnly(!lateOnly)} aria-pressed={lateOnly}
              className={cn('rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium',
                lateOnly ? 'border-foreground/30 bg-foreground/10' : 'hover:bg-muted')}>
              Μόνο ληξιπρόθεσμα
            </button>
            <span className="ml-auto text-(length:--fs-11) text-muted-foreground">
              {rows.length} από {pick.length}
            </span>
          </div>
          <p className="mt-1 text-(length:--fs-11) text-muted-foreground">
            Η παλαίωση δείχνει πόσο καιρό μένει απλήρωτο το κάθε ποσό: οι πληρωμές σβήνουν πρώτα τα
            παλαιότερα παραστατικά. {report.year
              ? `Τα υπόλοιπα είναι όπως ήταν στις 31/12/${report.year}: μετράνε όσα παραστατικά και όσες πληρωμές είχαν γίνει ως τότε.`
              : `Τα υπόλοιπα είναι σωρευτικά, από όλες τις χρήσεις${report.since ? ` (από ${new Date(`${report.since}T00:00:00`).toLocaleDateString('el-GR')})` : ''}.`}
          </p>
        </header>
        <Table rows={rows} totals={totals} owedBy={tab === 'customers' ? 'customer' : 'supplier'} />
      </section>
    </div>
  );
}
