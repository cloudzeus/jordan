'use client';

import * as React from 'react';
import { FiArchive, FiAlertTriangle, FiPackage, FiDollarSign, FiDownload } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import type { WarehouseReport as Report } from '@/lib/reports/warehouse-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const qtyFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 });
const DASH = <span className="text-muted-foreground/40">—</span>;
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
 * «Αποθήκη»: τι κάθεται στα ράφια, σε ποσότητα και σε αξία κόστους. Ο χρήστης βλέπει πρώτα τι
 * αξίζει το εμπόρευμα, μετά σε ποια αποθήκη βρίσκεται, και τέλος προϊόν-προϊόν.
 */
export function WarehouseReport({ report }: { report: Report }) {
  const { totals, perWhouse, warehouses } = report;
  const [q, setQ] = React.useState('');
  const [view, setView] = React.useState<'stock' | 'negative' | 'all'>('stock');
  const [whouse, setWhouse] = React.useState<string>('');
  const [noCost, setNoCost] = React.useState(false);

  const rows = React.useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('el');
    return report.rows.filter((r) => {
      if (view === 'stock' && r.qty <= 0) return false;
      if (view === 'negative' && r.qty >= 0) return false;
      if (whouse && !(r.byWhouse[whouse] ?? 0)) return false;
      if (noCost && r.cost != null) return false;
      if (!needle) return true;
      return `${r.code} ${r.name}`.toLocaleLowerCase('el').includes(needle);
    });
  }, [report.rows, q, view, whouse, noCost]);

  // Στήλες μόνο για αποθήκες που έχουν κάτι — αλλιώς ο πίνακας γεμίζει άδειες παύλες.
  const cols = warehouses.filter((w) => {
    const p = perWhouse.find((x) => x.id === w.id);
    return p && p.items + p.negatives > 0;
  });
  const shown = rows.reduce((t, r) => ({ qty: t.qty + r.qty, value: t.value + r.value }), { qty: 0, value: 0 });
  const live = q.trim() !== '' || view !== 'stock' || whouse !== '' || noCost;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile icon={<FiDollarSign className="size-3" />} label="Αξία αποθήκης" value={eur0.format(totals.value)}
          hint="σε κόστος αγοράς" tone={TONE.good} />
        <Tile icon={<FiPackage className="size-3" />} label="Είδη με απόθεμα" value={totals.withStock.toLocaleString('el-GR')}
          hint={`από ${totals.items.toLocaleString('el-GR')} με κίνηση`} />
        <Tile icon={<FiArchive className="size-3" />} label="Αποθήκες"
          value={perWhouse.filter((w) => w.items + w.negatives > 0).length.toLocaleString('el-GR')}
          hint={perWhouse.filter((w) => w.items > 0).map((w) => w.name).join(' · ') || 'καμία με υπόλοιπο'} />
        <Tile icon={<FiAlertTriangle className="size-3" />} label="Αρνητικά υπόλοιπα"
          value={totals.negative.toLocaleString('el-GR')}
          hint={totals.negative ? 'βγήκαν περισσότερα απ’ όσα μπήκαν' : 'κανένα — όλα δένουν'}
          tone={totals.negative ? TONE.bad : TONE.good} />
      </div>

      <section className="rounded-md border bg-card">
        <header className="border-b px-2.5 py-2">
          <h2 className="text-(length:--fs-13) font-semibold">Ανά αποθήκη</h2>
        </header>
        <table className="w-full">
          <thead className="bg-muted/40">
            <tr>
              <th className={TH}>Αποθήκη</th>
              <th className={cn(TH, 'text-right')}>Στα ράφια</th>
              <th className={cn(TH, 'text-right')}>Αρνητικά</th>
              <th className={cn(TH, 'text-right')}>Ποσότητα</th>
              <th className={cn(TH, 'text-right')}>Αξία</th>
            </tr>
          </thead>
          <tbody>
            {perWhouse.filter((w) => w.items + w.negatives > 0).map((w) => (
              <tr key={w.id} className="border-t">
                <td className={TD}>
                  <button type="button" onClick={() => setWhouse(whouse === w.id ? '' : w.id)}
                    className={cn('font-medium underline-offset-2 hover:underline', whouse === w.id && 'underline')}>
                    {w.name}
                  </button>
                  <span className="ml-1 text-(length:--fs-10) text-muted-foreground">{w.id}</span>
                </td>
                <td className={cn(TD, NUM)}>{w.items.toLocaleString('el-GR')}</td>
                <td className={cn(TD, NUM)} style={w.negatives ? { color: TONE.bad } : undefined}>
                  {w.negatives ? w.negatives.toLocaleString('el-GR') : DASH}
                </td>
                <td className={cn(TD, NUM, w.qty < 0 && 'font-medium')} style={w.qty < 0 ? { color: TONE.bad } : undefined}>
                  {qtyFmt.format(w.qty)}
                </td>
                <td className={cn(TD, NUM, 'font-medium')}>{eur.format(w.value)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 bg-muted/30">
            <tr>
              <td className={cn(TD, 'font-semibold')}>Σύνολο</td>
              <td className={cn(TD, NUM, 'font-semibold')}>{totals.withStock.toLocaleString('el-GR')}</td>
              <td className={cn(TD, NUM, 'font-semibold')} style={totals.negative ? { color: TONE.bad } : undefined}>
                {totals.negative ? totals.negative.toLocaleString('el-GR') : DASH}
              </td>
              <td className={cn(TD, NUM, 'font-semibold')}>{qtyFmt.format(totals.qty)}</td>
              <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.value)}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section className="rounded-md border bg-card">
        <header className="border-b px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-(length:--fs-13) font-semibold">Προϊόντα</h2>
            <a href="/api/admin/reports/warehouse/export"
              className="ml-auto inline-flex items-center gap-1 rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium hover:bg-muted">
              <FiDownload className="size-3" aria-hidden /> Excel
            </a>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ψάξε κωδικό ή προϊόν…"
              className="h-8 w-56 rounded-md border bg-background px-2 text-(length:--fs-12) outline-hidden focus:ring-3 focus:ring-ring/30" />
            <div className="flex gap-1">
              {([
                ['stock', `Με απόθεμα (${totals.withStock})`],
                ['negative', `Αρνητικά (${totals.negative})`],
                ['all', `Όλα (${totals.items})`],
              ] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
                  className={cn('rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium',
                    view === v ? 'border-foreground/30 bg-foreground/10' : 'hover:bg-muted')}>
                  {label}
                </button>
              ))}
            </div>
            {whouse ? (
              <button type="button" onClick={() => setWhouse('')}
                className="rounded-xs border px-2 py-0.5 text-(length:--fs-11) hover:bg-muted">
                Μόνο «{warehouses.find((w) => w.id === whouse)?.name ?? whouse}» ✕
              </button>
            ) : null}
            {totals.withoutCost > 0 ? (
              <label className="flex items-center gap-1.5 text-(length:--fs-11)">
                <Checkbox className="size-4 border-foreground/40 bg-background" checked={noCost}
                  onCheckedChange={(v) => setNoCost(v === true)} />
                Χωρίς κόστος ({totals.withoutCost})
              </label>
            ) : null}
            <span className="ml-auto text-(length:--fs-11) text-muted-foreground">
              {rows.length.toLocaleString('el-GR')} είδη{live ? ` · ${eur.format(shown.value)}` : ''}
            </span>
          </div>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem]">
            <thead className="bg-muted/40">
              <tr>
                <th className={TH}>Κωδικός</th>
                <th className={TH}>Προϊόν</th>
                {cols.map((w) => (
                  <th key={w.id} className={cn(TH, 'text-right')} title={w.name}>{w.name}</th>
                ))}
                <th className={cn(TH, 'text-right')}>Σύνολο</th>
                <th className={cn(TH, 'text-right')}>Κόστος</th>
                <th className={cn(TH, 'text-right')}>Αξία</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 500).map((r) => (
                <tr key={r.mtrl} className="border-t hover:bg-muted/20">
                  <td className={cn(TD, 'whitespace-nowrap font-mono text-(length:--fs-11)')}>{r.code}</td>
                  <td className={TD}>
                    <span className="block max-w-[22rem] truncate" title={r.name}>{r.name}</span>
                  </td>
                  {cols.map((w) => {
                    const v = r.byWhouse[w.id] ?? 0;
                    return (
                      <td key={w.id} className={cn(TD, NUM)} style={v < 0 ? { color: TONE.bad } : undefined}>
                        {v ? qtyFmt.format(v) : DASH}
                      </td>
                    );
                  })}
                  <td className={cn(TD, NUM, 'font-medium')} style={r.qty < 0 ? { color: TONE.bad } : undefined}>
                    {qtyFmt.format(r.qty)} <span className="text-(length:--fs-10) text-muted-foreground">{r.unit}</span>
                  </td>
                  <td className={cn(TD, NUM)}>
                    {r.cost == null ? (
                      <span style={{ color: TONE.warn }} title="Δεν βρέθηκε αγορά ούτε τιμοκατάλογος">άγνωστο</span>
                    ) : (
                      <span title={r.costSource === 'catalog' ? 'Από τον τιμοκατάλογο — δεν βρέθηκε αγορά' : 'Μέσο κόστος αγοράς'}>
                        {eur.format(r.cost)}
                        {r.costSource === 'catalog' ? <span className="ml-0.5 text-(length:--fs-10)" style={{ color: TONE.warn }}>*</span> : null}
                      </span>
                    )}
                  </td>
                  <td className={cn(TD, NUM, 'font-medium')}>{r.value > 0 ? eur.format(r.value) : DASH}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 500 ? (
          <p className="border-t px-2.5 py-1.5 text-(length:--fs-11) text-muted-foreground">
            Δείχνουμε τα πρώτα 500 από {rows.length.toLocaleString('el-GR')} — στένεψε την αναζήτηση ή κατέβασε το Excel.
          </p>
        ) : null}
        {totals.withoutCost > 0 ? (
          <p className="border-t px-2.5 py-1.5 text-(length:--fs-11) text-muted-foreground">
            <span style={{ color: TONE.warn }}>*</span> Τιμή τιμοκαταλόγου, όχι πραγματικό κόστος.
            {' '}{totals.withoutCost} είδη δεν έχουν καθόλου κόστος και η αξία τους λείπει από το σύνολο.
          </p>
        ) : null}
      </section>
    </div>
  );
}
