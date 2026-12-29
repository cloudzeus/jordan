// Συνταγές τοποθέτησης — καθαρή λογική (χωρίς βάση), κοινή για server και client.
// Όλα τα ποσά είναι ΑΝΑ ΤΕΤΡΑΓΩΝΙΚΟ· η φύρα προσαυξάνει την ποσότητα: ποσ. × (1 + φύρα/100).

export const RECIPE_KINDS = ['TILE', 'STONE', 'CEMENT_MORTAR', 'MOSAIC'] as const;
export type RecipeKind = (typeof RECIPE_KINDS)[number];

export const RECIPE_KIND_META: Record<RecipeKind, { label: string; plural: string; color: string }> = {
  TILE: { label: 'Πλακάκι', plural: 'Πλακάκια', color: '#0E7490' },
  STONE: { label: 'Πέτρα', plural: 'Πέτρες', color: '#92400E' },
  CEMENT_MORTAR: { label: 'Τσιμεντοκονία', plural: 'Τσιμεντοκονίες', color: '#4B5563' },
  MOSAIC: { label: 'Μωσαϊκό', plural: 'Μωσαϊκά', color: '#7C3AED' },
};

// ── Τι πουλάμε (3 σενάρια) ─────────────────────────────────────────────────────────────────────
// Η ίδια συνταγή δίνει διαφορετικές γραμμές ανάλογα με το τι πουλάμε. Τα σενάρια είναι προκαθορισμένοι
// συνδυασμοί των τριών διακοπτών — ο τύπος της σύμβασης (PRODUCT / PRODUCT_INSTALL) προκύπτει από αυτούς.
export const OFFER_SCOPES = ['MATERIAL', 'FULL', 'NO_ACCESSORIES'] as const;
export type OfferScope = (typeof OFFER_SCOPES)[number];
export type ScopeInclude = { material: boolean; accessories: boolean; labor: boolean };

export const SCOPE_META: Record<OfferScope, { n: 1 | 2 | 3; label: string; hint: string; include: ScopeInclude }> = {
  MATERIAL: { n: 1, label: 'Μόνο το προϊόν', hint: 'Πέτρα, τσιμεντοκονία, πλακάκια — τίποτε άλλο', include: { material: true, accessories: false, labor: false } },
  FULL: { n: 2, label: 'Προϊόν + υλικά + τοποθέτηση', hint: 'Τα δικά μας υλικά εγκατάστασης και η τοποθέτηση', include: { material: true, accessories: true, labor: true } },
  NO_ACCESSORIES: { n: 3, label: 'Προϊόν + συνεργείο με δικά του υλικά', hint: 'Το συνεργείο φέρνει κόλλες, αρμόστοκους και αστάρια', include: { material: true, accessories: false, labor: true } },
};

/** Σενάριο που αποσύρθηκε από τον επιλογέα· μένει μόνο για προσφορές που το είχαν ήδη αποθηκευμένο. */
const RETIRED_SCOPES: Record<string, ScopeInclude> = {
  MATERIAL_PLUS: { material: true, accessories: true, labor: false },
};

export const isOfferScope = (v: unknown): v is OfferScope => typeof v === 'string' && (OFFER_SCOPES as readonly string[]).includes(v);
/** Οι τρεις διακόπτες του σεναρίου· άγνωστη τιμή → πλήρες (η ασφαλής προεπιλογή: τίποτα δεν κρύβεται). */
export const scopeInclude = (scope: string | null | undefined): ScopeInclude =>
  isOfferScope(scope) ? SCOPE_META[scope].include
    : (typeof scope === 'string' ? RETIRED_SCOPES[scope] : null) ?? SCOPE_META.FULL.include;
/** Το σενάριο που αντιστοιχεί σε τρεις διακόπτες (για τον επιλογέα), αν υπάρχει. */
export const scopeOf = (inc: ScopeInclude): OfferScope | null =>
  OFFER_SCOPES.find((k) => {
    const i = SCOPE_META[k].include;
    return i.material === inc.material && i.accessories === inc.accessories && i.labor === inc.labor;
  }) ?? null;
/** Τι ΔΕΝ περιλαμβάνεται — μπαίνει αυτούσιο στο έγγραφο του πελάτη. */
export function scopeExcluded(scope: string | null | undefined): string[] {
  const inc = scopeInclude(scope);
  return [
    // Στο «με δικά του υλικά» τα βοηθητικά τα φέρνει το συνεργείο: ο πελάτης δεν πρέπει να τα αγοράσει.
    inc.accessories ? null
      : scope === 'NO_ACCESSORIES' ? 'τα υλικά εγκατάστασης (κόλλες, αρμόστοκοι, αστάρια) — τα προμηθεύεται το συνεργείο'
      : 'τα υλικά εγκατάστασης (κόλλες, αρμόστοκοι, αστάρια)',
    inc.labor ? null : 'η εργασία τοποθέτησης',
  ].filter((x): x is string => x !== null);
}

const round = (n: number, d = 4) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

// ── Πώς γράφεται η ποσότητα ενός υλικού ────────────────────────────────────────────────────────
// Ο πελάτης δεν γράφει πάντα «x ανά m²». Γράφει «9 kg/m²» (κόλλα), «2 σακιά ανά 40 m²» (σετ
// τσιμεντοκονίας) ή «7,5 m² ανά λίτρο ανά χέρι» (εμποτισμός). Αποθηκεύουμε ΟΠΩΣ το γράφει και
// παράγουμε από εκεί την ποσότητα ανά m². Οι τιμές ταιριάζουν με το prisma enum RecipeQtyBasis.
export const QTY_BASES = ['PER_SQM', 'PER_SET', 'YIELD'] as const;
export type QtyBasis = (typeof QTY_BASES)[number];

export const QTY_BASIS_META: Record<QtyBasis, { label: string; hint: string; suffix: string }> = {
  PER_SQM: { label: 'Ανά m²', hint: 'Όσο υλικό πέφτει σε ένα τετραγωνικό — π.χ. κόλλα 9 kg/m²', suffix: 'ανά m²' },
  PER_SET: { label: 'Σετ που καλύπτει', hint: 'Κλειστή συνταγή συστήματος — π.χ. 2 σακιά ανά 40 m²', suffix: 'ανά σετ' },
  YIELD: { label: 'Απόδοση (m²/μονάδα)', hint: 'Πόσα m² βγάζει μία μονάδα σε ένα χέρι — π.χ. 7,5 m² ανά λίτρο', suffix: 'm² ανά μονάδα' },
};

export const isQtyBasis = (v: unknown): v is QtyBasis => typeof v === 'string' && (QTY_BASES as readonly string[]).includes(v);

/** Η ποσότητα όπως τη γράφει ο πελάτης: αριθμός + βάση (+ m² του σετ, + χέρια). */
export type LineQtySpec = { qty: number; basis: QtyBasis; setSqm?: number | null; coats?: number | null };

/** Χέρια: κάτω από 1 δεν έχει νόημα — ένα χέρι είναι το ελάχιστο. */
export const coatsOf = (c: number | null | undefined) => (Number.isFinite(c) && (c as number) >= 1 ? Math.floor(c as number) : 1);

/**
 * Ποσότητα ανά m², από αυτό που έγραψε ο πελάτης. Αυτή η μία συνάρτηση είναι ο λόγος που δεν
 * χρειάζεται να κάνει ο χρήστης διαιρέσεις στο κεφάλι του.
 *  • PER_SQM: η ποσότητα επί τα χέρια (2 χέρια αστάρι = διπλή ποσότητα).
 *  • PER_SET: το σετ είναι κλειστό — τα χέρια είναι ήδη μέσα στη συνταγή του συστήματος.
 *  • YIELD:   απόδοση m² ανά μονάδα· όσο μεγαλύτερη η απόδοση, τόσο λιγότερο υλικό ανά χέρι.
 */
export function perSqmOf(l: LineQtySpec): number {
  const qty = Number.isFinite(l.qty) && l.qty > 0 ? l.qty : 0;
  if (!qty) return 0;
  if (l.basis === 'PER_SET') {
    const set = Number.isFinite(l.setSqm) && (l.setSqm as number) > 0 ? (l.setSqm as number) : 0;
    return set ? round(qty / set, 6) : 0;
  }
  if (l.basis === 'YIELD') return round(coatsOf(l.coats) / qty, 6);
  return round(qty * coatsOf(l.coats), 6);
}

// ── Φύρα κατά επιφάνεια ────────────────────────────────────────────────────────────────────────
// Όσο μικρότερος ο χώρος, τόσο μεγαλύτερο το ποσοστό που πάει στα κομμένα: σε ένα μπάνιο 6 m²
// κάθε κοπή μετράει, σε μια αυλή 200 m² χάνεται στο σύνολο. Η προσαύξηση είναι ΠΑΝΩ στη φύρα της
// συνταγής και αφορά ΜΟΝΟ το κύριο υλικό (τα βοηθητικά δεν κόβονται — εκεί η απώλεια είναι η
// συσκευασία που δεν σπάει, και τη μετράει το `packsFor`).
// Η φύρα που δίνει ο προμηθευτής (συνήθως 10%) υποθέτει δωμάτιο κανονικού μεγέθους. Κάτω από
// ~40 m² η περίμετρος —όπου γίνονται οι κοπές— είναι μεγάλο ποσοστό της επιφάνειας, και σε ένα
// μπάνιο 4 m² τα μισά πλακάκια κόβονται. Πάνω από 40 m² δεν προστίθεται τίποτα.
export const AREA_WASTE_BRACKETS: { upToSqm: number; addPct: number; label: string }[] = [
  { upToSqm: 5, addPct: 10, label: 'έως 5 m²' },
  { upToSqm: 15, addPct: 6, label: '5–15 m²' },
  { upToSqm: 40, addPct: 3, label: '15–40 m²' },
  { upToSqm: Infinity, addPct: 0, label: 'πάνω από 40 m²' },
];

/** Πόσο ανεβαίνει η φύρα επειδή η επιφάνεια είναι μικρή. Χωρίς επιφάνεια: καμία προσαύξηση. */
export function areaWasteAddPct(sqm: number): number {
  if (!(Number.isFinite(sqm) && sqm > 0)) return 0;
  return AREA_WASTE_BRACKETS.find((b) => sqm <= b.upToSqm)!.addPct;
}

/** Η φύρα που ισχύει πραγματικά για αυτή την επιφάνεια: της συνταγής + η προσαύξηση μικρού χώρου. */
export const effectiveWastePct = (basePct: number, sqm: number) =>
  round((Number.isFinite(basePct) ? basePct : 0) + areaWasteAddPct(sqm), 2);

// ── Συσκευασίες: τα σακιά δεν σπάνε ────────────────────────────────────────────────────────────
/** Τιμή πώλησης από κόστος και περιθώριο. Μία πόρτα, ώστε καμία οθόνη να μη βγάλει άλλο νούμερο. */
export const sellFromCost = (cost: number, marginPct: number) =>
  round(cost * (1 + (Number.isFinite(marginPct) && marginPct > 0 ? marginPct : 0) / 100), 2);

export type PackPlan = { packs: number; ordered: number; leftover: number };

/** Πόσες ακέραιες συσκευασίες χρειάζονται, τι ποσότητα βγαίνει τελικά και τι περισσεύει. */
export function packsFor(qty: number, packSize: number | null | undefined, breaks = false): PackPlan | null {
  if (breaks) return null; // η συσκευασία σπάει: παίρνουμε ακριβώς όσο χρειάζεται
  if (!(Number.isFinite(packSize) && (packSize as number) > 0)) return null;
  const size = packSize as number;
  const need = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const packs = Math.ceil(round(need / size, 6));
  const ordered = round(packs * size, 3);
  return { packs, ordered, leftover: round(ordered - need, 3) };
}

/** Τι αγοράζεις τελικά: ακέραιες συσκευασίες όταν υπάρχουν, αλλιώς η καθαρή ανάγκη. */
export const orderQty = (row: { qty: number; pack: PackPlan | null }) => (row.pack ? row.pack.ordered : row.qty);

/**
 * Η μικρότερη επιφάνεια που έχει νόημα να παραγγελθεί: το μεγαλύτερο αδιαίρετο βήμα της συνταγής
 * — ένα κιβώτιο πέτρας (m²/κιβώτιο) ή ένα κλειστό σετ συστήματος (m²/σετ). Κάτω από αυτό ο
 * πελάτης πληρώνει υλικό που δεν θα μπει.
 */
export function minOrderSqm(r: { sqmPerPack?: number | null; packBreaks?: boolean; lines: { basis?: QtyBasis; setSqm?: number | null }[] }): number {
  const steps = [
    !r.packBreaks && Number.isFinite(r.sqmPerPack) && (r.sqmPerPack as number) > 0 ? (r.sqmPerPack as number) : 0,
    ...r.lines.map((l) => (l.basis === 'PER_SET' && Number.isFinite(l.setSqm) && (l.setSqm as number) > 0 ? (l.setSqm as number) : 0)),
  ];
  return round(Math.max(0, ...steps), 3);
}

export type RecipeLineCalcInput = {
  qtyPerSqm: number; wastePct: number; unitPrice: number;
  /** Περιεχόμενο μίας συσκευασίας στη μονάδα του είδους (σακί 25 kg, δοχείο 5 L) — για ακέραιες παραγγελίες. */
  packSize?: number | null;
  packLabel?: string | null;
  /** true = η συσκευασία σπάει (χύμα): παραγγέλνουμε ακριβώς όσο χρειάζεται, χωρίς στρογγυλοποίηση. */
  packBreaks?: boolean;
  /** Ο αριθμός όπως γράφτηκε στη συνταγή — μόνο για να εξηγηθεί ο υπολογισμός (βλ. `qtySteps`). */
  qty?: number;
  basis?: QtyBasis;
  setSqm?: number | null;
  coats?: number | null;
};
export type RecipeCalcInput = {
  materialPrice: number;
  wastePct: number;
  laborCostPerSqm: number;
  lines: RecipeLineCalcInput[];
};

export type RecipeCost = {
  /** Κύριο υλικό ανά m² (με φύρα). */
  material: number;
  /** Βοηθητικά υλικά ανά m² (με φύρα). */
  accessories: number;
  labor: number;
  /** Σύνολο ανά m². */
  total: number;
};

/** Πολλαπλασιαστής φύρας: 10 → 1,10. */
export const wasteFactor = (pct: number) => 1 + (Number.isFinite(pct) ? pct : 0) / 100;

/** Ποσότητα γραμμής ανά m² μαζί με τη φύρα. */
export const lineQtyWithWaste = (l: Pick<RecipeLineCalcInput, 'qtyPerSqm' | 'wastePct'>) => round(l.qtyPerSqm * wasteFactor(l.wastePct));

/** Κόστος γραμμής ανά m² (με φύρα). */
export const lineCostPerSqm = (l: RecipeLineCalcInput) => round(l.qtyPerSqm * wasteFactor(l.wastePct) * l.unitPrice);

export function recipeCost(r: RecipeCalcInput): RecipeCost {
  const material = round(r.materialPrice * wasteFactor(r.wastePct));
  const accessories = round(r.lines.reduce((s, l) => s + lineCostPerSqm(l), 0));
  const labor = round(r.laborCostPerSqm);
  return { material, accessories, labor, total: round(material + accessories + labor) };
}

/**
 * Κόστος ανά m² όταν ξέρουμε την επιφάνεια: ίδιο με το `recipeCost`, αλλά το κύριο υλικό φέρει και
 * την προσαύξηση φύρας του μικρού χώρου. Χωρίς επιφάνεια πέφτει πίσω στο `recipeCost`.
 */
export function recipeCostForArea(r: RecipeCalcInput, sqm: number): RecipeCost {
  const base = recipeCost(r);
  const add = areaWasteAddPct(sqm);
  if (!add) return base;
  const material = round(r.materialPrice * wasteFactor(effectiveWastePct(r.wastePct, sqm)));
  return { ...base, material, total: round(material + base.accessories + base.labor) };
}

/** Κόστος/m² μόνο των μερών που περιλαμβάνει το σενάριο. */
export const includedCost = (c: RecipeCost, inc: ScopeInclude) =>
  round((inc.material ? c.material : 0) + (inc.accessories ? c.accessories : 0) + (inc.labor ? c.labor : 0));

/** Κόστος σύνθετης συνταγής = άθροισμα των σταδίων (υποσυνταγών), κατά κατηγορία. */
export function sumRecipeCosts(parts: RecipeCost[]): RecipeCost {
  return parts.reduce<RecipeCost>((a, c) => ({
    material: round(a.material + c.material), accessories: round(a.accessories + c.accessories),
    labor: round(a.labor + c.labor), total: round(a.total + c.total),
  }), { material: 0, accessories: 0, labor: 0, total: 0 });
}

export type RecipeQuantity = {
  key: string; name: string; unit: string | null;
  /** Καθαρή ανάγκη (με φύρα), πριν τη στρογγυλοποίηση σε ακέραιες συσκευασίες. */
  qty: number;
  cost: number;
  /** Τι παραγγέλνεις πραγματικά, όταν το υλικό έρχεται σε κλειστή συσκευασία. */
  pack: PackPlan | null;
  packLabel: string | null;
  /** Ο υπολογισμός σε απλά ελληνικά, ένα βήμα τη φορά — αυτό που διαβάζει ο χρήστης. */
  steps: string[];
};

/** Αριθμός σε ελληνική μορφή για κείμενο (με διαχωριστικό χιλιάδων). */
const n = (v: number, digits = 2) => v.toLocaleString('el-GR', { maximumFractionDigits: digits });
const unitOf = (u: string | null) => (u ? ` ${u}` : '');

/**
 * Πώς βγήκε η ποσότητα μιας γραμμής, βήμα-βήμα. Χτίζεται από τους ΙΔΙΟΥΣ αριθμούς που γράφει το
 * `recipeForArea`, ώστε η εξήγηση να μην μπορεί να ξεφύγει από τον υπολογισμό.
 */
function qtySteps(o: {
  area: number;
  unit: string | null;
  /** Ποσότητα ανά m², και πώς γράφτηκε (λείπει στο κύριο υλικό: εκεί είναι 1 m² ανά m²). */
  perSqm: number;
  written?: { qty: number; basis: QtyBasis; setSqm?: number | null; coats?: number } | null;
  wastePct: number;
  wasteNote?: string | null;
  net: number;
  pack: PackPlan | null;
  packLabel: string | null;
  breaks?: boolean;
}): string[] {
  const steps: string[] = [];
  const u = unitOf(o.unit);
  const w = o.written;
  // Βήμα 1 — από αυτό που έγραψε ο χρήστης στην ποσότητα ανά m².
  if (w && w.basis === 'PER_SET' && (w.setSqm ?? 0) > 0) {
    steps.push(`${n(w.qty, 3)}${u} ανά σετ που καλύπτει ${n(w.setSqm!)} m² → ${n(o.perSqm, 4)}${u} ανά m²`);
  } else if (w && w.basis === 'YIELD' && w.qty > 0) {
    const coats = coatsOf(w.coats);
    steps.push(`${n(w.qty, 3)} m² ανά μονάδα${coats > 1 ? ` × ${coats} χέρια` : ''} → ${n(o.perSqm, 4)}${u} ανά m²`);
  } else if (w && coatsOf(w.coats) > 1) {
    steps.push(`${n(w.qty, 3)}${u} ανά m² × ${coatsOf(w.coats)} χέρια = ${n(o.perSqm, 4)}${u} ανά m²`);
  }
  // Βήμα 2 — επί τα τετραγωνικά.
  const gross = o.area * o.perSqm;
  if (w) steps.push(`${n(o.perSqm, 4)}${u} ανά m² × ${n(o.area, 3)} m² = ${n(gross, 3)}${u}`);
  // Βήμα 3 — φύρα.
  if (o.wastePct > 0) {
    steps.push(`${n(gross, 3)}${u} + ${n(o.wastePct, 2)}% φύρα = ${n(o.net, 3)}${u}${o.wasteNote ? ` — ${o.wasteNote}` : ''}`);
  } else if (!w) {
    steps.push(`${n(o.area, 3)} m² χωρίς φύρα = ${n(o.net, 3)}${u}`);
  }
  // Βήμα 4 — ακέραιες συσκευασίες, ή ρητή σημείωση ότι σπάει.
  if (!o.pack && o.breaks && o.packLabel) {
    steps.push(`Η συσκευασία (${o.packLabel}) σπάει — παραγγέλνουμε ακριβώς ${n(o.net, 3)}${u}`);
  }
  if (o.pack) {
    const label = o.packLabel || 'συσκευασία';
    steps.push(
      `${n(o.net, 3)}${u} ÷ ${label} → ${n(o.pack.packs, 0)} × ${label} = ${n(o.pack.ordered, 3)}${u}` +
      (o.pack.leftover > 0 ? ` (περισσεύουν ${n(o.pack.leftover, 3)}${u})` : ''),
    );
  }
  return steps;
}

/**
 * Ποσότητες και κόστος για συγκεκριμένα τετραγωνικά: πόσο κύριο υλικό (m², με φύρα), πόσα από
 * κάθε βοηθητικό και πόσο εργατικό. Για προσφορές και παραγγελίες υλικών.
 */
export function recipeForArea(
  r: Omit<RecipeCalcInput, 'lines'> & { mtrlName?: string | null; sqmPerPack?: number | null; packLabel?: string | null; packBreaks?: boolean; lines: (RecipeLineCalcInput & { name: string; unit: string | null })[] },
  sqm: number,
): { rows: RecipeQuantity[]; labor: number; total: number } {
  const area = Number.isFinite(sqm) && sqm > 0 ? sqm : 0;
  const rows: RecipeQuantity[] = [];
  // Το κύριο υλικό κόβεται: όσο μικρότερη η επιφάνεια, τόσο μεγαλύτερο το ποσοστό στα κομμένα.
  const mainWaste = effectiveWastePct(r.wastePct, area);
  const mainAdd = areaWasteAddPct(area);
  const mainQty = round(area * wasteFactor(mainWaste), 3);
  const mainPack = packsFor(mainQty, r.sqmPerPack, r.packBreaks);
  rows.push({
    key: 'main', name: r.mtrlName || 'Κύριο υλικό', unit: 'm²', qty: mainQty, cost: round(mainQty * r.materialPrice, 2),
    pack: mainPack, packLabel: r.packLabel ?? null,
    steps: qtySteps({
      area, unit: 'm²', perSqm: 1, written: null, wastePct: mainWaste, net: mainQty, pack: mainPack, packLabel: r.packLabel ?? null, breaks: r.packBreaks,
      wasteNote: mainAdd > 0 ? `${n(r.wastePct, 2)}% της συνταγής και +${n(mainAdd, 2)}% επειδή τα ${n(area, 3)} m² είναι μικρή επιφάνεια` : null,
    }),
  });
  r.lines.forEach((l, i) => {
    const qty = round(area * l.qtyPerSqm * wasteFactor(l.wastePct), 3);
    const pack = packsFor(qty, l.packSize, l.packBreaks);
    rows.push({
      key: `l${i}`, name: l.name, unit: l.unit, qty, cost: round(qty * l.unitPrice, 2),
      pack, packLabel: l.packLabel ?? null,
      steps: qtySteps({
        area, unit: l.unit, perSqm: l.qtyPerSqm, wastePct: l.wastePct, net: qty, pack, packLabel: l.packLabel ?? null, breaks: l.packBreaks,
        written: { qty: l.qty ?? l.qtyPerSqm, basis: l.basis ?? 'PER_SQM', setSqm: l.setSqm, coats: l.coats ?? 1 },
      }),
    });
  });
  const labor = round(area * r.laborCostPerSqm, 2);
  return { rows, labor, total: round(rows.reduce((s, x) => s + x.cost, 0) + labor, 2) };
}

/** «1.234,5» ή «1234.5» → 1234.5 · κενό/άκυρο → NaN. */
export function parseDecimal(v: string): number {
  const s = v.trim().replace(/\s/g, '');
  if (!s) return NaN;
  const normalised = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return Number(normalised);
}

/** Αριθμός σε ελληνική μορφή για πεδίο φόρμας (χωρίς διαχωριστικό χιλιάδων). */
export const toInput = (n: number, digits = 4) => (Number.isFinite(n) && n !== 0 ? n.toLocaleString('el-GR', { maximumFractionDigits: digits, useGrouping: false }) : '');

export type OfferLineMode = 'detailed' | 'bundled';
export type RecipeForOffer = Omit<RecipeCalcInput, 'lines'> & {
  name: string;
  kind: RecipeKind;
  mtrl: number | null;
  mtrlCode: string | null;
  mtrlName: string | null;
  labor: { mtrl: number; code: string; name: string } | null;
  lines: (RecipeLineCalcInput & { mtrl: number; code: string; name: string; unit: string | null })[];
  /** Σύνθετη συνταγή: τα στάδια (υποσυνταγές) ξεδιπλώνονται στη σειρά τους, στα ίδια m². */
  components?: RecipeForOffer[];
};
export type OfferLine = {
  kind: 'MATERIAL' | 'SERVICE'; mtrl: number | null; code: string | null; name: string; unit: string | null;
  qty: number; unitPrice: number; notes: string | null;
};

/**
 * Συνταγή → γραμμές προσφοράς/σύμβασης για Χ m². Οι τιμές της συνταγής είναι ΚΟΣΤΟΣ, οπότε
 * προσαυξάνονται με το περιθώριο (%) για τον πελάτη.
 *  • detailed: κύριο υλικό (m² με φύρα), κάθε βοηθητικό υλικό, εργασία (m²) ως υπηρεσία.
 *  • bundled:  μία γραμμή «Προμήθεια & τοποθέτηση» σε m² με το συνολικό κόστος/m².
 * Το `scope` (σενάριο) κόβει ό,τι δεν πουλάμε: βοηθητικά υλικά ή/και εργασία.
 */
export function recipeToOfferLines(r: RecipeForOffer, sqm: number, opts: { markupPct: number; mode: OfferLineMode; scope?: OfferScope }): OfferLine[] {
  if (!(Number.isFinite(sqm) && sqm > 0)) return [];
  // Σύνθετη: κάθε στάδιο (υποσυνταγή) ξεδιπλώνεται με τη σειρά του, στα ίδια m². Το bundled δίνει
  // μία γραμμή «Προμήθεια & τοποθέτηση» ανά στάδιο — ο πελάτης βλέπει τα στάδια, όχι εσωτερικά ονόματα.
  if (r.components?.length) return r.components.flatMap((c) => recipeToOfferLines(c, sqm, opts));
  const k = wasteFactor(Number.isFinite(opts.markupPct) && opts.markupPct > 0 ? opts.markupPct : 0);
  const price = (p: number) => round(p * k, 2);
  const area = round(sqm, 3);
  const inc = scopeInclude(opts.scope);

  if (opts.mode === 'bundled') {
    const perSqm = includedCost(recipeCostForArea(r, sqm), inc);
    if (perSqm <= 0) return [];
    // Η σημείωση τυπώνεται στο έγγραφο του πελάτη: τι περιλαμβάνει η τιμή/m² (χωρίς εσωτερικά ονόματα συνταγών).
    const parts = [
      inc.material && (r.mtrl || r.materialPrice > 0) ? r.mtrlName || RECIPE_KIND_META[r.kind].label.toLowerCase() : null,
      ...(inc.accessories ? r.lines.map((l) => l.name) : []),
      inc.labor && r.laborCostPerSqm > 0 ? 'εργασία τοποθέτησης' : null,
    ];
    const notes = `Περιλαμβάνει: ${parts.filter(Boolean).join(', ')}`;
    // Χωρίς εργασία η γραμμή είναι προμήθεια υλικού, όχι υπηρεσία — αλλιώς η προσφορά θα γινόταν «με τοποθέτηση».
    const name = inc.labor ? `Προμήθεια & τοποθέτηση — ${r.mtrlName || r.name}` : `Προμήθεια υλικών — ${r.mtrlName || r.name}`;
    return [{ kind: inc.labor ? 'SERVICE' : 'MATERIAL', mtrl: null, code: null, name, unit: 'm²', qty: area, unitPrice: price(perSqm), notes }];
  }

  const calc = recipeForArea(r, sqm);
  const out: OfferLine[] = [];
  if (inc.material && (r.mtrl || r.materialPrice > 0)) {
    out.push({
      kind: 'MATERIAL', mtrl: r.mtrl, code: r.mtrlCode, name: r.mtrlName || `${RECIPE_KIND_META[r.kind].label} (κύριο υλικό)`,
      unit: 'm²', qty: calc.rows[0].qty, unitPrice: price(r.materialPrice), notes: null,
    });
  }
  // Τα βοηθητικά υλικά έρχονται σε κλειστές συσκευασίες — ο πελάτης παίρνει (και πληρώνει) ακέραια σακιά.
  if (inc.accessories) r.lines.forEach((l, i) => {
    const row = calc.rows[i + 1];
    out.push({
      kind: 'MATERIAL', mtrl: l.mtrl, code: l.code, name: l.name, unit: l.unit, qty: orderQty(row), unitPrice: price(l.unitPrice),
      notes: row.pack && row.pack.leftover > 0 ? `${row.pack.packs} × ${row.packLabel || 'συσκευασία'} — καθαρή ανάγκη ${row.qty}` : null,
    });
  });
  if (inc.labor && r.laborCostPerSqm > 0) {
    out.push({
      kind: 'SERVICE', mtrl: r.labor?.mtrl ?? null, code: r.labor?.code ?? null, name: r.labor?.name || `Εργασία τοποθέτησης — ${r.mtrlName || RECIPE_KIND_META[r.kind].label.toLowerCase()}`,
      unit: 'm²', qty: area, unitPrice: price(r.laborCostPerSqm), notes: null,
    });
  }
  return out.filter((l) => l.qty > 0);
}

// ── Ρόλοι γραμμών συνταγής: τι ΕΙΝΑΙ κάθε υλικό ────────────────────────────────────────────────
// Χωρίς αυτό το σύστημα δεν μπορεί να πει «έβαλες πέτρα, δεν έβαλες κόλλα». Οι τιμές ταιριάζουν
// με το prisma enum RecipeLineRole (εκεί είναι η πηγή).
export const RECIPE_LINE_ROLES = ['ADHESIVE', 'GROUT', 'PRIMER', 'SEALER', 'WATERPROOFING', 'REINFORCEMENT', 'PROFILE', 'OTHER'] as const;
export type RecipeLineRole = (typeof RECIPE_LINE_ROLES)[number];

export const ROLE_LABEL: Record<RecipeLineRole, string> = {
  ADHESIVE: 'Κόλλα',
  GROUT: 'Αρμόστοκος',
  PRIMER: 'Αστάρι',
  SEALER: 'Εμποτισμός / προστασία',
  WATERPROOFING: 'Στεγάνωση',
  REINFORCEMENT: 'Ενίσχυση / πλέγμα',
  PROFILE: 'Προφίλ / γωνιόκρανα',
  OTHER: 'Άλλο',
};

/** Τι ΠΡΕΠΕΙ να υπάρχει σε μια σωστή τοποθέτηση, ανά είδος υλικού. Διορθώνεται από τις συνταγές. */
export const REQUIRED_ROLES: Record<RecipeKind, RecipeLineRole[]> = {
  STONE: ['PRIMER', 'ADHESIVE', 'GROUT', 'SEALER'],
  MOSAIC: ['PRIMER', 'ADHESIVE', 'GROUT', 'SEALER'],
  TILE: ['ADHESIVE', 'GROUT'],
  CEMENT_MORTAR: ['PRIMER', 'SEALER'],
};

/**
 * Οι ρόλοι που απαιτεί ΑΥΤΗ η τοποθέτηση: ο υγρός και ο εξωτερικός χώρος θέλουν και στεγάνωση.
 * Όταν η προσφορά δεν περιλαμβάνει υλικά εγκατάστασης, δεν απαιτείται κανένα — τα φέρνει ο πελάτης.
 */
export function requiredRoles(kind: RecipeKind, areaKind: 'OUTDOOR' | 'INDOOR' | 'WET', scope: string | null | undefined): RecipeLineRole[] {
  if (!scopeInclude(scope).accessories) return [];
  const roles = [...REQUIRED_ROLES[kind]];
  if (areaKind !== 'INDOOR' && !roles.includes('WATERPROOFING')) roles.push('WATERPROOFING');
  return roles;
}
