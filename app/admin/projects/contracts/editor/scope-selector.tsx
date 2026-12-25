'use client';

// «Τι πουλάμε» — τα 3 σενάρια (lib/install-recipes-core.ts → OFFER_SCOPES) ως επιλογέας ΜΕ σύγκριση:
// κάθε κάρτα δείχνει σε τι θα βγει η προσφορά αν διαλέξεις εκείνο το σενάριο, ώστε ο πωλητής να
// απαντά «με τοποθέτηση τόσο, μόνο το υλικό τόσο» χωρίς να αλλάξει τίποτα.
import * as React from 'react';
import { eur } from '@/lib/contracts/core';
import { OFFER_SCOPES, SCOPE_META, scopeExcluded, type OfferScope } from '@/lib/install-recipes-core';
import { cn } from '@/lib/utils';

export function ScopeSelector({ value, onChange, readOnly, totals, recalcing }: {
  value: OfferScope;
  onChange: (s: OfferScope) => void;
  readOnly: boolean;
  /** Καθαρή αξία των χώρων ανά σενάριο — `null` όσο δεν έχουν φορτωθεί συνταγές ή δεν υπάρχουν χώροι. */
  totals: Record<OfferScope, number> | null;
  recalcing: boolean;
}) {
  const excluded = scopeExcluded(value);
  const base = totals?.[value] ?? null;

  return (
    <div>
      <div className="grid gap-2 @3xl:grid-cols-3" role="radiogroup" aria-label="Τι πουλάμε">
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
                'flex cursor-pointer flex-col rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                on ? 'border-2 border-primary bg-primary/5 px-[0.6875rem] py-[0.4375rem]' : 'border-border hover:bg-muted/50',
                readOnly && 'cursor-default',
              )}
            >
              <span className="truncate text-(length:--fs-13) font-semibold">{m.label}</span>
              <span className="mt-0.5 line-clamp-2 min-h-[2.2em] text-(length:--fs-11) text-muted-foreground">{m.hint}</span>
              {net != null && (
                <span className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-(length:--fs-14) font-semibold tabular-nums">{eur(net)}</span>
                  {diff != null && diff !== 0 && (
                    <span className="text-(length:--fs-11) tabular-nums text-muted-foreground">
                      {diff > 0 ? '+' : '−'}{eur(Math.abs(diff))}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {(excluded.length > 0 || totals) && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-(length:--fs-11) text-muted-foreground" aria-live="polite">
          {excluded.length > 0 && <span className="text-amber-700">Στο έγγραφο: «Δεν περιλαμβάνονται {excluded.join(' και ')}»</span>}
          {totals && <span>Τα ποσά είναι των χώρων με συνταγή{recalcing ? ' · ενημέρωση…' : ''}</span>}
        </p>
      )}
    </div>
  );
}
