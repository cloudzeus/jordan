'use client';

import * as React from 'react';
import Link from 'next/link';
import { FiAlertTriangle, FiCheck, FiExternalLink, FiLoader, FiPlus, FiSend } from 'react-icons/fi';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export interface ReviewSummary {
  supplier: string;
  seriesLabel: string;
  number: string;
  date: string;
  lines: { label: string; project: string | null; net: number; vatRate: number }[];
  totals: { net: number; vatAmount: number; total: number };
}

type Preview = {
  enabled: boolean;
  blockers: { code: string; message: string }[];
  warnings: { code: string; message: string }[];
  target?: { label?: string };
};

const money = (n: number) => `${n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const greekDate = (iso: string) => iso.split('-').reverse().join('/');

/**
 * ΒΗΜΑ 2 — «τι αποθηκεύτηκε, τι εμποδίζει, τι πατάω τώρα».
 *
 * ΓΙΑΤΙ ΔΕΝ ΣΤΕΛΝΟΥΜΕ ΤΟΝ ΧΡΗΣΤΗ ΣΤΗΝ ΚΑΡΤΑ ΤΟΥ ΠΑΡΑΣΤΑΤΙΚΟΥ: εκείνη είναι φτιαγμένη για να
 * ΔΙΟΡΘΩΝΕΙ ΣΑΡΩΣΕΙΣ — πεδία ανάγνωσης, πρότυπα, JSON, επανέλεγχος από το χαρτί. Όποιος μόλις
 * πληκτρολόγησε μια δαπάνη δεν έχει τίποτα να διορθώσει εκεί· χρειάζεται μία επιβεβαίωση και ΕΝΑ
 * κουμπί. Η κάρτα μένει ένα κλικ μακριά, για όποιον τη θέλει.
 */
export function ExpenseReview({ docId, summary, onNew }: { docId: string; summary: ReviewSummary; onNew: () => void }) {
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [ref, setRef] = React.useState<string | null>(null);

  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    let alive = true;
    fetch(`/api/admin/ocr/${docId}/post-softone?dryRun=1`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('preview'))))
      .then((d) => { if (alive) setPreview(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [docId, attempt]);
  const retry = () => { setPreview(null); setFailed(false); setAttempt((a) => a + 1); };

  async function send() {
    setSending(true);
    try {
      const res = await fetch(`/api/admin/ocr/${docId}/post-softone`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data?.message ?? 'Η αποστολή απέτυχε.'); return; }
      setRef(data?.ref ?? '—');
      toast.success('Η δαπάνη καταχωρίστηκε στο SoftOne.');
    } catch {
      toast.error('Η αποστολή απέτυχε.');
    } finally {
      setSending(false);
    }
  }

  const blockers = preview?.blockers ?? [];
  const disabled = preview == null || blockers.length > 0 || preview.enabled === false;

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
        <p className="flex items-center gap-2 text-(length:--fs-13) font-semibold text-emerald-900">
          <FiCheck aria-hidden className="size-4 shrink-0" />
          {ref ? 'Η δαπάνη καταχωρίστηκε στο SoftOne.' : 'Η δαπάνη αποθηκεύτηκε στην εφαρμογή.'}
        </p>
        <p className="mt-0.5 pl-6 text-(length:--fs-12) text-emerald-900/80">
          {ref
            ? <>Παραστατικό SoftOne: <strong className="tabular-nums">{ref}</strong>. Τίποτα άλλο δεν χρειάζεται.</>
            : 'Δεν έχει φύγει ακόμη στο SoftOne — θα φύγει μόνο όταν πατήσεις το κουμπί πιο κάτω.'}
        </p>
      </div>

      <div className="rounded-md border">
        <h2 className="border-b px-3 py-2 text-(length:--fs-12) font-semibold uppercase tracking-wide text-muted-foreground">
          Τι αποθηκεύτηκε
        </h2>
        <dl className="divide-y text-(length:--fs-13)">
          {[
            ['Προμηθευτής', summary.supplier],
            ['Παραστατικό', `${summary.seriesLabel} · ${summary.number} · ${greekDate(summary.date)}`],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-3 px-3 py-1.5">
              <dt className="w-32 shrink-0 text-muted-foreground">{k}</dt>
              <dd className="min-w-0 flex-1 truncate">{v}</dd>
            </div>
          ))}
          {summary.lines.map((l, i) => (
            <div key={i} className="flex gap-3 px-3 py-1.5">
              <dt className="w-32 shrink-0 text-muted-foreground">{i === 0 ? 'Γραμμές' : ''}</dt>
              <dd className="flex min-w-0 flex-1 items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate">{l.label}</span>
                <span className="shrink-0 text-(length:--fs-12) text-muted-foreground">
                  {l.project ? `Έργο: ${l.project}` : 'χωρίς έργο'}
                </span>
                <span className="shrink-0 tabular-nums">{money(l.net)} + {l.vatRate}%</span>
              </dd>
            </div>
          ))}
          <div className="flex gap-3 bg-muted/40 px-3 py-2 font-semibold">
            <dt className="w-32 shrink-0">Σύνολο</dt>
            <dd className="flex-1 tabular-nums">
              {money(summary.totals.total)}
              <span className="ml-2 font-normal text-(length:--fs-12) text-muted-foreground">
                καθαρή {money(summary.totals.net)} + ΦΠΑ {money(summary.totals.vatAmount)}
              </span>
            </dd>
          </div>
        </dl>
      </div>

      {!ref && (
        <div className="rounded-md border p-3">
          <h2 className="mb-2 text-(length:--fs-12) font-semibold uppercase tracking-wide text-muted-foreground">
            Έλεγχος πριν την αποστολή
          </h2>
          {failed ? (
            <p className="flex flex-wrap items-center gap-2 text-(length:--fs-13) text-amber-800">
              <FiAlertTriangle aria-hidden className="size-4" /> Ο έλεγχος δεν ολοκληρώθηκε.
              <button type="button" onClick={retry} className="underline underline-offset-2">Δοκίμασε ξανά</button>
            </p>
          ) : preview == null ? (
            <p className="flex items-center gap-2 text-(length:--fs-13) text-muted-foreground">
              <FiLoader aria-hidden className="size-4 animate-spin" /> Γίνεται έλεγχος…
            </p>
          ) : blockers.length === 0 && preview.enabled !== false ? (
            <p className="flex items-center gap-2 text-(length:--fs-13) text-emerald-800">
              <FiCheck aria-hidden className="size-4" /> Όλα εντάξει. Πάτα «Αποστολή στο SoftOne».
            </p>
          ) : (
            <div className="space-y-1.5">
              <p className="text-(length:--fs-13) font-semibold text-amber-900">Δεν μπορεί να σταλεί ακόμη:</p>
              <ul className="space-y-1 text-(length:--fs-13)">
                {preview.enabled === false && (
                  <li className="flex gap-2 text-amber-900">
                    <FiAlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    Η αποστολή στο SoftOne είναι κλειστή από τις ρυθμίσεις. Ζήτησε από διαχειριστή να την ανοίξει.
                  </li>
                )}
                {blockers.map((b) => (
                  <li key={b.code} className="flex gap-2 text-amber-900">
                    <FiAlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    {b.message}
                  </li>
                ))}
              </ul>
              <p className="pt-1 text-(length:--fs-12) text-muted-foreground">
                Η δαπάνη είναι αποθηκευμένη — δεν χάνεται τίποτα. Διόρθωσε ό,τι λείπει και ξαναπροσπάθησε.
              </p>
            </div>
          )}
          {preview?.warnings?.length ? (
            <ul className="mt-2 space-y-1 border-t pt-2 text-(length:--fs-12) text-muted-foreground">
              {preview.warnings.map((w) => <li key={w.code}>Σημείωση: {w.message}</li>)}
            </ul>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!ref && (
          <Button type="button" onClick={send} disabled={disabled || sending}>
            {sending ? <><FiLoader aria-hidden className="animate-spin" /> Αποστολή…</> : <><FiSend aria-hidden /> Αποστολή στο SoftOne</>}
          </Button>
        )}
        <Button type="button" variant={ref ? 'default' : 'outline'} onClick={onNew}>
          <FiPlus aria-hidden /> Νέα δαπάνη
        </Button>
        <Link
          href={`/admin/ocr/${docId}`}
          className="inline-flex items-center gap-1.5 text-(length:--fs-12) text-muted-foreground underline-offset-2 hover:underline"
        >
          <FiExternalLink aria-hidden className="size-3.5" /> Άνοιγμα καρτέλας για διόρθωση
        </Link>
      </div>
    </div>
  );
}
