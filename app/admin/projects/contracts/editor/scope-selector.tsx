'use client';

// «Τι περιλαμβάνει η προσφορά» — τα 4 σενάρια (lib/install-recipes-core.ts → OFFER_SCOPES) ως
// επιλογέας ΜΕ σύγκριση: κάθε κάρτα δείχνει σε τι θα βγει η προσφορά αν διαλέξεις εκείνο το σενάριο,
// ώστε ο πωλητής να απαντά «με τοποθέτηση τόσο, μόνο υλικά τόσο» χωρίς να αλλάξει τίποτα.
import * as React from 'react';
import { FiCheck } from 'react-icons/fi';
import { eur } from '@/lib/contracts/core';
import { OFFER_SCOPES, SCOPE_META, scopeExcluded, scopeInclude, type OfferScope } from '@/lib/install-recipes-core';
import { cn } from '@/lib/utils';

const SWITCHES = [
  { key: 'material', label: 'Κύριο υλικό' },
  { key: 'accessories', label: 'Υλικά εγκατάστασης' },
  { key: 'labor', label: 'Εργασία τοποθέτησης' },
] as const;

export function ScopeSelector({ value, onChange, readOnly, totals, recalcing }: {
  value: OfferScope;
  onChange: (s: OfferScope) => void;
  readOnly: boolean;
  /** Καθαρή αξία των χώρων ανά σενάριο — `null` όσο δεν έχουν φορτωθεί συνταγές ή δεν υπάρχουν χώροι. */
  totals: Record<OfferScope, number> | null;
  recalcing: boolean;
}) {
  const inc = scopeInclude(value);
  const excluded = scopeExcluded(value);
  const base = totals?.[value] ?? null;

  return (
    <div className="mb-3">
      <div className="grid gap-1.5 @2xl:grid-cols-4" role="radiogroup" aria-label="Τι περιλαμβάνει η προσφορά">
        {OFFER_SCOPES.map((k) => {
          const m = SCOPE_META[k];
          const on = k === value;
          const net = totals?.[k] ?? null;
          const diff = net != null && base != null && !on ? net - base : null;
          return (
            <button
              key={k} type="button" role="radio" aria-checked={on} disabled={readOnly}
              onClick={() => !on && onChange(k)}
              className={cn(
                'flex cursor-pointer flex-col gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                on ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50',
                readOnly && 'cursor-default',
              )}
            >
              <span className="flex items-center gap-1.5">
                <span className={cn('inline-flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-(length:--fs-11)',
                  on ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{m.n}</span>
                <span className="min-w-0 flex-1 truncate text-(length:--fs-12) font-medium">{m.label}</span>
              </span>
              <span className="line-clamp-2 text-(length:--fs-11) text-muted-foreground">{m.hint}</span>
              {net != null && (
                <span className="flex items-baseline gap-1.5">
                  <span className="text-(length:--fs-12) font-semibold tabular-nums">{eur(net)}</span>
                  {diff != null && diff !== 0 && (
                    <span className={cn('text-(length:--fs-11) tabular-nums', diff < 0 ? 'text-muted-foreground' : 'text-emerald-700')}>
                      {diff > 0 ? '+' : '−'}{eur(Math.abs(diff))}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-(length:--fs-11) text-muted-foreground" aria-live="polite">
        {SWITCHES.map((sw) => (
          <span key={sw.key} className={cn('inline-flex items-center gap-1', inc[sw.key] ? 'text-foreground' : 'line-through')}>
            <FiCheck className={cn('size-3', !inc[sw.key] && 'invisible')} aria-hidden />
            {sw.label}
          </span>
        ))}
        {excluded.length > 0 && <span className="text-amber-700">Στο έγγραφο: «Δεν περιλαμβάνονται {excluded.join(' και ')}»</span>}
        {totals && <span>· τα ποσά είναι των χώρων με συνταγή{recalcing ? ' · ενημέρωση…' : ''}</span>}
      </p>
    </div>
  );
}
