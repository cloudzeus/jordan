'use client';

import * as React from 'react';
import { FiCreditCard, FiArrowDownCircle, FiArrowUpCircle, FiDollarSign } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { ReportTile as Tile, ReportYearFilter, TONE } from '@/components/admin/report-tile';
import { SORT_LABEL, type TreasuryReport as Report } from '@/lib/reports/treasury-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const DASH = <span className="text-muted-foreground/40">—</span>;
const TD = 'px-1.5 sm:px-2 py-1.5 text-(length:--fs-12) align-middle';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const TH = 'px-1.5 sm:px-2 py-1 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground';
const MONTH = new Intl.DateTimeFormat('el-GR', { month: 'short', year: '2-digit' });
const monthLabel = (m: string) => MONTH.format(new Date(`${m}-01T00:00:00`));

/**
 * «Ταμειακά»: τι πρέπει να έχει κάθε τράπεζα, πόσα μπήκαν και πόσα βγήκαν. Η μπάρα ανά μήνα
 * δείχνει αμέσως τους μήνες που βγήκαν περισσότερα απ’ όσα μπήκαν.
 */
export function TreasuryReport({ report }: { report: Report }) {
  const { totals, accounts, months, recent, since, years, year } = report;
  const greekDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('el-GR');
  const [account, setAccount] = React.useState<number | null>(null);
  const peak = Math.max(1, ...months.map((m) => Math.max(m.deposits, m.withdrawals)));
  const moves = account == null ? recent : recent.filter((m) => m.account === accounts.find((a) => a.trdr === account)?.name);
  const last12 = months.slice(-12);
  const net12 = last12.reduce((t, m) => t + m.net, 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile icon={<FiDollarSign className="size-3" />} label="Πρέπει να έχω" value={eur0.format(totals.balance)}
          hint={year ? `σε ${totals.accounts} λογαριασμούς, στις 31/12/${year}`
            : since ? `σε ${totals.accounts} λογαριασμούς, από ${greekDate(since)}` : `σε ${totals.accounts} λογαριασμούς`} tone={totals.balance >= 0 ? TONE.good : TONE.bad} />
        <Tile icon={<FiArrowDownCircle className="size-3" />} label="Καταθέσεις" value={eur0.format(totals.deposits)}
          hint="εισπράξεις από πελάτες" tone={TONE.good} />
        <Tile icon={<FiArrowUpCircle className="size-3" />} label="Αναλήψεις" value={eur0.format(totals.withdrawals)}
          hint="πληρωμές σε προμηθευτές" tone={TONE.bad} />
        <Tile icon={<FiCreditCard className="size-3" />} label={year ? `Διαφορά ${year}` : 'Τελευταίοι 12 μήνες'}
          value={eur0.format(net12)}
          hint={net12 >= 0 ? 'μπήκαν περισσότερα απ’ όσα βγήκαν' : 'βγήκαν περισσότερα απ’ όσα μπήκαν'}
          tone={net12 >= 0 ? TONE.good : TONE.bad} />
      </div>

      <ReportYearFilter years={years} year={year}
        note={year ? `Υπόλοιπο όπως ήταν στις 31/12/${year}, με τις κινήσεις της χρονιάς` : undefined} />

      <section className="rounded-md border bg-card">
        <header className="border-b px-2.5 py-2">
          <h2 className="text-(length:--fs-13) font-semibold">Λογαριασμοί</h2>
          <p className="mt-0.5 text-(length:--fs-11) text-muted-foreground">
            {year
              ? <>Άνοιγμα χρήσης συν τις κινήσεις του {year}: <strong>τι είχε ο λογαριασμός στις 31/12/{year}</strong>.</>
              : <>Καταθέσεις μείον αναλήψεις, <strong>όλες οι κινήσεις από την αρχή</strong>
                {since ? ` (${greekDate(since)})` : ''} και από όλες τις χρήσεις.</>}
            {' '}Σύγκρινέ το με το extrait της τράπεζας: η διαφορά είναι κινήσεις που δεν έχουν
            καταχωρηθεί στο ERP.
          </p>
        </header>
        <table className="w-full">
          <thead className="bg-muted/40">
            <tr>
              <th className={TH}>Λογαριασμός</th>
              <th className={TH}>Είδος</th>
              {year ? <th className={cn(TH, 'text-right')}>Άνοιγμα</th> : null}
              <th className={cn(TH, 'text-right')}>Καταθέσεις</th>
              <th className={cn(TH, 'text-right')}>Αναλήψεις</th>
              <th className={cn(TH, 'text-right')}>Υπόλοιπο</th>
              <th className={cn(TH, 'text-right')}>Κινήσεις</th>
              <th className={cn(TH, 'text-right')}>Τελευταία</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.trdr} className={cn('border-t hover:bg-muted/20', account === a.trdr && 'bg-muted/30')}>
                <td className={TD}>
                  <button type="button" onClick={() => setAccount(account === a.trdr ? null : a.trdr)}
                    className={cn('text-left font-medium underline-offset-2 hover:underline', account === a.trdr && 'underline')}>
                    {a.name}
                  </button>
                </td>
                <td className={cn(TD, 'text-(length:--fs-11) text-muted-foreground')}>{SORT_LABEL[a.sort]}</td>
                {year ? <td className={cn(TD, NUM, 'text-muted-foreground')}>{eur.format(a.opening)}</td> : null}
                <td className={cn(TD, NUM)} style={{ color: TONE.good }}>{eur.format(a.deposits)}</td>
                <td className={cn(TD, NUM)} style={{ color: TONE.bad }}>{eur.format(a.withdrawals)}</td>
                <td className={cn(TD, NUM, 'font-semibold')} style={a.balance < 0 ? { color: TONE.bad } : undefined}>
                  {eur.format(a.balance)}
                </td>
                <td className={cn(TD, NUM, 'text-muted-foreground')}>{a.moves}</td>
                <td className={cn(TD, NUM, 'text-muted-foreground')}>{a.lastMove ?? DASH}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 bg-muted/30">
            <tr>
              <td className={cn(TD, 'font-semibold')} colSpan={2}>Σύνολο</td>
              {year ? <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.opening)}</td> : null}
              <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.deposits)}</td>
              <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.withdrawals)}</td>
              <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(totals.balance)}</td>
              <td className={TD} colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </section>

      <section className="rounded-md border bg-card">
        <header className="border-b px-2.5 py-2">
          <h2 className="text-(length:--fs-13) font-semibold">Μήνας προς μήνα</h2>
          <p className="mt-0.5 text-(length:--fs-11) text-muted-foreground">
            Πράσινο όσα μπήκαν, κόκκινο όσα βγήκαν. Οι τελευταίοι {months.length} μήνες με κίνηση.
          </p>
        </header>
        <div className="flex items-end gap-1 overflow-x-auto px-2.5 py-2">
          {months.map((m) => (
            <div key={m.month} className="flex w-12 shrink-0 flex-col items-center gap-0.5"
              title={`${monthLabel(m.month)}: μπήκαν ${eur.format(m.deposits)}, βγήκαν ${eur.format(m.withdrawals)}`}>
              <span className="text-(length:--fs-10) tabular-nums" style={{ color: m.net >= 0 ? TONE.good : TONE.bad }}>
                {m.net >= 0 ? '+' : ''}{Math.round(m.net / 1000)}κ
              </span>
              <div className="flex h-24 w-full items-end justify-center gap-0.5">
                <div className="w-3 rounded-t-xs" style={{ height: `${(m.deposits / peak) * 100}%`, background: TONE.good }} />
                <div className="w-3 rounded-t-xs" style={{ height: `${(m.withdrawals / peak) * 100}%`, background: TONE.bad }} />
              </div>
              <span className="text-(length:--fs-10) text-muted-foreground">{monthLabel(m.month)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-md border bg-card">
        <header className="flex flex-wrap items-center gap-2 border-b px-2.5 py-2">
          <h2 className="text-(length:--fs-13) font-semibold">Τελευταίες κινήσεις</h2>
          {account != null ? (
            <button type="button" onClick={() => setAccount(null)}
              className="rounded-xs border px-2 py-0.5 text-(length:--fs-11) hover:bg-muted">
              Μόνο «{accounts.find((a) => a.trdr === account)?.name}» ✕
            </button>
          ) : null}
          <span className="ml-auto text-(length:--fs-11) text-muted-foreground">{moves.length} κινήσεις</span>
        </header>
        <table className="w-full">
          <thead className="bg-muted/40">
            <tr>
              <th className={TH}>Ημερομηνία</th>
              <th className={TH}>Παραστατικό</th>
              <th className={TH}>Λογαριασμός</th>
              <th className={TH}>Από / προς</th>
              <th className={cn(TH, 'text-right')}>Ποσό</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((m) => (
              <tr key={m.findoc} className="border-t hover:bg-muted/20">
                <td className={cn(TD, 'whitespace-nowrap')}>{m.date ?? DASH}</td>
                <td className={cn(TD, 'whitespace-nowrap font-mono text-(length:--fs-11)')} title={m.seriesName ?? undefined}>
                  {m.fincode}
                </td>
                <td className={cn(TD, 'text-(length:--fs-11)')}>{m.account}</td>
                <td className={TD}><span className="block max-w-[20rem] truncate">{m.party ?? DASH}</span></td>
                <td className={cn(TD, NUM, 'font-medium')} style={{ color: m.value >= 0 ? TONE.good : TONE.bad }}>
                  {m.value >= 0 ? '+' : '−'}{eur.format(Math.abs(m.value))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
