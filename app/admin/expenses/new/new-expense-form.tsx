'use client';

import * as React from 'react';
import Link from 'next/link';
import { FiCamera, FiPlus, FiX } from 'react-icons/fi';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FormSection, FormSelect, fieldCls } from '@/components/admin/form-kit';
import { TraderSearch, type TraderHit } from '@/components/admin/trader-search';
import { RegistrySearch } from '@/components/admin/registry-search';
import { AnalyticsPicker, type AnalyticsValue } from '@/components/admin/analytics-picker';
import type { SeriesOption } from '@/lib/ocr/series-options';
import { expenseTotals } from '@/lib/expense-entry';
import { ExpenseReview, type ReviewSummary } from './expense-review';

const EMPTY_ANALYTICS: AnalyticsValue = { id: null, label: null, source: null };

type Line = {
  key: string;
  lin: number | null;
  label: string | null;
  net: string;
  vatRate: number;
  project: AnalyticsValue;
  stage: AnalyticsValue;
};

// Το κλειδί βγαίνει από `useId` + μετρητή, ΟΧΙ από `Math.random()`: τυχαίο κλειδί δίνει άλλα
// `id` στον server και άλλα στον browser, και το hydration της React σκάει.
const blankLine = (key: string, vatRate: number): Line => ({
  key, lin: null, label: null, net: '', vatRate, project: EMPTY_ANALYTICS, stage: EMPTY_ANALYTICS,
});

const money = (n: number) => n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Η φόρμα της δαπάνης. Το ΕΡΓΟ είναι πεδίο της ΓΡΑΜΜΗΣ, όχι της κεφαλίδας: ένα τιμολόγιο μπορεί να
 * αφορά δύο έργα. Κέντρα κόστους δεν ζητούνται — το μητρώο τους στο SoftOne είναι άδειο και η
 * παρακολούθηση γίνεται ανά έργο· όταν στηθούν, το πεδίο υπάρχει ήδη στον επιμερισμό της κάρτας.
 */
export function NewExpenseForm({ series, rates }: { series: SeriesOption[]; rates: number[] }) {
  const defaultRate = rates.includes(24) ? 24 : (rates[0] ?? 24);
  const baseId = React.useId();
  const nextKey = React.useRef(0);
  const newLine = () => blankLine(`${baseId}-${nextKey.current++}`, defaultRate);
  const [trader, setTrader] = React.useState<TraderHit | null>(null);
  const [seriesKey, setSeriesKey] = React.useState(series.length === 1 ? `${series[0].sosource}:${series[0].code}` : '');
  const [number, setNumber] = React.useState('');
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [comments, setComments] = React.useState('');
  const [lines, setLines] = React.useState<Line[]>(() => [blankLine(`${baseId}-init`, defaultRate)]);
  const [saving, setSaving] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const [saved, setSaved] = React.useState<{ id: string; summary: ReviewSummary } | null>(null);

  const patch = (key: string, next: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...next } : l)));

  const filled = lines.filter((l) => l.lin != null && Number(l.net.replace(',', '.')) !== 0);
  const totals = expenseTotals(filled.map((l) => ({
    lin: l.lin!, name: l.label ?? '', net: Number(l.net.replace(',', '.')), vatRate: l.vatRate,
  })));
  const missing = !trader ? 'Διάλεξε προμηθευτή ή πιστωτή.'
    : !seriesKey ? 'Διάλεξε σειρά παραστατικού.'
    : !number.trim() ? 'Γράψε τον αριθμό του παραστατικού.'
    : filled.length === 0 ? 'Συμπλήρωσε τουλάχιστον μία γραμμή με δαπάνη και ποσό.'
    : null;

  async function submit() {
    setTouched(true);
    if (missing) { toast.error(missing); return; }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/expenses/entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trdr: trader!.id, seriesKey, number: number.trim(), date, comments: comments.trim() || null,
          lines: filled.map((l) => ({
            lin: l.lin, net: Number(l.net.replace(',', '.')), vatRate: l.vatRate,
            prjc: l.project.id, prjcStage: l.stage.id,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data?.message ?? 'Η καταχώριση απέτυχε.'); return; }
      setSaved({
        id: data.id,
        summary: {
          supplier: trader!.name,
          seriesLabel: series.find((s) => `${s.sosource}:${s.code}` === seriesKey)?.name ?? seriesKey,
          number: number.trim(),
          date,
          lines: filled.map((l) => ({
            label: l.label ?? '', project: l.project.label, net: Number(l.net.replace(',', '.')), vatRate: l.vatRate,
          })),
          totals,
        },
      });
    } catch {
      toast.error('Η καταχώριση απέτυχε.');
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setSaved(null); setTrader(null); setNumber(''); setComments(''); setTouched(false);
    setDate(new Date().toISOString().slice(0, 10));
    setLines([blankLine(`${baseId}-${nextKey.current++}`, defaultRate)]);
  }

  return (
    <div className="space-y-4">
      <Stepper step={saved ? 2 : 1} />
      {saved ? <ExpenseReview docId={saved.id} summary={saved.summary} onNew={reset} /> : (
      <>
      <p className="rounded-md bg-muted/40 px-3 py-2 text-(length:--fs-12) text-muted-foreground">
        Συμπλήρωσε τα στοιχεία του παραστατικού. Σε αυτό το βήμα δεν φεύγει τίποτα στο SoftOne: πρώτα
        αποθηκεύεται εδώ, μετά το ελέγχεις και το στέλνεις.
      </p>
      <FormSection title="Παραστατικό" tone="slate">
        <Field label="Προμηθευτής ή πιστωτής" required error={touched && !trader ? 'Υποχρεωτικό' : null}>
          {trader ? (
            <div className="flex h-8 items-center gap-2 rounded-md border bg-muted/30 px-2.5 text-(length:--fs-13)">
              <span className="min-w-0 flex-1 truncate">
                {trader.name}
                {trader.code ? <span className="text-muted-foreground"> · {trader.code}</span> : null}
              </span>
              <button type="button" onClick={() => setTrader(null)} aria-label="Αλλαγή συναλλασσομένου" className="shrink-0 text-muted-foreground hover:text-foreground">
                <FiX aria-hidden className="size-3.5" />
              </button>
            </div>
          ) : (
            <TraderSearch onPick={setTrader} label="" placeholder="Επωνυμία, κωδικός ή ΑΦΜ…" />
          )}
        </Field>

        <div className="grid gap-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Field label="Σειρά" required htmlFor="exp-series" error={touched && !seriesKey ? 'Υποχρεωτικό' : null}>
            <FormSelect
              id="exp-series" value={seriesKey} onChange={setSeriesKey} ariaLabel="Σειρά παραστατικού"
              opts={series.map((s) => ({ id: `${s.sosource}:${s.code}`, name: `${s.abbrev ?? s.code} — ${s.name}` }))}
            />
          </Field>
          <Field label="Αριθμός" required htmlFor="exp-number" error={touched && !number.trim() ? 'Υποχρεωτικό' : null}>
            <Input id="exp-number" value={number} onChange={(e) => setNumber(e.target.value)} className={fieldCls} placeholder="π.χ. Α-48122" />
          </Field>
          <Field label="Ημερομηνία" required htmlFor="exp-date">
            <Input id="exp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
          </Field>
        </div>
      </FormSection>

      <FormSection title="Γραμμές" tone="slate" aside={<span className="text-(length:--fs-12) text-muted-foreground">Το έργο μπαίνει ανά γραμμή</span>}>
        <div className="space-y-3">
          {lines.map((l, i) => (
            <div key={l.key} className="rounded-md border p-2.5 sm:p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-(length:--fs-12) font-semibold text-muted-foreground">Γραμμή {i + 1}</span>
                {lines.length > 1 && (
                  <button
                    type="button" aria-label={`Διαγραφή γραμμής ${i + 1}`} className="ml-auto text-muted-foreground hover:text-destructive"
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  >
                    <FiX aria-hidden className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Field label="Δαπάνη">
                  {l.lin != null ? (
                    <div className="flex h-8 items-center gap-2 rounded-md border bg-muted/30 px-2.5 text-(length:--fs-13)">
                      <span className="min-w-0 flex-1 truncate">{l.label}</span>
                      <button type="button" aria-label="Αλλαγή δαπάνης" onClick={() => patch(l.key, { lin: null, label: null })} className="shrink-0 text-muted-foreground hover:text-foreground">
                        <FiX aria-hidden className="size-3.5" />
                      </button>
                    </div>
                  ) : (
                    <RegistrySearch
                      kind="lineitem" id={`exp-lin-${l.key}`} label=""
                      onPick={(p) => patch(l.key, { lin: p.id, label: `${p.code} — ${p.name}` })}
                    />
                  )}
                </Field>
                <Field label="Έργο">
                  <AnalyticsPicker
                    kind="projects" label="" id={`exp-prjc-${l.key}`} value={l.project} trdr={trader?.id ?? null}
                    onChange={(v) => patch(l.key, { project: v, ...(v.id == null ? { stage: EMPTY_ANALYTICS } : {}) })}
                  />
                </Field>
              </div>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
                <Field label="Καθαρή αξία" htmlFor={`exp-net-${l.key}`}>
                  <Input
                    id={`exp-net-${l.key}`} inputMode="decimal" value={l.net} placeholder="0,00"
                    onChange={(e) => patch(l.key, { net: e.target.value })} className={`${fieldCls} text-right tabular-nums`}
                  />
                </Field>
                <Field label="ΦΠΑ" htmlFor={`exp-vat-${l.key}`}>
                  <FormSelect
                    id={`exp-vat-${l.key}`} value={String(l.vatRate)} ariaLabel="Συντελεστής ΦΠΑ"
                    onChange={(v) => patch(l.key, { vatRate: Number(v) })}
                    opts={rates.map((r) => ({ id: String(r), name: `${r}%` }))}
                  />
                </Field>
                {l.project.id != null && (
                  <Field label="Φάση έργου">
                    <AnalyticsPicker
                      kind="projectstages" label="" id={`exp-stage-${l.key}`} value={l.stage}
                      onChange={(v) => patch(l.key, { stage: v })}
                    />
                  </Field>
                )}
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, newLine()])}>
            <FiPlus aria-hidden /> Προσθήκη γραμμής
          </Button>
        </div>
      </FormSection>

      <FormSection title="Σύνολα" tone="slate">
        <dl className="grid grid-cols-3 gap-2 text-right">
          {[['Καθαρή', totals.net], ['ΦΠΑ', totals.vatAmount]].map(([label, v]) => (
            <div key={String(label)}>
              <dt className="text-(length:--fs-12) text-muted-foreground">{label}</dt>
              <dd className="tabular-nums text-(length:--fs-13)">{money(v as number)} €</dd>
            </div>
          ))}
          <div>
            <dt className="text-(length:--fs-12) text-muted-foreground">Σύνολο</dt>
            <dd className="tabular-nums text-(length:--fs-15) font-semibold">{money(totals.total)} €</dd>
          </div>
        </dl>
        <Field label="Σχόλια" htmlFor="exp-comments">
          <Input id="exp-comments" value={comments} onChange={(e) => setComments(e.target.value)} className={fieldCls} maxLength={255} placeholder="Προαιρετικό" />
        </Field>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button type="button" onClick={submit} disabled={saving}>
            {saving ? 'Αποθήκευση…' : 'Αποθήκευση και έλεγχος'}
          </Button>
          <Link href="/admin/ocr" className="inline-flex items-center gap-1.5 text-(length:--fs-12) text-muted-foreground underline-offset-2 hover:underline">
            <FiCamera aria-hidden className="size-3.5" /> Έχω φωτογραφία — ανέβασέ τη να διαβαστεί
          </Link>
        </div>
      </FormSection>
      </>
      )}
    </div>
  );
}

/** Πού βρίσκομαι και τι μένει — χωρίς αυτό, η αποθήκευση έμοιαζε με «τέλος» ενώ δεν ήταν. */
function Stepper({ step }: { step: 1 | 2 }) {
  const steps = ['Στοιχεία δαπάνης', 'Έλεγχος & αποστολή'];
  return (
    <ol className="mb-1 flex flex-wrap items-center gap-2 text-(length:--fs-12)" aria-label={`Βήμα ${step} από 2`}>
      {steps.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const active = n === step;
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              aria-current={active ? 'step' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${active
                ? 'bg-primary font-semibold text-primary-foreground'
                : done ? 'bg-emerald-100 text-emerald-900' : 'bg-muted text-muted-foreground'}`}
            >
              <span className="tabular-nums">{done ? '✓' : n}</span> {label}
            </span>
            {n < steps.length && <span aria-hidden className="h-px w-4 bg-border" />}
          </li>
        );
      })}
    </ol>
  );
}
