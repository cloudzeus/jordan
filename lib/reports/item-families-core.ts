// lib/reports/item-families-core.ts — ΚΑΘΑΡΟ (χωρίς βάση): εντοπισμός ειδών που υπάρχουν δύο και
// τρεις φορές στο SoftOne.
//
// Το πρόβλημα που λύνει: το ίδιο υλικό έχει καταχωρηθεί σε περισσότερους από έναν κωδικούς, και οι
// ΑΓΟΡΕΣ γράφονται στον έναν ενώ οι ΠΩΛΗΣΕΙΣ στον άλλον (τυπικά: παλιός αριθμητικός κωδικός έναντι
// νέου `DA.*`). Τότε η αναφορά δείχνει το ένα είδος «στο ράφι» και το άλλο «πουλήθηκε περισσότερο
// απ' όσο αγοράστηκε», ενώ μαζί βγάζουν νόημα — και μια εκκρεμότητα τιμολόγησης μπορεί να φαίνεται
// ανοιχτή επειδή το τιμολόγιο κόπηκε στον άλλον κωδικό.

/** Τόνοι, σημεία στίξης και κεφαλαία φεύγουν: «Ασβεστόχρωμα» = «ΑΣΒΕΣΤΟΧΡΩΜΑ». */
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
  purchasedValue: number;
  soldValue: number;
  /** Τι μένει να τιμολογηθεί σε έργα για ΑΥΤΟΝ τον κωδικό — ώστε να φαίνεται ποιος κρατά υπόλοιπο. */
  openQty?: number;
  openValue?: number;
};

export type FamilyMember = FamilyItem & {
  /** `buy` = μόνο αγορές, `sell` = μόνο πωλήσεις, `both` = και τα δύο στον ίδιο κωδικό. */
  side: 'buy' | 'sell' | 'both';
  /** Ο χρήστης έχει επιβεβαιώσει ότι αυτό το μέλος είναι το ίδιο προϊόν με τα υπόλοιπα επιβεβαιωμένα. */
  confirmed?: boolean;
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
    if (famBought <= EPS || famSold <= EPS || !members.some((m) => m.side !== 'both')) continue;
    const fam: ItemFamily = {
      reason: reasons.get(root) ?? 'similar',
      members: members.sort((a, b) => b.purchasedValue + b.soldValue - (a.purchasedValue + a.soldValue)),
      purchasedValue: famBought,
      soldValue: famSold,
      openValue: members.reduce((t, m) => t + (m.openValue ?? 0), 0),
      confirmedCount: members.filter((m) => m.confirmed).length,
    };
    for (const m of members) out.set(m.mtrl, fam);
  }
  return out;
}
