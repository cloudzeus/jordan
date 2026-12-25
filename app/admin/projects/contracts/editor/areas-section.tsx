'use client';

// Βήμα 2 — Χώροι εφαρμογής και εργασίες. Ο χώρος (αυλή, πισίνα, σαλόνι) είναι υπο-έργο: δικά του
// υλικά, δικό του συνεργείο, δικό του κόστος. Μέσα του κάθε δουλειά είναι απομονωμένη εργασία.
// Εδώ φαίνεται η ΔΟΜΗ· τα υλικά και οι λεπτομέρειες κάθε εργασίας ανοίγουν στο βήμα 3.

import * as React from 'react';
import { FiAlertTriangle, FiChevronRight, FiCloud, FiMapPin, FiPlus, FiTrash2, FiUsers } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { eur } from '@/lib/contracts/core';
import { AREA_KIND_LABEL, guessAreaKind, type AreaKind } from '@/lib/contracts/areas-core';

export type EditorArea = { key: string; name: string; kind: AreaKind; floorM2: number; wallsM2: number; roomId: string | null };

export type AreaWork = {
  key: string; name: string; areaKey: string | null; partyName: string | null;
  net: number; lineCount: number; weatherDependent: boolean; materialLabel: string | null;
  /** Πόσα προβλήματα βρήκε ο έλεγχος της εργασίας (λείπει κόλλα, πολλή κόλλα…). */
  problems: number;
  /** Έχει σταλεί αίτημα σε συνεργείο για αυτή την εργασία; Τότε το σβήσιμο θέλει επιβεβαίωση. */
  hasSentRfp: boolean;
};

const KIND_TONE: Record<AreaKind, string> = {
  OUTDOOR: 'bg-amber-100 text-amber-900 ring-amber-200',
  INDOOR: 'bg-slate-100 text-slate-700 ring-slate-200',
  WET: 'bg-sky-100 text-sky-900 ring-sky-200',
};

const m2 = (n: number) => `${n.toLocaleString('el-GR', { maximumFractionDigits: 1 })} m²`;
const field = 'h-8 text-(length:--fs-12)';

/** Αριθμητικό πεδίο που κρατά το κείμενο όσο γράφεις («12,» «0.5»). */
function M2Input({ value, onValue, id, label, disabled }: { value: number; onValue: (n: number) => void; id: string; label: string; disabled?: boolean }) {
  const [text, setText] = React.useState(() => (value ? String(value).replace('.', ',') : ''));
  return (
    <div>
      <Label htmlFor={id} className="mb-0.5 block text-(length:--fs-11) text-muted-foreground">{label}</Label>
      <Input
        id={id} inputMode="decimal" value={text} disabled={disabled} placeholder="0"
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(',', '.'));
          onValue(Number.isFinite(n) && n >= 0 ? n : 0);
        }}
        onBlur={() => setText(value ? String(value).replace('.', ',') : '')}
        className={cn(field, 'tabular-nums')}
      />
    </div>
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

  return (
    <div className="space-y-2">
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onAdd}>
            <FiPlus className="size-3.5" aria-hidden />Χώρος
          </Button>
          {onImportPlan && (
            <Button type="button" size="sm" variant="ghost" className="gap-1.5 text-(length:--fs-12)" onClick={onImportPlan}>
              <FiMapPin className="size-3.5" aria-hidden />{planLabel ? 'Από την κάτοψη…' : 'Από κάτοψη…'}
            </Button>
          )}
          <span className="text-(length:--fs-11) text-muted-foreground">Χωρίς κάτοψη: γράψε όνομα και τετραγωνικά — αρκεί.</span>
        </div>
      )}

      {areas.length === 0 && (
        <p className="rounded-lg border border-dashed border-border py-6 text-center text-(length:--fs-12) text-muted-foreground">
          Κάθε προσφορά αρχίζει από τους χώρους: η αυλή, η πισίνα, το σαλόνι. Πάτησε «Χώρος».
        </p>
      )}

      <ul className="space-y-2">
        {areas.map((a) => {
          const ws = works.filter((w) => w.areaKey === a.key);
          const net = ws.reduce((t, w) => t + w.net, 0);
          const total = a.floorM2 + a.wallsM2;
          return (
            <li key={a.key} className="rounded-lg border border-border">
              <div className="flex flex-wrap items-end gap-2 border-b border-border bg-muted/30 px-3 py-2">
                <div className="min-w-40 flex-1">
                  <Label htmlFor={`${a.key}-name`} className="mb-0.5 block text-(length:--fs-11) text-muted-foreground">Χώρος *</Label>
                  <Input
                    id={`${a.key}-name`} value={a.name} disabled={readOnly} maxLength={200} placeholder="π.χ. Αυλή, Πισίνα, Σαλόνι"
                    onChange={(e) => {
                      const name = e.target.value;
                      // Το είδος προτείνεται από το όνομα όσο ο χρήστης δεν το έχει αλλάξει ο ίδιος.
                      const auto = a.kind === guessAreaKind(a.name);
                      onPatch(a.key, auto ? { name, kind: guessAreaKind(name) } : { name });
                    }}
                    className={field}
                  />
                </div>
                <div>
                  <Label htmlFor={`${a.key}-kind`} className="mb-0.5 block text-(length:--fs-11) text-muted-foreground">Είδος</Label>
                  <select
                    id={`${a.key}-kind`} value={a.kind} disabled={readOnly}
                    onChange={(e) => onPatch(a.key, { kind: e.target.value as AreaKind })}
                    className="h-8 rounded-md border border-input bg-background px-2 text-(length:--fs-12) disabled:opacity-60"
                  >
                    {(['OUTDOOR', 'INDOOR', 'WET'] as const).map((k) => <option key={k} value={k}>{AREA_KIND_LABEL[k]}</option>)}
                  </select>
                </div>
                <div className="w-20"><M2Input id={`${a.key}-floor`} label="Δάπεδο m²" value={a.floorM2} onValue={(n) => onPatch(a.key, { floorM2: n })} disabled={readOnly} /></div>
                <div className="w-20"><M2Input id={`${a.key}-walls`} label="Τοίχοι m²" value={a.wallsM2} onValue={(n) => onPatch(a.key, { wallsM2: n })} disabled={readOnly} /></div>
                <div className="flex items-center gap-2">
                  <span className={cn('rounded-full px-2 py-0.5 text-(length:--fs-11) font-semibold ring-1 ring-inset', KIND_TONE[a.kind])}>{m2(total)}</span>
                  <span className="text-(length:--fs-13) font-semibold tabular-nums">{eur(net)}</span>
                  {!readOnly && (
                    <button
                      type="button" onClick={() => onRemove(a.key)} aria-label={`Αφαίρεση χώρου «${a.name || 'χωρίς όνομα'}»`}
                      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <FiTrash2 className="size-3.5" aria-hidden />
                    </button>
                  )}
                </div>
              </div>

              <ul className="divide-y divide-border">
                {ws.map((w) => (
                  <li key={w.key} className="flex items-center gap-2 px-3 py-1.5">
                    <button
                      type="button" onClick={() => onOpenWork(w.key)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    >
                      <FiChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-(length:--fs-12) font-medium">{w.name || 'Εργασία χωρίς όνομα'}</span>
                        <span className="block truncate text-(length:--fs-11) text-muted-foreground">
                          {w.materialLabel ?? 'Χωρίς υλικό'} · {w.lineCount} γραμμ{w.lineCount === 1 ? 'ή' : 'ές'}
                          {w.partyName ? ` · ${w.partyName}` : ''}
                        </span>
                      </span>
                    </button>
                    {w.weatherDependent && <FiCloud className="size-3.5 shrink-0 text-sky-600" aria-hidden title="Θέλει καλό καιρό" />}
                    {w.problems > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-(length:--fs-11) font-semibold text-amber-900 ring-1 ring-inset ring-amber-200">
                        <FiAlertTriangle className="size-3" aria-hidden />{w.problems}
                      </span>
                    )}
                    {w.partyName && <FiUsers className="size-3.5 shrink-0 text-muted-foreground" aria-hidden title={w.partyName} />}
                    <span className="shrink-0 text-(length:--fs-12) tabular-nums">{eur(w.net)}</span>
                    {!readOnly && (
                      <button
                        type="button" onClick={() => onRemoveWork(w.key)} aria-label={`Αφαίρεση εργασίας «${w.name || 'χωρίς όνομα'}»`}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <FiTrash2 className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              {!readOnly && (
                <div className="px-3 py-1.5">
                  <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={() => onAddWork(a.key)}>
                    <FiPlus className="size-3.5" aria-hidden />Εργασία σε αυτόν τον χώρο
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {orphans.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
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
          <p className="mt-1 text-(length:--fs-11) text-amber-900/80">Άνοιξε την εργασία και διάλεξε χώρο, αλλιώς δεν μπαίνει στο χρονοδιάγραμμα.</p>
        </div>
      )}
    </div>
  );
}
