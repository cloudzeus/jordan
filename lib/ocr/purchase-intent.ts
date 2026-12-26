// lib/ocr/purchase-intent.ts — ΚΑΘΑΡΟ (χωρίς prisma / δίκτυο / server-only).
//
// «Ο χρήστης διαλέγει ΠΡΟΪΟΝ / ΥΠΗΡΕΣΙΑ / ΕΞΟΔΟ — εμείς βρίσκουμε τη σειρά.»
//
// ΓΙΑΤΙ ΥΠΑΡΧΕΙ. Ο επιλογέας «Είδος παραστατικού στο SoftOne» έδειχνε 200+ σειρές από κάθε ενότητα
// που έχει ενεργοποιηθεί. Ο χρήστης δεν ξέρει — και δεν πρέπει να ξέρει — τη διαφορά ανάμεσα σε
// «Τιμολόγιο Αγοράς», «Τιμολόγιο Λήψης Υπηρεσιών» και «Τιμολόγιο Δαπανών» ενότητας πιστωτών.
// Ξέρει όμως πάντα ΤΙ ΑΓΟΡΑΣΕ. Αυτό το αρχείο κάνει τη μετάφραση, με αιτιολόγηση που διαβάζεται.
//
// ΤΡΕΙΣ ΠΗΓΕΣ ΚΡΙΣΗΣ, με αυτή τη σειρά:
//   1. Η ΟΙΚΟΓΕΝΕΙΑ της σειράς, από το ΚΟΙΝΟ λεξικό (`seriesFamily` του `doc-type-classify.ts`) —
//      το ίδιο που διαβάζει τον τυπωμένο τύπο του εντύπου. Όχι δεύτερο λεξικό.
//   2. Η ΕΝΟΤΗΤΑ: σειρά όπου δεν καταχωρείται εισερχόμενο (πωλήσεις, εισπράξεις, τράπεζες) δεν
//      προτείνεται ποτέ — ίδιο φίλτρο με τον αυτόματο ταξινομητή (`objectsForSosource`).
//   3. Η ΠΡΑΓΜΑΤΙΚΗ ΧΡΗΣΗ: πόσα παραστατικά κρατά ήδη η σειρά στον καθρέφτη. Είναι το ισχυρότερο
//      σήμα που έχουμε για το ΤΙ ΚΑΝΕΙ ΟΝΤΩΣ η εγκατάσταση, και αυτό που εμπόδισε τη λάθος
//      πρόταση «Τιμολόγιο Δαπανών» σε ενότητα πιστωτών όπου η εταιρία δεν έχει ούτε μία καρτέλα.
//
// ΔΕΝ μαντεύει: αν καμία σειρά δεν ταιριάζει στην πρόθεση, επιστρέφει `null` και ο χρήστης
// διαλέγει χειροκίνητα. Μια λάθος σειρά είναι λάθος εγγραφή στο ERP, όχι ενόχληση.
import { seriesFamily, type Family } from './doc-type-classify';
import {
  OBJECTS_FOR_SOSOURCE, TRADER_KIND_FOR_OBJECT, TRADER_KIND_TEXT, defaultPostingTarget,
  objectsForSosource, type PostLineTable,
} from './posting-target';

/** Τι αγόρασε η εταιρία — η ΜΟΝΗ ερώτηση που απαντά ο χρήστης. */
export type PurchaseIntent = 'product' | 'service' | 'expense';
export const PURCHASE_INTENTS: readonly PurchaseIntent[] = ['product', 'service', 'expense'];

export const PURCHASE_INTENT_LABEL: Record<PurchaseIntent, string> = {
  product: 'Προϊόν',
  service: 'Υπηρεσία',
  expense: 'Έξοδο',
};

/** Παραδείγματα με λέξεις του χρήστη, όχι του λογιστή — αυτά διαβάζει κάτω από το κουμπί. */
export const PURCHASE_INTENT_HELP: Record<PurchaseIntent, string> = {
  product: 'Υλικό, εμπόρευμα, ό,τι μπαίνει σε αποθήκη ή σε εγκατάσταση',
  service: 'Υπεργολάβος, συνεργείο, μεταφορικά, λογιστής, αμοιβή τρίτου',
  expense: 'ΔΕΗ, ΕΥΔΑΠ, τηλέφωνο, καύσιμα, ενοίκιο, αναλώσιμα γραφείου',
};

/** Το «γιατί» με όρους λογιστικού σχεδίου — για τον λογιστή που θα ελέγξει τη δουλειά. */
export const PURCHASE_INTENT_ACCOUNTING: Record<PurchaseIntent, string> = {
  product: 'ΕΛΠ 20 Εμπορεύματα / 24-25 Υλικά — κινεί απόθεμα και κόστος κτήσης',
  service: 'ΕΛΠ 61 / 64.01 Αμοιβές & έξοδα τρίτων — δεν κινεί απόθεμα',
  expense: 'ΕΛΠ 62 / 64 Παροχές τρίτων, φόροι-τέλη, διάφορα έξοδα',
};

/** Η σειρά όπως τη βλέπει ο μηχανισμός — ό,τι ήδη περνά η οθόνη στον επιλογέα, συν το πλήθος. */
export interface IntentSeries {
  code: string;
  abbrev: string | null;
  name: string;
  sosource: number;
  /** `false` = ανενεργή σειρά που φαίνεται μόνο επειδή κάποιο παραστατικό τη δείχνει ήδη. */
  enabled: boolean;
  /** Πόσα παραστατικά κρατά ήδη στον καθρέφτη `SoftoneFindoc`. */
  used?: number;
}

export interface IntentPick {
  series: IntentSeries;
  /** Ελληνική αιτιολόγηση, μία γραμμή. */
  reason: string;
  /** «Τιμολόγιο Αγοράς» — πώς λέγεται η οικογένεια στον χρήστη. */
  familyLabel: string;
  /** Ο τύπος καρτέλας που θα ζητήσει η κεφαλίδα («προμηθευτής»). */
  traderLabel: string;
  /** Πού πάνε οι ΓΡΑΜΜΕΣ («σε είδη αποθήκης», «σε λογαριασμούς του ΕΛΠ»). */
  linesLabel: string;
  /** Οι επόμενες καλύτερες, για την εξαίρεση. */
  alternatives: IntentSeries[];
}

/**
 * Πόσο ταιριάζει κάθε οικογένεια σειράς σε κάθε πρόθεση. Ό,τι ΛΕΙΠΕΙ από έναν κάδο δεν
 * προτείνεται καθόλου: το «Δελτίο Παραλαβής», η «Παραγγελία σε προμηθευτή» και η «Προσφορά»
 * δεν είναι παραστατικά καταχώρισης δαπάνης, όσο συχνά κι αν χρησιμοποιούνται.
 *
 *  • `goods`   Προϊόν χωρίς δελτίο → Τιμολόγιο· με δελτίο → Τιμολόγιο–Δελτίο Αποστολής.
 *  • `service` Υπηρεσία → Τιμολόγιο Λήψης Υπηρεσιών· η απόδειξη παροχής είναι δεύτερη επιλογή.
 *  • `expense` Δαπάνη → ίδιο παραστατικό με την υπηρεσία· ο «Λογαριασμός» (ΔΕΗ/ΕΥΔΑΠ) ισότιμος.
 *  • `credit`  Πιστωτικό → ΜΟΝΟ πιστωτική σειρά, ό,τι κι αν αγοράστηκε.
 */
const FAMILY_FIT: Record<Bucket, Partial<Record<Family, number>>> = {
  goods: { TIM: 1, TDA: 0.75 },
  goodsDelivery: { TDA: 1, TIM: 0.7 },
  service: { TPY: 1, APY: 0.6, LOG: 0.5, TIM: 0.45 },
  expense: { TPY: 0.9, LOG: 0.85, APY: 0.6, ALP: 0.5, TIM: 0.4 },
  credit: { PT: 1 },
};
type Bucket = 'goods' | 'goodsDelivery' | 'service' | 'expense' | 'credit';

const BUCKET_WHY: Record<Bucket, string> = {
  goods: 'Αγορά υλικού ή εμπορεύματος → τιμολόγιο αγοράς',
  goodsDelivery: 'Αγορά με δελτίο αποστολής → τιμολόγιο–δελτίο αποστολής',
  service: 'Λήψη υπηρεσίας → τιμολόγιο λήψης υπηρεσιών',
  expense: 'Δαπάνη λειτουργίας → τιμολόγιο λήψης υπηρεσιών ή λογαριασμός',
  credit: 'Πιστωτικό → πιστωτική σειρά',
};

/** Πώς λέγεται η οικογένεια στον χρήστη, για το chip του αποτελέσματος. */
const FAMILY_LABEL: Record<Family, string> = {
  TIM: 'Τιμολόγιο αγοράς',
  TDA: 'Τιμολόγιο–δελτίο αποστολής',
  TPY: 'Τιμολόγιο λήψης υπηρεσιών',
  APY: 'Απόδειξη παροχής υπηρεσιών',
  ALP: 'Απόδειξη λιανικής',
  LOG: 'Λογαριασμός κοινής ωφέλειας',
  DA: 'Δελτίο αποστολής',
  PT: 'Πιστωτικό',
};

/**
 * Πού καταλήγουν οι γραμμές, ανά πίνακα του στόχου — με τα λόγια του χρήστη, όχι με κωδικούς
 * SoftOne. Για τα παραστατικά αγορών (`AUTO`) η απάντηση εξαρτάται από την πρόθεση: ένα υλικό
 * πάει σε είδος αποθήκης, μια υπηρεσία σε είδος υπηρεσίας.
 */
const LINES_TEXT: Record<Exclude<PostLineTable, 'AUTO'>, string> = {
  ITELINES: 'οι γραμμές πάνε σε είδη αποθήκης',
  SRVLINES: 'οι γραμμές πάνε σε είδη υπηρεσιών',
  EXPANAL: 'οι γραμμές πάνε σε έξοδα',
  LINLINES: 'οι γραμμές πάνε σε λογαριασμούς χρεοπίστωσης του ΕΛΠ',
  SXDOCLINES: 'οι γραμμές πάνε σε λογαριασμούς εσόδων/εξόδων (απλογραφικά)',
};
const AUTO_LINES_TEXT: Record<PurchaseIntent, string> = {
  product: 'οι γραμμές πάνε σε είδη αποθήκης — κινούν απόθεμα',
  service: 'οι γραμμές πάνε σε είδος υπηρεσίας',
  expense: 'οι γραμμές πάνε σε είδος υπηρεσίας ή σε έξοδο',
};

/** Κάτω από αυτό το ταίριασμα δεν προτείνουμε — καλύτερα «διάλεξε εσύ» παρά λάθος σειρά. */
const MIN_FIT = 0.3;
/** Η σειρά ΧΡΗΣΙΜΟΠΟΙΕΙΤΑΙ όντως: το πιο γερό σήμα μετά την οικογένεια. */
const USED_BONUS = 0.25;
/** Πλευρά προμηθευτή: ο κανόνας του εισερχομένου — κάποιος μας τιμολόγησε. */
const SUPPLIER_BONUS = 0.15;

const bucketFor = (intent: PurchaseIntent, credit: boolean, deliveryNote: boolean): Bucket =>
  credit ? 'credit'
    : intent === 'product' ? (deliveryNote ? 'goodsDelivery' : 'goods')
      : intent;

/**
 * Η σειρά που ταιριάζει στην πρόθεση, ή `null` αν δεν ταιριάζει καμία.
 *
 * Καθαρή συνάρτηση: τρέχει και στον browser, με τις ίδιες σειρές που ήδη έχει ο επιλογέας —
 * καμία νέα κλήση, κανένα νέο endpoint.
 */
export function pickSeriesForIntent(
  input: { intent: PurchaseIntent; credit?: boolean; deliveryNote?: boolean },
  series: readonly IntentSeries[],
): IntentPick | null {
  const bucket = bucketFor(input.intent, Boolean(input.credit), Boolean(input.deliveryNote));
  const fits = FAMILY_FIT[bucket];

  const scored = series
    // Ενότητα όπου δεν καταχωρείται εισερχόμενο (πωλήσεις, εισπράξεις, τράπεζες) ⇒ εκτός.
    .filter((s) => s.enabled && objectsForSosource(s.sosource).length > 0)
    .map((s) => {
      const family = seriesFamily({ ...s, kind: 'purchase' });
      const fit = family ? fits[family] ?? 0 : 0;
      const used = Number(s.used ?? 0);
      const supplier = TRADER_KIND_FOR_OBJECT[OBJECTS_FOR_SOSOURCE[s.sosource]] === 'supplier';
      return {
        s, family, fit, used,
        score: fit + (used > 0 ? USED_BONUS : 0) + (supplier ? SUPPLIER_BONUS : 0),
      };
    })
    .filter((x) => x.fit >= MIN_FIT)
    // Ισοβαθμία (δύο πιστωτικές σειρές αγορών): κερδίζει αυτή με τα περισσότερα παραστατικά.
    .sort((a, b) => b.score - a.score || b.used - a.used || a.s.code.localeCompare(b.s.code));

  const best = scored[0];
  if (!best) return null;

  const traderKind = TRADER_KIND_FOR_OBJECT[OBJECTS_FOR_SOSOURCE[best.s.sosource]];
  const traderLabel = TRADER_KIND_TEXT[traderKind].nom;
  const usedText = best.used > 0
    ? `η εταιρία έχει ${best.used} τέτοια παραστατικά`
    : 'δεν έχει καταχωρηθεί ποτέ παραστατικό σε αυτή τη σειρά';
  const lines = defaultPostingTarget({ sosource: best.s.sosource }).lines;
  return {
    series: best.s,
    familyLabel: best.family ? FAMILY_LABEL[best.family] : 'Παραστατικό',
    traderLabel,
    linesLabel: lines === 'AUTO' ? AUTO_LINES_TEXT[input.intent] : LINES_TEXT[lines],
    reason: `${BUCKET_WHY[bucket]} · καρτέλα ${traderLabel} · ${usedText}`,
    alternatives: scored.slice(1, 5).map((x) => x.s),
  };
}
