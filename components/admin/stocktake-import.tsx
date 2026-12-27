'use client';

import * as React from 'react';
import {
  FiUpload, FiCheckCircle, FiTrendingUp, FiTrendingDown, FiHelpCircle, FiAlertTriangle, FiLoader, FiSend,
} from 'react-icons/fi';
import { ReportTile, TONE } from '@/components/admin/report-tile';
import { cn } from '@/lib/utils';
import type { ReconcileLine, ReconcileTotals, StocktakeStatus } from '@/lib/stocktake/reconcile-core';

interface ImportResult {
  lines: ReconcileLine[];
  totals: ReconcileTotals;
  problems: string[];
  readAt: string;
}
interface PostDoc { whouseName: string; lines: number; findoc: number | null; ok: boolean; error: string | null }
interface PostResult { docs: PostDoc[]; posted: number; failed: number; skipped: number }

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const qty = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 });

const STATUS: Record<StocktakeStatus, { label: string; tone: string; help: string }> = {
  shortage: { label: 'Λείπει', tone: TONE.bad, help: 'Βρέθηκαν λιγότερα από όσα λέει το σύστημα' },
  surplus: { label: 'Περισσεύει', tone: TONE.warn, help: 'Βρέθηκαν περισσότερα από όσα λέει το σύστημα' },
  match: { label: 'Συμφωνεί', tone: TONE.good, help: 'Η καταμέτρηση ταιριάζει με το σύστημα' },
  uncounted: { label: 'Δεν μετρήθηκε', tone: '#64748B', help: 'Έμεινε κενό στο αρχείο — δεν μπαίνει στο παραστατικό' },
  unknown: { label: 'Άγνωστο', tone: TONE.bad, help: 'Ο κωδικός ή η αποθήκη δεν αναγνωρίζονται' },
};

const TD = 'px-2 py-1 align-top';
const NUM = `${TD} text-right tabular-nums whitespace-nowrap`;
const TH = 'px-2 py-1.5 text-left font-medium text-muted-foreground';
const DASH = <span className="text-muted-foreground">—</span>;

export function StocktakeImport({ today }: { today: string }) {
  const [file, setFile] = React.useState<File | null>(null);
  const [result, setResult] = React.useState<ImportResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<'read' | 'post' | null>(null);
  const [only, setOnly] = React.useState<StocktakeStatus | 'all'>('all');
  const [trnDate, setTrnDate] = React.useState(today);
  const [confirmed, setConfirmed] = React.useState(false);
  const [posted, setPosted] = React.useState<PostResult | null>(null);

  async function read(f: File) {
    setBusy('read'); setError(null); setResult(null); setPosted(null); setConfirmed(false);
    const body = new FormData();
    body.append('file', f);
    try {
      const res = await fetch('/api/admin/reports/warehouse/stocktake/import', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? 'Η ανάγνωση απέτυχε.');
      else setResult(data as ImportResult);
    } catch {
      setError('Η ανάγνωση απέτυχε — δοκιμάστε ξανά.');
    } finally { setBusy(null); }
  }

  async function post() {
    if (!file) return;
    setBusy('post'); setError(null);
    const body = new FormData();
    body.append('file', file);
    body.append('confirm', 'true');
    body.append('trnDate', trnDate);
    try {
      const res = await fetch('/api/admin/reports/warehouse/stocktake/post', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok && !data.docs) setError(data.error ?? 'Η καταχώρηση απέτυχε.');
      else setPosted(data as PostResult);
    } catch {
      setError('Η καταχώρηση απέτυχε — ελέγξτε στο SoftOne πριν ξαναδοκιμάσετε.');
    } finally { setBusy(null); setConfirmed(false); }
  }

  const t = result?.totals;
  const postable = result
    ? result.lines.filter((l) => l.counted != null && l.mtrl != null && l.whouseId != null && l.status !== 'unknown').length
    : 0;
  const shown = result && only !== 'all' ? result.lines.filter((l) => l.status === only) : result?.lines ?? [];

  return (
    <div className="space-y-3 p-3">
      {/* Βήμα 1 — το αρχείο */}
      <label className={cn(
        'flex cursor-pointer items-center gap-2.5 rounded-md border border-dashed bg-card px-3 py-3 transition-colors hover:bg-muted/50',
        busy === 'read' && 'pointer-events-none opacity-60',
      )}>
        {busy === 'read'
          ? <FiLoader className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          : <FiUpload className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
        <span className="min-w-0">
          <span className="block text-(length:--fs-12) font-medium">
            {file ? file.name : 'Επιλέξτε το συμπληρωμένο απογραφικό (.xlsx)'}
          </span>
          <span className="block text-(length:--fs-11) text-muted-foreground">
            Το ίδιο αρχείο που κατεβάσατε από την Αποθήκη, με τη στήλη «Μετρήθηκε» γεμάτη. Η ανάγνωση δεν αλλάζει τίποτα.
          </span>
        </span>
        <input
          type="file" accept=".xlsx" className="sr-only"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); void read(f); } }}
        />
      </label>

      {error ? (
        <p className="flex items-start gap-1.5 rounded-md border px-2.5 py-2 text-(length:--fs-12)"
          style={{ borderColor: TONE.bad, color: TONE.bad }}>
          <FiAlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{error}
        </p>
      ) : null}

      {result && t ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <ReportTile icon={<FiCheckCircle />} label="Συμφωνούν" value={String(t.match)} tone={TONE.good}
              hint={`από ${t.counted} μετρημένα είδη`} />
            <ReportTile icon={<FiTrendingDown />} label="Λείπουν" value={String(t.shortage)} tone={TONE.bad}
              hint={t.shortageValue ? `${eur.format(Math.abs(t.shortageValue))} σε κόστος` : 'καμία έλλειψη'} />
            <ReportTile icon={<FiTrendingUp />} label="Περισσεύουν" value={String(t.surplus)} tone={TONE.warn}
              hint={t.surplusValue ? `${eur.format(t.surplusValue)} σε κόστος` : 'κανένα πλεόνασμα'} />
            <ReportTile icon={<FiHelpCircle />} label="Δεν μετρήθηκαν" value={String(t.uncounted)}
              hint="μένουν εκτός παραστατικού" />
            <ReportTile icon={<FiAlertTriangle />} label="Καθαρή επίπτωση"
              value={eur.format(t.netValue)} tone={t.netValue < 0 ? TONE.bad : TONE.good}
              hint="πλεονάσματα μείον ελλείμματα" />
          </div>

          {t.uncounted ? (
            <p className="rounded-md border px-2.5 py-2 text-(length:--fs-12)" style={{ borderColor: TONE.warn }}>
              <strong>{t.uncounted} είδη έμειναν κενά στο αρχείο.</strong> Κενό σημαίνει «δεν μετρήθηκε», όχι «μηδέν»:
              δεν μπαίνουν στο παραστατικό και το απόθεμά τους μένει ως έχει. Αν όντως δεν υπάρχουν στο ράφι,
              γράψτε <strong>0</strong> και ανεβάστε ξανά το αρχείο.
            </p>
          ) : null}

          {result.problems.length ? (
            <ul className="space-y-0.5 rounded-md border px-2.5 py-2 text-(length:--fs-11)" style={{ borderColor: TONE.warn }}>
              {result.problems.slice(0, 12).map((p, i) => <li key={i}>{p}</li>)}
              {result.problems.length > 12
                ? <li className="text-muted-foreground">…και {result.problems.length - 12} ακόμη.</li> : null}
            </ul>
          ) : null}

          {/* Βήμα 2 — τι θα καταχωρηθεί */}
          {posted ? (
            <div className="rounded-md border bg-card px-2.5 py-2 text-(length:--fs-12)"
              style={{ borderColor: posted.failed ? TONE.bad : TONE.good }}>
              <p className="font-medium" style={{ color: posted.failed ? TONE.bad : TONE.good }}>
                {posted.posted} παραστατικά καταχωρήθηκαν{posted.failed ? `, ${posted.failed} απέτυχαν` : ''}.
              </p>
              <ul className="mt-1 space-y-0.5">
                {posted.docs.map((d, i) => (
                  <li key={i}>
                    {d.ok ? '✓' : '✗'} {d.whouseName}: {d.lines} γραμμές
                    {d.findoc ? ` → παραστατικό ${d.findoc}` : ''}
                    {d.error ? <span style={{ color: TONE.bad }}> — {d.error}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : postable ? (
            <div className="flex flex-wrap items-end gap-3 rounded-md border bg-card px-2.5 py-2">
              <div>
                <div className="text-(length:--fs-11) text-muted-foreground">Ημερομηνία καταμέτρησης</div>
                <input
                  type="date" value={trnDate} max={today} onChange={(e) => setTrnDate(e.target.value)}
                  className="mt-0.5 h-7 rounded-md border bg-background px-2 text-(length:--fs-12) tabular-nums"
                />
              </div>
              <label className="flex max-w-xl items-start gap-1.5 text-(length:--fs-11)">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 size-3.5" />
                <span>
                  Καταλαβαίνω ότι θα δημιουργηθεί <strong>παραστατικό φυσικής απογραφής ανά αποθήκη</strong> στο
                  SoftOne με {postable} γραμμές, ότι <strong>κινεί απόθεμα</strong>, και ότι η αναίρεση γίνεται
                  μόνο μέσα από το SoftOne.
                </span>
              </label>
              <button
                type="button" disabled={!confirmed || busy != null} onClick={() => void post()}
                className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-(length:--fs-12) font-medium text-white disabled:opacity-40"
                style={{ background: TONE.bad }}
              >
                {busy === 'post'
                  ? <FiLoader className="size-3.5 animate-spin" aria-hidden />
                  : <FiSend className="size-3.5" aria-hidden />}
                Καταχώρηση στο SoftOne
              </button>
            </div>
          ) : null}

          {/* Βήμα 3 — η λίστα */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'shortage', 'surplus', 'unknown', 'uncounted', 'match'] as const).map((k) => {
              const n = k === 'all' ? t.lines : t[k];
              return (
                <button
                  key={k} type="button" onClick={() => setOnly(k)}
                  title={k === 'all' ? 'Όλες οι γραμμές' : STATUS[k].help}
                  className={cn('h-7 rounded-md border px-2 text-(length:--fs-12) tabular-nums',
                    only === k ? 'border-primary bg-(--cx-accent-soft) font-medium' : 'hover:bg-muted')}
                >
                  {k === 'all' ? 'Όλα' : STATUS[k].label} ({n})
                </button>
              );
            })}
          </div>

          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-(length:--fs-12)">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th className={TH}>Κατάσταση</th>
                  <th className={TH}>Αποθήκη</th>
                  <th className={TH}>Κωδικός</th>
                  <th className={TH}>Περιγραφή</th>
                  <th className={`${TH} text-right`}>Σύστημα</th>
                  <th className={`${TH} text-right`}>Μετρήθηκε</th>
                  <th className={`${TH} text-right`}>Διαφορά</th>
                  <th className={`${TH} text-right`}>Αξία</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 500).map((l, i) => (
                  <tr key={`${l.whouseId}-${l.code}-${i}`} className="border-b last:border-0">
                    <td className={TD}>
                      <span className="font-medium" style={{ color: STATUS[l.status].tone }}>{STATUS[l.status].label}</span>
                    </td>
                    <td className={TD}>{l.whouseName || DASH}</td>
                    <td className={`${TD} font-mono`}>{l.code}</td>
                    <td className={TD}>{l.name || DASH}</td>
                    <td className={NUM}>{l.book != null ? qty.format(l.book) : DASH}</td>
                    <td className={NUM}>{l.counted != null ? qty.format(l.counted) : DASH}</td>
                    <td className={NUM} style={{ color: l.diff ? STATUS[l.status].tone : undefined }}>
                      {l.diff != null && l.diff !== 0 ? qty.format(l.diff) : l.diff === 0 ? '0' : DASH}
                    </td>
                    <td className={NUM} style={{ color: l.value ? STATUS[l.status].tone : undefined }}>
                      {l.value ? eur.format(l.value) : DASH}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length > 500
              ? <p className="border-t px-2 py-1.5 text-(length:--fs-11) text-muted-foreground">
                Εμφανίζονται οι πρώτες 500 από {shown.length} γραμμές.
              </p>
              : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
