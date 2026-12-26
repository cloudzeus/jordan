'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { FiBox, FiTool, FiZap, FiCornerDownRight, FiAlertTriangle } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { Term } from '@/components/admin/help/term';
import {
  PURCHASE_INTENTS, PURCHASE_INTENT_ACCOUNTING, PURCHASE_INTENT_HELP, PURCHASE_INTENT_LABEL,
  pickSeriesForIntent, type IntentPick, type IntentSeries, type PurchaseIntent,
} from '@/lib/ocr/purchase-intent';

/**
 * «ΤΙ ΕΙΝΑΙ ΑΥΤΟ ΤΟ ΠΑΡΑΣΤΑΤΙΚΟ;» — τρία κουμπιά αντί για λίστα 200 σειρών.
 *
 * ΓΙΑΤΙ. Ο χρήστης δεν ξέρει τη διαφορά ανάμεσα σε «Τιμολόγιο Αγοράς», «Τιμολόγιο Λήψης
 * Υπηρεσιών» και «Τιμολόγιο Δαπανών» ενότητας πιστωτών — και δεν χρειάζεται να μάθει. Ξέρει τι
 * αγόρασε. Η μετάφραση σε σειρά, πίνακα γραμμών και τύπο καρτέλας γίνεται από το καθαρό
 * `lib/ocr/purchase-intent.ts`, με αιτιολόγηση που φαίνεται πριν αποθηκευτεί τίποτα.
 *
 * Η λίστα σειρών ΜΕΝΕΙ από κάτω: για την εξαίρεση που δεν προβλέπει κανένας κανόνας.
 */
export function IntentPicker({
  series, disabled, onPick,
}: {
  series: IntentSeries[];
  disabled?: boolean;
  /** Αποθηκεύει τη σειρά («SOSOURCE:κωδικός») μαζί με το «γιατί». */
  onPick: (seriesKey: string, reason: string) => void;
}) {
  const [intent, setIntent] = React.useState<PurchaseIntent | null>(null);
  const [credit, setCredit] = React.useState(false);
  const [deliveryNote, setDeliveryNote] = React.useState(false);

  const pick: IntentPick | null = React.useMemo(
    () => (intent ? pickSeriesForIntent({ intent, credit, deliveryNote }, series) : null),
    [intent, credit, deliveryNote, series],
  );

  /** Μία θέση για «διάλεξε και αποθήκευσε»: τα κουμπιά και τα δύο checkbox περνούν από εδώ. */
  const apply = React.useCallback((next: { intent: PurchaseIntent | null; credit: boolean; deliveryNote: boolean }) => {
    setIntent(next.intent);
    setCredit(next.credit);
    setDeliveryNote(next.deliveryNote);
    const { intent: chosen, credit: isCredit, deliveryNote: withNote } = next;
    if (!chosen) return;
    const p = pickSeriesForIntent({ intent: chosen, credit: isCredit, deliveryNote: withNote }, series);
    if (!p) {
      toast.error('Δεν βρέθηκε σειρά για αυτή την επιλογή — διάλεξε σειρά από τη λίστα.');
      return;
    }
    onPick(`${p.series.sosource}:${p.series.code}`, p.reason);
  }, [series, onPick]);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex items-center gap-1 text-(length:--fs-11) font-semibold text-muted-foreground">
          Τι είναι αυτό το παραστατικό; <Term k="seira"><span className="sr-only">Τι είναι;</span></Term>
        </span>
        <div role="group" aria-label="Είδος αγοράς" className="inline-flex overflow-hidden rounded-md border border-input">
          {PURCHASE_INTENTS.map((k) => {
            const Icon = INTENT_ICON[k];
            return (
              <button
                key={k} type="button" disabled={disabled} aria-pressed={intent === k}
                onClick={() => apply({ intent: k, credit, deliveryNote })}
                title={`${PURCHASE_INTENT_HELP[k]} — ${PURCHASE_INTENT_ACCOUNTING[k]}`}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 border-r border-input px-3 text-(length:--fs-12) font-semibold',
                  'last:border-r-0 disabled:cursor-not-allowed disabled:opacity-60',
                  intent === k
                    ? 'bg-sisyphus-500 text-white'
                    : 'cursor-pointer bg-background text-foreground hover:bg-muted',
                )}
              >
                <Icon className="size-3.5" aria-hidden /> {PURCHASE_INTENT_LABEL[k]}
              </button>
            );
          })}
        </div>
        <label className={CHECK}>
          <input type="checkbox" checked={credit} disabled={disabled} className="size-3.5 accent-sisyphus-500"
            onChange={(e) => apply({ intent, credit: e.target.checked, deliveryNote })} />
          Πιστωτικό
        </label>
        <label className={cn(CHECK, intent === 'product' ? '' : 'opacity-50')}
          title="Το χαρτί είναι «Τιμολόγιο – Δελτίο Αποστολής»: το εμπόρευμα ήρθε μαζί του">
          <input type="checkbox" checked={deliveryNote} disabled={disabled || intent !== 'product'} className="size-3.5 accent-sisyphus-500"
            onChange={(e) => apply({ intent, credit, deliveryNote: e.target.checked })} />
          Με δελτίο αποστολής
        </label>
      </div>

      {/* ΤΟ ΑΠΟΤΕΛΕΣΜΑ ΚΑΙ ΤΟ ΓΙΑΤΙ — όχι μόνο τι επιλέχθηκε, αλλά με ποιο σκεπτικό. */}
      {intent && (
        pick ? (
          <p className="flex flex-wrap items-baseline gap-x-1.5 text-(length:--fs-11) leading-snug text-muted-foreground">
            <FiCornerDownRight className="size-3 self-center" aria-hidden />
            <span className="font-semibold text-foreground">
              {pick.series.abbrev ? `${pick.series.abbrev} · ` : ''}{pick.series.name}
            </span>
            <span>— {pick.reason}</span>
            <span>· {pick.linesLabel}</span>
            <span className="text-(length:--fs-11)">· {PURCHASE_INTENT_ACCOUNTING[intent]}</span>
          </p>
        ) : (
          <p className="flex items-baseline gap-1.5 text-(length:--fs-11) leading-snug text-amber-800 dark:text-amber-200">
            <FiAlertTriangle className="size-3 self-center" aria-hidden />
            Καμία ενεργή σειρά δεν ταιριάζει — διάλεξε σειρά από τη λίστα.
          </p>
        )
      )}
    </div>
  );
}

const INTENT_ICON: Record<PurchaseIntent, typeof FiBox> = { product: FiBox, service: FiTool, expense: FiZap };
const CHECK = 'inline-flex cursor-pointer items-center gap-1.5 text-(length:--fs-11) font-semibold text-muted-foreground';
