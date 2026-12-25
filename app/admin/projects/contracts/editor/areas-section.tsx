'use client';

// «Η δουλειά» — χώροι εφαρμογής και εργασίες σε ΕΝΑΝ ανοιχτό πίνακα. Ο χώρος (αυλή, πισίνα, σαλόνι)
// είναι υπο-έργο: δικά του υλικά, δικό του συνεργείο, δικό του κόστος. Μέσα του κάθε δουλειά είναι
// απομονωμένη εργασία. Κάθε εργασία σε μία γραμμή με υλικό, χρόνο, συνεργείο και ποσό· κλικ την ανοίγει.

import * as React from 'react';
import { FiAlertTriangle, FiCloud, FiMapPin, FiPlus, FiTrash2 } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { eur } from '@/lib/contracts/core';
import { AREA_KIND_LABEL, guessAreaKind, type AreaKind } from '@/lib/contracts/areas-core';

export type EditorArea = { key: string; name: string; kind: AreaKind; floorM2: number; wallsM2: number; roomId: string | null };

export type AreaWork = {
  key: string; name: string; areaKey: string | null; partyName: string | null;
  net: number; lineCount: number; weatherDependent: boolean; materialLabel: string | null;
  /** Πότε θέλουμε να γίνει, έτοιμο για εμφάνιση — `null` όσο δεν έχει οριστεί. */
  when: string | null;
  /** Πόσα προβλήματα βρήκε ο έλεγχος της εργασίας (λείπει κόλλα, πολλή κόλλα…). */
  problems: number;
};

const KIND_TONE: Record<AreaKind, string> = {
  OUTDOOR: 'bg-amber-100 text-amber-900 ring-amber-200',
  INDOOR: 'bg-slate-100 text-slate-700 ring-slate-200',
  WET: 'bg-sky-100 text-sky-900 ring-sky-200',
};

const m2 = (n: number) => `${n.toLocaleString('el-GR', { maximumFractionDigits: 1 })} m²`;
const field = 'h-7 text-(length:--fs-12)';
/** Μία γραμμή πίνακα: χώρος/εργασία · υλικό · πότε · ποιος · ποσό · ενέργειες. */
const ROW = 'grid items-center gap-2 grid-cols-[minmax(0,1fr)_5.5rem_1.75rem] @3xl:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_6rem_minmax(0,9rem)_5.5rem_1.75rem]';
const HIDE = 'hidden @3xl:block';

/** Αριθμητικό πεδίο που κρατά το κείμενο όσο γράφεις («12,» «0.5»). */
function M2Input({ value, onValue, id, label, short, disabled }: { value: number; onValue: (n: number) => void; id: string; label: string; short: string; disabled?: boolean }) {
  const [text, setText] = React.useState(() => (value ? String(value).replace('.', ',') : ''));
  return (
    <Input
      id={id} inputMode="decimal" value={text} disabled={disabled} placeholder={short} aria-label={label} title={label}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value.replace(',', '.'));
        onValue(Number.isFinite(n) && n >= 0 ? n : 0);
      }}
      onBlur={() => setText(value ? String(value).replace('.', ',') : '')}
      className={cn(field, 'w-[4.5rem] tabular-nums')}
    />
  );
}

export function AreasSection({
  areas, works, readOnly, onPatch, onAdd, onRemove, onAddWork, onRemoveWork, onOpenWork, onImportPlan, planLabel,
}: {
  areas: EditorArea[];
  works: AreaWork[];
  readOnly?: boolean;
  onPatch: (key: string, patch: Partial<EditorArea>) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
  onAddWork: (areaKey: string) => void;
  onRemoveWork: (key: string) => void;
  onOpenWork: (key: string) => void;
  onImportPlan?: () => void;
  planLabel?: string | null;
}) {
  const orphans = works.filter((w) => !w.areaKey || !areas.some((a) => a.key === w.areaKey));

  const workRow = (w: AreaWork) => (
    <li key={w.key} className={cn(ROW, 'border-t border-border px-3 py-1 hover:bg-muted/40')}>
      <button type="button" onClick={() => onOpenWork(w.key)} className="flex min-w-0 cursor-pointer items-center gap-1.5 pl-3 text-left">
        <span className="min-w-0 truncate text-(length:--fs-12)">{w.name || 'Εργασία χωρίς όνομα'}</span>
        {w.weatherDependent && <FiCloud className="size-3 shrink-0 text-sky-600" aria-hidden title="Θέλει καλό καιρό" />}
        {w.problems > 0 && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1 text-(length:--fs-10) font-semibold text-amber-900">
            <FiAlertTriangle className="size-2.5" aria-hidden />{w.problems}
          </span>
        )}
      </button>
      <span className={cn(HIDE, 'truncate text-(length:--fs-11) text-muted-foreground')} title={w.materialLabel ?? undefined}>
        {w.materialLabel ?? <span className="text-amber-700">Λείπει υλικό</span>}
      </span>
      <span className={cn(HIDE, 'text-(length:--fs-11) tabular-nums text-muted-foreground')}>{w.when ?? '—'}</span>
      <span className={cn(HIDE, 'truncate text-(length:--fs-11) text-muted-foreground')} title={w.partyName ?? undefined}>{w.partyName ?? 'Εμείς'}</span>
      <span className="text-right text-(length:--fs-12) tabular-nums">{eur(w.net)}</span>
      {!readOnly ? (
        <button type="button" onClick={() => onRemoveWork(w.key)} aria-label={`Αφαίρεση εργασίας «${w.name || 'χωρίς όνομα'}»`}
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
          <FiTrash2 className="size-3.5" aria-hidden />
        </button>
      ) : <span />}
    </li>
  );

  return (
    <div className="@container">
      {areas.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border py-6 text-center text-(length:--fs-12) text-muted-foreground">
          Κάθε προσφορά αρχίζει από τους χώρους: η αυλή, η πισίνα, το σαλόνι. Πάτησε «Χώρος».
        </p>
      ) : (
        <div className="rounded-lg border border-border">
          <div className={cn(ROW, 'px-3 py-1 text-(length:--fs-11) text-muted-foreground')} aria-hidden>
            <span>Χώρος / εργασία</span><span className={HIDE}>Υλικό</span><span className={HIDE}>Πότε</span>
            <span className={HIDE}>Ποιος το κάνει</span><span className="text-right">Ποσό</span><span />
          </div>
          <ul>
            {areas.map((a) => {
              const ws = works.filter((w) => w.areaKey === a.key);
              const net = ws.reduce((t, w) => t + w.net, 0);
              return (
                <React.Fragment key={a.key}>
                  <li className="flex flex-wrap items-center gap-1.5 border-t border-border bg-muted/40 px-3 py-1.5">
                    <Input
                      id={`${a.key}-name`} value={a.name} disabled={readOnly} maxLength={200} placeholder="π.χ. Αυλή, Πισίνα, Σαλόνι"
                      aria-label="Όνομα χώρου"
                      onChange={(e) => {
                        const name = e.target.value;
                        // Το είδος προτείνεται από το όνομα όσο ο χρήστης δεν το έχει αλλάξει ο ίδιος.
                        const auto = a.kind === guessAreaKind(a.name);
                        onPatch(a.key, auto ? { name, kind: guessAreaKind(name) } : { name });
                      }}
                      className={cn(field, 'min-w-36 flex-1 font-semibold')}
                    />
                    <select
                      id={`${a.key}-kind`} value={a.kind} disabled={readOnly} aria-label="Είδος χώρου"
                      onChange={(e) => onPatch(a.key, { kind: e.target.value as AreaKind })}
                      className="h-7 rounded-md border border-input bg-background px-2 text-(length:--fs-11) disabled:opacity-60"
                    >
                      {(['OUTDOOR', 'INDOOR', 'WET'] as const).map((k) => <option key={k} value={k}>{AREA_KIND_LABEL[k]}</option>)}
                    </select>
                    <M2Input id={`${a.key}-floor`} label="Δάπεδο m²" short="Δάπεδο" value={a.floorM2} onValue={(n) => onPatch(a.key, { floorM2: n })} disabled={readOnly} />
                    <M2Input id={`${a.key}-walls`} label="Τοίχοι m²" short="Τοίχοι" value={a.wallsM2} onValue={(n) => onPatch(a.key, { wallsM2: n })} disabled={readOnly} />
                    <span className={cn('rounded-full px-2 py-0.5 text-(length:--fs-10) font-semibold ring-1 ring-inset', KIND_TONE[a.kind])}>{m2(a.floorM2 + a.wallsM2)}</span>
                    <span className="ml-auto text-(length:--fs-12) font-semibold tabular-nums">{eur(net)}</span>
                    {!readOnly && (
                      <button type="button" onClick={() => onRemove(a.key)} aria-label={`Αφαίρεση χώρου «${a.name || 'χωρίς όνομα'}»`}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                        <FiTrash2 className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </li>
                  {ws.map(workRow)}
                  {!readOnly && (
                    <li className="border-t border-border px-3 py-0.5">
                      <Button type="button" size="sm" variant="ghost" className="h-6 gap-1.5 pl-3 text-(length:--fs-11) text-muted-foreground" onClick={() => onAddWork(a.key)}>
                        <FiPlus className="size-3" aria-hidden />Εργασία σε αυτόν τον χώρο
                      </Button>
                    </li>
                  )}
                </React.Fragment>
              );
            })}
          </ul>
        </div>
      )}

      {!readOnly && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={onAdd}>
            <FiPlus className="size-3.5" aria-hidden />Χώρος
          </Button>
          {onImportPlan && (
            <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={onImportPlan}>
              <FiMapPin className="size-3.5" aria-hidden />{planLabel ? 'Από την κάτοψη…' : 'Από κάτοψη…'}
            </Button>
          )}
          <span className="text-(length:--fs-11) text-muted-foreground">Χωρίς κάτοψη: γράψε όνομα και τετραγωνικά — αρκεί.</span>
        </div>
      )}

      {orphans.length > 0 && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
          <p className="text-(length:--fs-12) font-medium text-amber-900">
            {orphans.length} εργασί{orphans.length === 1 ? 'α' : 'ες'} χωρίς χώρο
          </p>
          <ul className="mt-1 divide-y divide-amber-200/70">
            {orphans.map((w) => (
              <li key={w.key} className="flex items-center gap-2 py-1">
                <button type="button" onClick={() => onOpenWork(w.key)} className="min-w-0 flex-1 cursor-pointer truncate text-left text-(length:--fs-12) hover:underline">
                  {w.name || 'Εργασία χωρίς όνομα'}
                </button>
                <span className="shrink-0 text-(length:--fs-12) tabular-nums">{eur(w.net)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-(length:--fs-11) text-amber-900/80">Άνοιξε την εργασία και διάλεξε χώρο, ώστε να ξέρει το συνεργείο πού δουλεύει.</p>
        </div>
      )}
    </div>
  );
}
