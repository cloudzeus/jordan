'use client';

import * as React from 'react';
import { FiAlertTriangle, FiCheckCircle, FiInfo, FiClock } from 'react-icons/fi';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogBody } from '@/components/ui/dialog';
import { Combobox } from '@/components/ui/combobox';
import { cn } from '@/lib/utils';
import { VERDICT_LABEL, VERDICT_TONE, type AnalysisDoc, type PendingAnalysis } from '@/lib/reports/pending-analysis-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const qtyFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 });
const TONE = { bad: '#BE123C', warn: '#B45309', good: '#047857', info: '#0369A1' } as const;
const TH = 'px-2 py-1.5 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap';
const TD = 'px-2 py-1.5 text-(length:--fs-12) align-middle';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const DASH = '—';

const KIND_LABEL: Record<AnalysisDoc['kind'], string> = {
  purchase: 'Αγορά',
  sale: 'Πώληση',
  delivery: 'Κίνηση',
  credit: 'Πιστωτικό',
  payment: 'Είσπραξη',
  order: 'Παραγγελία',
};
const KIND_TONE: Record<AnalysisDoc['kind'], string> = {
  purchase: TONE.info,
  sale: TONE.good,
  delivery: '#6B7280',
  credit: TONE.bad,
  payment: TONE.warn,
  order: '#6B7280',
};

/**
 * «Γιατί εκκρεμεί αυτό;» σε ένα παράθυρο: όλη η ιστορία του είδους στο έργο — αγορές, πωλήσεις,
 * κινήσεις, παραγγελίες, εισπράξεις — και στο τέλος τι προτείνουμε να γίνει.
 */
/**
 * «Γιατί εκκρεμεί αυτό;» σε ένα παράθυρο: όλη η ιστορία του είδους στο έργο — αγορές, παραλαβές,
 * δελτία, πωλήσεις, πιστωτικά, παραγγελίες και εισπράξεις — οι αποκλίσεις που δεν θα έπρεπε να
 * υπάρχουν, και στο τέλος τι προτείνουμε να γίνει.
 *
 * Τα δεδομένα τα φέρνει ο γονιός (στο πάτημα του κουμπιού): εδώ μόνο εμφάνιση.
 */
export function PendingAnalysisDialog({
  open, onOpenChange, title, data, loading, error, projects, onReload,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  data: PendingAnalysis | null;
  loading: boolean;
  error: string | null;
  projects: { prjc: number; label: string }[];
  onReload: () => void;
}) {
  const tone = data ? TONE[VERDICT_TONE[data.verdict]] : TONE.info;
  const Icon = data && VERDICT_TONE[data.verdict] === 'good' ? FiCheckCircle
    : data && VERDICT_TONE[data.verdict] === 'bad' ? FiAlertTriangle
    : data && VERDICT_TONE[data.verdict] === 'warn' ? FiClock
    : FiInfo;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-1rem)] max-w-none flex-col gap-0 p-0 sm:max-w-none lg:w-[70vw] lg:max-w-[76rem]">
        <DialogHeader className="border-b p-3">
          <DialogTitle className="text-(length:--fs-14)">Ανάλυση εκκρεμότητας — {title}</DialogTitle>
          <DialogDescription className="text-(length:--fs-11)">
            Όλη η ιστορία του είδους σε αυτό το έργο και στον πελάτη του. Μόνο ανάγνωση από τον καθρέφτη — το SoftOne δεν αλλάζει.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="overflow-auto p-3">
          {loading && <p className="text-(length:--fs-12) text-muted-foreground">Μαζεύω τα παραστατικά…</p>}
          {error && <p className="text-(length:--fs-12)" style={{ color: TONE.bad }}>{error}</p>}
          {data && !loading && (
            <div className="space-y-3">
              <div className="rounded-md border p-2" style={{ borderColor: `${tone}55`, background: `${tone}0D` }}>
                <p className="flex items-start gap-1.5 text-(length:--fs-13) font-semibold" style={{ color: tone }}>
                  <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {VERDICT_LABEL[data.verdict]}
                </p>
                <p className="mt-1 text-(length:--fs-12)">{data.reason}</p>
                <p className="mt-1 text-(length:--fs-12)">
                  <strong className="font-semibold">Πρόταση:</strong> {data.resolution}
                </p>
              </div>

              <div>
                <h3 className="text-(length:--fs-12) font-semibold">Διακίνηση</h3>
                <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  <Stat label="Αγοράστηκαν" v={data.movement.purchasedQty} unit={data.unit} />
                  <Stat label="Παραλήφθηκαν" v={data.movement.receivedQty} unit={data.unit} hint="με δελτίο" />
                  <Stat label="Παραδόθηκαν" v={data.movement.deliveredQty} unit={data.unit} hint="με δελτίο" tone={data.movement.deliveredQty > data.movement.invoicedQty ? TONE.bad : undefined} />
                  <Stat label="Τιμολογήθηκαν" v={data.movement.invoicedQty} unit={data.unit} />
                  <Stat label="Χωρίς έργο" v={data.movement.offProjectQty} unit={data.unit} tone={data.movement.offProjectQty > 0 ? TONE.good : undefined} />
                  <Stat label="Σε άλλον κωδικό" v={data.movement.siblingQty} unit={data.unit} tone={data.movement.siblingQty > 0 ? TONE.good : undefined} />
                  <Stat label="Εκκρεμεί" v={data.openQty} unit={data.unit} tone={data.openQty > 0 ? TONE.bad : TONE.good} money={data.openValue} />
                </div>
                <p className="mt-1 text-(length:--fs-11) text-muted-foreground">
                  Αποθήκη:{' '}
                  {data.movement.stock.length
                    ? data.movement.stock.map((w) => `${w.whouse}: ${qtyFmt.format(w.qty)}${data.unit ? ' ' + data.unit : ''}`).join(' · ')
                    : 'κανένα υπόλοιπο'}
                </p>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <Money label={`Χρεώθηκε ο ${data.customer ?? 'πελάτης'}`} v={data.ledger.charged} />
                <Money label="Πλήρωσε" v={data.ledger.paid} tone={data.ledger.paid > data.ledger.charged ? TONE.warn : undefined} />
                <Money
                  label={data.ledger.paid >= data.ledger.charged ? 'Προκαταβολή' : 'Υπόλοιπο πελάτη'}
                  v={Math.abs(data.ledger.paid - data.ledger.charged)}
                  tone={data.ledger.paid >= data.ledger.charged ? TONE.warn : TONE.bad}
                />
              </div>

              {data.discrepancies.length > 0 && (
                <div className="rounded-md border p-2" style={{ borderColor: `${TONE.bad}44` }}>
                  <h3 className="text-(length:--fs-12) font-semibold">Αποκλίσεις που δεν θα έπρεπε να υπάρχουν</h3>
                  <ul className="mt-1 space-y-1">
                    {data.discrepancies.map((d, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-(length:--fs-12)">
                        <span className="mt-1 size-1.5 shrink-0 rounded-full" style={{ background: TONE[d.tone] }} aria-hidden />
                        {d.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h3 className="text-(length:--fs-12) font-semibold">Παραστατικά ({data.docs.length})</h3>
                <div className="mt-1 overflow-x-auto">
                  <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-(length:--fs-12)">
                    <thead>
                      <tr>
                        <th className={TH}>Είδος</th>
                        <th className={TH}>Παραστατικό</th>
                        <th className={TH}>Ημερομηνία</th>
                        <th className={TH}>Συναλλασσόμενος</th>
                        <th className={TH}>Έργο</th>
                        <th className={cn(TH, NUM)}>Ποσότητα</th>
                        <th className={cn(TH, NUM)}>Αξία</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.docs.map((d, i) => (
                        <tr key={`${d.fincode}-${i}`}>
                          <td className={TD}>
                            <span className="rounded-xs px-1 text-(length:--fs-10) font-medium" style={{ background: `${KIND_TONE[d.kind]}1A`, color: KIND_TONE[d.kind] }}>
                              {KIND_LABEL[d.kind]}
                            </span>
                          </td>
                          <td className={cn(TD, 'whitespace-nowrap font-medium tabular-nums')} title={d.seriesName ?? undefined}>{d.fincode}</td>
                          <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>{d.date ?? DASH}</td>
                          <td className={cn(TD, 'max-w-[14rem] truncate')} title={d.party ?? undefined}>{d.party ?? DASH}</td>
                          <td className={cn(TD, 'max-w-[16rem]')}>
                            {d.kind === 'payment' && d.noProject ? (
                              <PaymentProject doc={d} projects={projects} onSaved={onReload} />
                            ) : d.noProject ? (
                              <span style={{ color: TONE.warn }}>χωρίς έργο</span>
                            ) : (
                              <span className="block truncate text-muted-foreground" title={d.project ?? undefined}>{d.project ?? DASH}</span>
                            )}
                          </td>
                          <td className={cn(TD, NUM)}>{d.qty != null ? qtyFmt.format(d.qty) : DASH}</td>
                          <td className={cn(TD, NUM)}>{eur.format(d.value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, v, unit, tone, money, hint }: { label: string; v: number; unit: string | null; tone?: string; money?: number; hint?: string }) {
  return (
    <div className="rounded-xs border bg-background px-2 py-1">
      <p className="text-(length:--fs-10) text-muted-foreground">
        {label}
        {hint ? <span className="ml-0.5 opacity-70">({hint})</span> : null}
      </p>
      <p className="font-semibold tabular-nums" style={tone ? { color: tone } : undefined}>
        {qtyFmt.format(v)}
        {unit ? <span className="ml-0.5 text-(length:--fs-10) font-normal text-muted-foreground">{unit}</span> : null}
      </p>
      {money != null && <p className="text-(length:--fs-10) text-muted-foreground">{eur.format(money)}</p>}
    </div>
  );
}

function Money({ label, v, tone }: { label: string; v: number; tone?: string }) {
  return (
    <div className="rounded-xs border bg-background px-2 py-1">
      <p className="text-(length:--fs-10) text-muted-foreground">{label}</p>
      <p className="font-semibold tabular-nums" style={tone ? { color: tone } : undefined}>{eur.format(v)}</p>
    </div>
  );
}

/** Είσπραξη χωρίς έργο: εδώ ο χρήστης τη δένει με έργο, μέσα στην εφαρμογή. */
function PaymentProject({ doc, projects, onSaved }: { doc: AnalysisDoc; projects: { prjc: number; label: string }[]; onSaved: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const items = React.useMemo(() => projects.map((p) => ({ value: String(p.prjc), label: p.label })), [projects]);

  async function save(v: string | null) {
    if (!doc.findoc) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/reports/payment-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findoc: doc.findoc, prjc: v ? Number(v) : null }),
      });
      if (res.ok) onSaved();
    } finally {
      setBusy(false);
    }
  }

  if (doc.assignedProject) {
    return (
      <span className="flex items-center gap-1 text-(length:--fs-11)">
        <span className="truncate" style={{ color: TONE.good }} title={doc.assignedProject}>{doc.assignedProject}</span>
        <button type="button" onClick={() => save(null)} disabled={busy}
          className="shrink-0 text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50">
          λύσε
        </button>
      </span>
    );
  }
  return (
    <div className="min-w-[12rem]">
      <Combobox value={null} items={items} onSelect={save} placeholder="Δέσε με έργο…" disabled={busy} />
    </div>
  );
}
