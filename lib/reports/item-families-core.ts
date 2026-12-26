// lib/reports/item-families-core.ts — ΚΑΘΑΡΟ (χωρίς βάση): εντοπισμός ειδών που υπάρχουν δύο και
// τρεις φορές στο SoftOne.
//
// Το πρόβλημα που λύνει: το ίδιο υλικό έχει καταχωρηθεί σε περισσότερους από έναν κωδικούς, και οι
// ΑΓΟΡΕΣ γράφονται στον έναν ενώ οι ΠΩΛΗΣΕΙΣ στον άλλον (τυπικά: παλιός αριθμητικός κωδικός έναντι
// νέου `DA.*`). Τότε η αναφορά δείχνει το ένα είδος «στο ράφι» και το άλλο «πουλήθηκε περισσότερο
// απ' όσο αγοράστηκε», ενώ μαζί βγάζουν νόημα — και μια εκκρεμότητα τιμολόγησης μπορεί να φαίνεται
// ανοιχτή επειδή το τιμολόγιο κόπηκε στον άλλον κωδικό.

/** Τόνοι, σημεία στίξης και κεφαλαία φεύγουν: «Ασβεστόχρωμα» = «ΑΣΒΕΣΤΟΧΡΩΜΑ». */
import type { ProjectRemainder } from './purchase-to-sales-core';

export const normalizeItemName = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^Α-ΩA-Z0-9]+/g, ' ').trim();

/**
 * Λέξεις που δεν ξεχωρίζουν είδος από είδος: μονάδες, διαστάσεις και γενικόλογα («ΠΡΟΜΗΘΕΙΑ»,
 * «ΥΛΙΚΟ»). Χωρίς αυτό, «Προμήθεια υλικού Χ» και «Προμήθεια υλικού Ψ» θα έμοιαζαν ίδια.
 */
const STOP = new Set(['ΚΑΙ', 'ΜΕ', 'ΤΗΣ', 'ΤΟΥ', 'ΑΠΟ', 'ΓΙΑ', 'ΕΚ', 'ΕΚΑΤ', 'CM', 'MM', 'ΠΑΧΟΣ',
  'ΠΛΑΤΟΣ', 'ΜΗΚΟΣ', 'ΤΥΠΟΥ', 'ΚΩΔΙΚΟΣ', 'ΚΩΔ', 'ΠΡΟΜΗΘΕΙΑ', 'ΥΛΙΚΟΥ', 'ΥΛΙΚΟ', 'ΕΡΓΑΣΙΑ', 'ΧΩΡΙΣ']);

export const nameTokens = (s: string) =>
  new Set(normalizeItemName(s).split(' ').filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)));

/**
 * Ομοιότητα ονομάτων (Jaccard). **Δύο κοινές λέξεις τουλάχιστον**: με μία μόνο, το «St. George
 * natural stone» κολλούσε με το «Ασβεστόχρωμα Natural/Stone» — άλλο υλικό, κοινή λέξη.
 */
export function nameSimilarity(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  if (shared < 2) return 0;
  return shared / (a.size + b.size - shared);
}

export const SIMILAR_THRESHOLD = 0.34;

export type FamilyReason = 'code' | 'name' | 'similar';

export const FAMILY_REASON_LABEL: Record<FamilyReason, string> = {
  code: 'ίδιος κωδικός',
  name: 'ίδιο όνομα',
  similar: 'παρόμοιο όνομα',
};

export type FamilyItem = {
  mtrl: number;
  code: string;
  name: string;
  /** Σύντμηση μονάδας («τεμ.», «m²»): ποσότητες αθροίζονται μόνο όταν η μονάδα είναι ίδια. */
  unit?: string | null;
  purchasedQty?: number;
  soldQty?: number;
  purchasedValue: number;
  soldValue: number;
  /** Τι μένει να τιμολογηθεί σε έργα για ΑΥΤΟΝ τον κωδικό — ώστε να φαίνεται ποιος κρατά υπόλοιπο. */
  openQty?: number;
  openValue?: number;
};

/**
 * Ποιον κωδικό κρατάμε όταν ενώνουμε. **Πάντα του προμηθευτή**, ώστε να μην ξαναγίνει το λάθος: ο
 * κωδικός του προμηθευτή έχει τη μορφή `XX.YYYY/ZZZZ` (π.χ. `AM.ZELLI/DAGR1010`), ενώ οι δικοί μας
 * είναι σκέτοι αριθμοί. Αν η ομάδα δεν έχει κανέναν τέτοιο, κρατάμε αυτόν με τις περισσότερες
 * αγορές — τις αγορές τις γράφει το τιμολόγιο του προμηθευτή, άρα εκεί είναι το σωστό όνομα.
 */
export const isSupplierCode = (code: string) => /^[A-Z]{2}\.[A-Z0-9]+\//i.test(code);

export function pickPrimary<T extends { code: string; purchasedValue: number }>(members: T[]): T | undefined {
  const supplier = members.filter((m) => isSupplierCode(m.code));
  const pool = supplier.length ? supplier : members;
  return [...pool].sort((a, b) => b.purchasedValue - a.purchasedValue || a.code.localeCompare(b.code))[0];
}

export type FamilyMember = FamilyItem & {
  /** `buy` = μόνο αγορές, `sell` = μόνο πωλήσεις, `both` = και τα δύο στον ίδιο κωδικό. */
  side: 'buy' | 'sell' | 'both';
  /** Ο χρήστης έχει επιβεβαιώσει ότι αυτό το μέλος είναι το ίδιο προϊόν με τα υπόλοιπα επιβεβαιωμένα. */
  confirmed?: boolean;
  /** Αποσυρμένος: δεν προτείνεται πια σε νέα παραστατικά (τα παλιά μετρούν κανονικά). */
  retired?: boolean;
  /** Ποσότητα × factor = ποσότητα στη μονάδα του κύριου κωδικού· όπως την επιβεβαίωσε ο χρήστης. */
  factor?: number | null;
  /** Η πρόταση της εφαρμογής, όταν δεν υπάρχει επιβεβαιωμένος συντελεστής. */
  proposedFactor?: { factor: number; why: string } | null;
};

export type ItemFamily = {
  reason: FamilyReason;
  members: FamilyMember[];
  /** Σύνολα της οικογένειας — αυτά βγάζουν νόημα, όχι του κάθε κωδικού χωριστά. */
  purchasedValue: number;
  soldValue: number;
  openValue: number;
  /** Πόσα μέλη έχει επιβεβαιώσει ο χρήστης ως το ίδιο προϊόν (0 = δεν έχει ελεγχθεί). */
  confirmedCount: number;
  /**
   * Τα επιβεβαιωμένα μέλη σαν ΕΝΑ προϊόν: αγορές, πωλήσεις και τι μένει να τιμολογηθεί αφού
   * συμψηφιστούν οι κωδικοί μεταξύ τους. Μπαίνει από τον server όταν υπάρχουν ≥2 επιβεβαιωμένα.
   */
  merged?: MergedFamily;
  /** Άλλα προϊόντα μέσα στην ίδια ομάδα (π.χ. το bullnose δίπλα στο πλακάκι). */
  mergedOthers?: MergedFamily[];
};

export type MergedFamily = {
  codes: string[];
  /** Η μονάδα στην οποία εκφράζονται τα αθροίσματα: αυτή του κύριου κωδικού. */
  unit: string | null;
  /** Κωδικοί που δεν μετατράπηκαν (δεν υπάρχει συντελεστής): οι ποσότητές τους ΔΕΝ μπήκαν στα σύνολα. */
  notConverted: string[];
  /** Κωδικοί που ο χρήστης σημάδεψε αλλά δεν δένουν με καμία ένωση — στέκονται μόνοι τους. */
  standalone?: string[];
  /** Ο κωδικός που κρατάμε — του προμηθευτή. Οι υπόλοιποι αποσύρονται. */
  primaryCode: string;
  primaryMtrl: number;
  purchasedQty: number;
  purchasedValue: number;
  soldQty: number;
  soldValue: number;
  openQty: number;
  openValue: number;
  remainders: ProjectRemainder[];
};

const EPS = 0.001;
const sideOf = (i: FamilyItem): FamilyMember['side'] =>
  i.purchasedValue > EPS && i.soldValue > EPS ? 'both' : i.soldValue > EPS ? 'sell' : 'buy';

/**
 * Ομαδοποιεί είδη που είναι μάλλον το ΙΔΙΟ προϊόν και επιστρέφει μόνο τις οικογένειες **όπου
 * χωρίζονται οι πλευρές**: ένας κωδικός αγοράζει, άλλος πουλάει. Μια οικογένεια όπου κάθε μέλος
 * αγοράζει ΚΑΙ πουλάει δεν χαλάει κανένα νούμερο, οπότε δεν ενοχλεί τον χρήστη.
 *
 * Η ομαδοποίηση είναι μεταβατική (single-link): αν το Α μοιάζει με το Β και το Β με το Γ, είναι
 * μία οικογένεια. Γι' αυτό το κατώφλι είναι σφιχτό — αλλιώς όλα τα πλακάκια γίνονται ένα.
 */
export function buildFamilies(items: FamilyItem[], sameAs?: Map<number, string>): Map<number, ItemFamily> {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number) => { parent[find(i)] = find(j); };
  const reasons = new Map<number, FamilyReason>();
  const mark = (i: number, r: FamilyReason) => {
    const cur = reasons.get(find(i));
    // Ο πιο σίγουρος λόγος μένει: ίδιος κωδικός > ίδιο όνομα > παρόμοιο.
    if (!cur || (cur === 'similar' && r !== 'similar') || (cur === 'name' && r === 'code')) reasons.set(find(i), r);
  };

  const byCode = new Map<string, number[]>();
  const byName = new Map<string, number[]>();
  items.forEach((it, i) => {
    byCode.set(it.code, [...(byCode.get(it.code) ?? []), i]);
    const k = normalizeItemName(it.name).replace(/ /g, '');
    if (k) byName.set(k, [...(byName.get(k) ?? []), i]);
  });
  for (const [, ix] of byCode) if (ix.length > 1) { ix.slice(1).forEach((j) => union(ix[0], j)); mark(ix[0], 'code'); }
  for (const [, ix] of byName) if (ix.length > 1) { ix.slice(1).forEach((j) => union(ix[0], j)); mark(ix[0], 'name'); }

  const toks = items.map((it) => nameTokens(it.name));
  for (let i = 0; i < items.length; i++) {
    if (!toks[i].size) continue;
    for (let j = i + 1; j < items.length; j++) {
      if (!toks[j].size || find(i) === find(j)) continue;
      if (nameSimilarity(toks[i], toks[j]) >= SIMILAR_THRESHOLD) { union(i, j); mark(i, 'similar'); }
    }
  }

  const groups = new Map<number, number[]>();
  items.forEach((_, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), i]); });

  const out = new Map<number, ItemFamily>();
  for (const [root, ix] of groups) {
    if (ix.length < 2) continue;
    const members: FamilyMember[] = ix.map((i) => ({ ...items[i], side: sideOf(items[i]) }));
    /*
     * Επιβεβαιωμένη ομάδα: ό,τι έχει τσεκάρει ο χρήστης. Μία ανά οικογένεια — αν για κάποιον λόγο
     * υπάρχουν δύο κλειδιά, κρατάμε το πολυπληθέστερο, ώστε τα κουτάκια να λένε ένα πράγμα.
     */
    if (sameAs?.size) {
      const tally = new Map<string, number>();
      for (const m of members) { const k = sameAs.get(m.mtrl); if (k) tally.set(k, (tally.get(k) ?? 0) + 1); }
      const group = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
      for (const m of members) m.confirmed = group != null && sameAs.get(m.mtrl) === group;
    }
    /*
     * Ενδιαφέρει μόνο όταν η οικογένεια έχει ΚΑΙ αγορές ΚΑΙ πωλήσεις, αλλά κάποιο μέλος είναι
     * μονόπλευρο: τότε τα νούμερα αυτού του κωδικού, μόνα τους, παραπλανούν («στο ράφι» ή
     * «πουλήθηκαν περισσότερα απ' όσα αγοράστηκαν»). Αν ΟΛΑ τα μέλη αγοράζουν και πουλάνε, κάθε
     * γραμμή βγάζει νόημα από μόνη της και δεν ενοχλούμε τον χρήστη.
     */
    const famBought = members.reduce((t, m) => t + m.purchasedValue, 0);
    const famSold = members.reduce((t, m) => t + m.soldValue, 0);
    const confirmedCount = members.filter((m) => m.confirmed).length;
    // Ό,τι έχει επιβεβαιώσει ο χρήστης μένει πάντα: το είπε ο ίδιος ότι είναι ένα προϊόν.
    const misleading = famBought > EPS && famSold > EPS && members.some((m) => m.side !== 'both');
    if (confirmedCount < 2 && !misleading) continue;
    const fam: ItemFamily = {
      reason: reasons.get(root) ?? 'similar',
      members: members.sort((a, b) => b.purchasedValue + b.soldValue - (a.purchasedValue + a.soldValue)),
      purchasedValue: famBought,
      soldValue: famSold,
      openValue: members.reduce((t, m) => t + (m.openValue ?? 0), 0),
      confirmedCount,
    };
    for (const m of members) out.set(m.mtrl, fam);
  }
  return out;
}

/* ────────────────────────── Μονάδες: τετραγωνικά ↔ τεμάχια ────────────────────────── */

const M2 = /^(μετ|m)[²2]/i;
const PIECE = /^(τεμ|τμχ|pc)/i;

/** Τετραγωνικά που πιάνει ΕΝΑ τεμάχιο, από τις διαστάσεις μέσα στο όνομα («10x10x1,2 cm», «40X40X3»). */
export function m2PerPiece(name: string): number | null {
  const m = name.match(/(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const a = Number(m[1].replace(',', '.'));
  const b = Number(m[2].replace(',', '.'));
  // Οι διαστάσεις γράφονται σε εκατοστά· κάτω από 2 cm ή πάνω από 300 cm δεν είναι πλακάκι.
  if (!(a >= 2 && a <= 300 && b >= 2 && b <= 300)) return null;
  return (a * b) / 10_000;
}

/**
 * Πόσο πολλαπλασιάζεται η ποσότητα του `from` για να γίνει ποσότητα στη μονάδα του `to`.
 *
 * Προτείνεται ΜΟΝΟ όπου υπάρχει πραγματικό έρεισμα: ίδια μονάδα (1), ή τετραγωνικά ↔ τεμάχια με τις
 * διαστάσεις γραμμένες στο όνομα. Τρέχοντα μέτρα (σοβατεπί, bullnose) δεν μετατρέπονται — εκεί ο
 * χρήστης βάζει τον συντελεστή με το χέρι ή αφήνει τις ποσότητες χώρια.
 */
export function proposeFactor(
  from: { unit?: string | null; name: string },
  to: { unit?: string | null; name: string },
): { factor: number; why: string } | null {
  const fu = (from.unit ?? '').trim();
  const tu = (to.unit ?? '').trim();
  if (!fu || !tu) return null;
  if (fu.toLowerCase() === tu.toLowerCase()) return { factor: 1, why: 'ίδια μονάδα' };

  const size = m2PerPiece(from.name) ?? m2PerPiece(to.name);
  if (size == null || size <= 0) return null;
  const per = Math.round((1 / size) * 100) / 100; // τεμάχια ανά τετραγωνικό

  if (M2.test(fu) && PIECE.test(tu)) return { factor: per, why: `1 ${fu} = ${per} ${tu} (${fmtSize(size)})` };
  if (PIECE.test(fu) && M2.test(tu)) return { factor: Math.round((size) * 1e6) / 1e6, why: `${per} ${fu} = 1 ${tu} (${fmtSize(size)})` };
  return null;
}

const fmtSize = (m2: number) => `${Math.round(Math.sqrt(m2) * 100)}×${Math.round(Math.sqrt(m2) * 100)} cm`;
