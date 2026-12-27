'use client';

import * as React from 'react';
import { FiAlertTriangle, FiCheckCircle, FiFileText, FiLayers, FiList } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { ReportTile as Tile, ReportYearFilter, TONE } from '@/components/admin/report-tile';
import {
  MONTH_NAMES, NO_ACCOUNT, type ExpenseAccountRow, type ExpenseAccountsReport as Report,
} from '@/lib/reports/expense-accounts-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DASH = <span className="text-muted-foreground/30">·</span>;
const TD = 'px-1 sm:px-1.5 py-1 text-(length:--fs-12) align-middle';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const TH = 'px-1 sm:px-1.5 py-1 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground';

function Row({ r }: { r: ExpenseAccountRow }) {
  const missing = r.account === NO_ACCOUNT;
  return (
    <tr className={cn('border-t hover:bg-muted/20', !r.isExpense && 'bg-muted/20')}>
      <td className={cn(TD, 'whitespace-nowrap font-medium')}>
        {missing ? <span style={{ color: TONE.bad }}>{NO_ACCOUNT}</span> : r.account}
      </td>
      <td className={TD}>
        <span className="block max-w-[18rem] truncate" title={`${r.name} · ${r.codes.join(', ')}`}>{r.name}</span>
        <span className="text-(length:--fs-10) text-muted-foreground">
          {r.groupLabel}
          {r.codes.length > 1 ? ` · ${r.codes.length} χρεοπιστώσεις` : ''}
        </span>
      </td>
      {r.months.map((v, i) => (
        <td key={i} className={cn(TD, NUM, v === 0 && 'text-muted-foreground')}>
          {v === 0 ? DASH : num.format(v)}
        </td>
      ))}
      <td className={cn(TD, NUM, 'font-semibold')} style={{ color: r.isExpense ? undefined : TONE.info }}>
        {num.format(r.net)}
      </td>
    </tr>
  );
}

export function ExpenseAccountsReport({ report }: { report: Report }) {
  const { rows, totals } = report;
  const [onlyExpenses, setOnlyExpenses] = React.useState(false);
  const [q, setQ] = React.useState('');

  const shown = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyExpenses && !r.isExpense) return false;
      if (!needle) return true;
      return r.account.toLowerCase().includes(needle)
        || r.name.toLowerCase().includes(needle)
        || r.codes.some((c) => c.toLowerCase().includes(needle));
    });
  }, [rows, onlyExpenses, q]);

  const nothingPosted = totals.expenseNet === 0;
  const unusedPct = report.activeLineItems > 0
    ? Math.round((report.unusedAccounts / report.activeLineItems) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile icon={<FiList />} label="Λογαριασμοί με κίνηση" value={String(totals.accounts)}
          hint={`από ${report.activeLineItems} ενεργές χρεοπιστώσεις`} />
        <Tile icon={<FiLayers />} label="Δαπάνη (ομάδα 6)" value={eur0.format(totals.expenseNet)}
          tone={nothingPosted ? TONE.bad : undefined}
          hint="το νούμερο που πάει στον λογιστή" />
        <Tile icon={<FiFileText />} label="Παραστατικά" value={String(totals.docs)}
          hint={`ΦΠΑ ${eur0.format(totals.vat)}`} />
        <Tile icon={<FiCheckCircle />} label="Αχρησιμοποίητοι" value={`${unusedPct}%`}
          tone={unusedPct > 50 ? TONE.warn : undefined}
          hint={`${report.unusedAccounts} λογαριασμοί χωρίς καμία κίνηση`} />
      </div>

      {nothingPosted ? (
        <div className="flex gap-2 rounded-xs border px-3 py-2"
          style={{ backgroundColor: `${TONE.bad}0D`, borderColor: `${TONE.bad}33` }}>
          <FiAlertTriangle className="mt-0.5 shrink-0" style={{ color: TONE.bad }} aria-hidden />
          <div className="text-(length:--fs-12)">
            <div className="font-semibold" style={{ color: TONE.bad }}>
              Καμία δαπάνη δεν έχει καταχωρηθεί {report.year ? `το ${report.year}` : 'ποτέ'}
            </div>
            <p className="mt-0.5 text-muted-foreground">
              Ό,τι βλέπετε παρακάτω είναι ανοίγματα ισολογισμού και φόροι υπό απόδοση, όχι έξοδα.
              Η κατάσταση γεμίζει μόλις αρχίσουν να καταχωρούνται παραστατικά δαπανών — ΔΕΗ, ενοίκια,
              αμοιβές, μισθοδοσία. Μέχρι τότε δεν υπάρχει τίποτα να συμφωνήσει με το ισοζύγιο του λογιστή.
            </p>
          </div>
        </div>
      ) : null}

      {report.withoutAccount.length ? (
        <div className="flex gap-2 rounded-xs border px-3 py-2"
          style={{ backgroundColor: `${TONE.warn}0D`, borderColor: `${TONE.warn}33` }}>
          <FiAlertTriangle className="mt-0.5 shrink-0" style={{ color: TONE.warn }} aria-hidden />
          <div className="text-(length:--fs-12)">
            <div className="font-semibold" style={{ color: TONE.warn }}>
              {report.withoutAccount.length} χρεοπιστώσεις χωρίς λογαριασμό γενικής λογιστικής
            </div>
            <p className="mt-0.5 text-muted-foreground">
              Ό,τι γραφτεί σε αυτές δεν μπορεί να αντιστοιχιστεί με τα βιβλία:{' '}
              {report.withoutAccount.slice(0, 6).map((w) => w.code).join(', ')}
              {report.withoutAccount.length > 6 ? ` και ${report.withoutAccount.length - 6} ακόμη` : ''}.
            </p>
          </div>
        </div>
      ) : null}

      <ReportYearFilter years={report.years} year={report.year}
        note="Η συμφωνία γίνεται ανά χρήση, όπως το ισοζύγιο" />

      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Ψάξε λογαριασμό ή περιγραφή…"
          className="h-7 w-full max-w-xs rounded-xs border bg-background px-2 text-(length:--fs-12) outline-hidden focus:ring-3 focus:ring-ring/20 sm:w-56" />
        <button type="button" onClick={() => setOnlyExpenses((v) => !v)}
          className={cn('h-7 rounded-xs border px-2 text-(length:--fs-12)',
            onlyExpenses ? 'bg-foreground text-background' : 'hover:bg-muted')}>
          Μόνο δαπάνες
        </button>
        <span className="ml-auto text-(length:--fs-10) text-muted-foreground">
          {shown.length} από {rows.length}
        </span>
      </div>

      <p className="text-(length:--fs-10) text-muted-foreground">
        Τα ποσά είναι <b>καθαρές αξίες</b>, χωρίς ΦΠΑ, όπως στο ισοζύγιο. Η ομαδοποίηση γίνεται κατά
        τον λογαριασμό γενικής λογιστικής της χρεοπίστωσης — που δεν είναι πάντα ίδιος με τον κωδικό της.
        Οι γκρίζες γραμμές δεν είναι δαπάνες.
      </p>

      <div className="overflow-x-auto rounded-xs border">
        <table className="w-full min-w-[60rem] border-collapse">
          <thead className="bg-muted/40">
            <tr>
              <th className={TH}>Λογαριασμός</th>
              <th className={TH}>Περιγραφή</th>
              {MONTH_NAMES.map((m) => (
                <th key={m} className={cn(TH, 'text-right')}>{m}</th>
              ))}
              <th className={cn(TH, 'text-right')}>Σύνολο</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => <Row key={r.account} r={r} />)}
            {!shown.length ? (
              <tr><td colSpan={15} className={cn(TD, 'py-6 text-center text-muted-foreground')}>
                Καμία κίνηση με αυτά τα κριτήρια.
              </td></tr>
            ) : null}
          </tbody>
          {shown.length ? (
            <tfoot className="border-t-2 bg-muted/30 font-semibold">
              <tr>
                <td className={TD} colSpan={2}>Σύνολο {report.year ?? 'όλων των χρήσεων'}</td>
                {totals.months.map((v, i) => (
                  <td key={i} className={cn(TD, NUM)}>{v === 0 ? DASH : num.format(v)}</td>
                ))}
                <td className={cn(TD, NUM)}>{eur.format(totals.net)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
