import 'server-only';
import { softoneCall } from '@/lib/softone';
import { postableLines, type ReconcileLine } from './reconcile-core';

/**
 * Καταχώρηση φυσικής απογραφής στο SoftOne.
 *
 * ΤΟ ΑΝΤΙΚΕΙΜΕΝΟ ΤΟ ΕΙΠΕ ΤΟ ΙΔΙΟ ΤΟ ERP, δεν το μαντέψαμε: `getObjects` δίνει
 * `ITENATDOC` = EditMaster «Παραστατικά φυσικής απογραφής», με κεφαλή `ITEDOC` (FINDOC) και
 * γραμμές `ITELINES` (MTRLINES). Υποχρεωτικά στη γραμμή: `MTRL`, `WHOUSE`, `QTY1`.
 *
 * ΣΤΕΛΝΟΥΜΕ ΤΗ ΜΕΤΡΗΜΕΝΗ ΠΟΣΟΤΗΤΑ, ΟΧΙ ΤΗ ΔΙΑΦΟΡΑ. Έτσι είναι καταχωρημένα και τα τρία
 * ΚΦΑΠ της 31/12/2025 που υπάρχουν ήδη στην εγκατάσταση (σειρά 3000, `QTY1` = το ευρεθέν): το
 * SoftOne βγάζει μόνο του τη διαφορά. Ακολουθούμε την πρακτική που ήδη τρέχει, δεν φτιάχνουμε άλλη.
 *
 * ΕΝΑ ΠΑΡΑΣΤΑΤΙΚΟ ΑΝΑ ΑΠΟΘΗΚΗ: έτσι είναι φτιαγμένα και τα υπάρχοντα, και μια αποθήκη που
 * απέτυχε δεν παρασύρει τις υπόλοιπες.
 *
 * `success: true` ΔΕΝ ΣΗΜΑΙΝΕΙ ΚΑΤΑΧΩΡΗΘΗΚΕ — κανόνας της εγκατάστασης, πληρωμένος με εμπειρία.
 * Μετά από κάθε εγγραφή ξαναδιαβάζουμε το παραστατικό και μετράμε τις γραμμές του.
 */

/** «Καταχώρηση Φυσικής Απογραφής», sosource 1151 — η σειρά που χρησιμοποιεί ήδη η εγκατάσταση. */
export const STOCKTAKE_SERIES = 3000;
const OBJECT = 'ITENATDOC';

export interface StocktakePostInput {
  /** Ημερομηνία παραστατικού, `YYYY-MM-DD`. Η ημέρα της καταμέτρησης, όχι η σημερινή. */
  trnDate: string;
  comments?: string;
  series?: number;
}

export interface StocktakePostDoc {
  whouseId: string;
  whouseName: string;
  lines: number;
  findoc: number | null;
  ok: boolean;
  /** Τι βρήκε η επανανάγνωση — `null` όταν δεν προλάβαμε να διαβάσουμε. */
  verifiedLines: number | null;
  error: string | null;
}

export interface StocktakePostResult {
  docs: StocktakePostDoc[];
  posted: number;
  failed: number;
  skipped: number;
}

export class StocktakePostError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'StocktakePostError';
  }
}

type S1 = { success?: boolean; error?: string; errorcode?: number; id?: number | string; KEY?: number | string };

/** Το FINDOC που γύρισε το setData, όπου κι αν το έβαλε. */
function newKey(res: S1): number | null {
  const raw = res.id ?? res.KEY;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Γράφει τα παραστατικά. Ο καλών έχει ΗΔΗ πάρει τη ρητή έγκριση του χρήστη — αυτή η συνάρτηση
 * δεν ρωτάει κανέναν, κινεί απόθεμα, και δεν πρέπει να κληθεί από αυτόματη εργασία.
 */
export async function postStocktake(
  lines: ReconcileLine[],
  input: StocktakePostInput,
): Promise<StocktakePostResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.trnDate)) {
    throw new StocktakePostError('bad_date', 'Η ημερομηνία πρέπει να είναι της μορφής ΕΕΕΕ-ΜΜ-ΗΗ.');
  }
  const postable = postableLines(lines);
  if (!postable.length) {
    throw new StocktakePostError('nothing_to_post',
      'Δεν υπάρχει καμία μετρημένη γραμμή για καταχώρηση.');
  }

  const series = input.series ?? STOCKTAKE_SERIES;
  const byWhouse = new Map<string, ReconcileLine[]>();
  for (const l of postable) {
    const key = l.whouseId as string;
    const cur = byWhouse.get(key);
    if (cur) cur.push(l);
    else byWhouse.set(key, [l]);
  }

  const docs: StocktakePostDoc[] = [];
  for (const [whouseId, group] of byWhouse) {
    const doc: StocktakePostDoc = {
      whouseId,
      whouseName: group[0].whouseName,
      lines: group.length,
      findoc: null,
      ok: false,
      verifiedLines: null,
      error: null,
    };
    docs.push(doc);

    try {
      const res = await softoneCall<S1>('setData', {
        OBJECT,
        data: {
          ITEDOC: [{
            SERIES: series,
            TRNDATE: input.trnDate,
            COMMENTS: (input.comments ?? `Φυσική απογραφή ${input.trnDate}`).slice(0, 250),
          }],
          ITELINES: group.map((l) => ({ MTRL: l.mtrl, WHOUSE: Number(l.whouseId), QTY1: l.counted })),
        },
      });

      if (!res.success) {
        doc.error = res.error || `Το SoftOne απέρριψε την εγγραφή (κωδικός ${res.errorcode ?? '—'}).`;
        continue;
      }

      doc.findoc = newKey(res);
      if (doc.findoc == null) {
        doc.error = 'Το SoftOne δεν επέστρεψε αριθμό παραστατικού — δεν μπορούμε να επιβεβαιώσουμε ότι γράφτηκε.';
        continue;
      }

      // Διάβασε πίσω: `success: true` δεν φτάνει.
      const back = await softoneCall<S1 & { data?: Record<string, unknown[]> }>('getData', {
        OBJECT, KEY: String(doc.findoc), LOCATEINFO: 'ITEDOC:FINDOC;ITELINES:MTRL,WHOUSE,QTY1',
      });
      const got = Array.isArray(back.data?.ITELINES) ? back.data.ITELINES.length : null;
      doc.verifiedLines = got;
      if (got == null) {
        doc.error = `Γράφτηκε το παραστατικό ${doc.findoc}, αλλά η επανανάγνωση δεν επέστρεψε γραμμές — ελέγξτε το στο SoftOne.`;
      } else if (got !== group.length) {
        doc.error = `Το παραστατικό ${doc.findoc} κρατά ${got} γραμμές αντί για ${group.length} — ελέγξτε το στο SoftOne.`;
      } else {
        doc.ok = true;
      }
    } catch (e) {
      doc.error = e instanceof Error ? e.message : String(e);
    }
  }

  return {
    docs,
    posted: docs.filter((d) => d.ok).length,
    failed: docs.filter((d) => !d.ok).length,
    skipped: lines.length - postable.length,
  };
}
