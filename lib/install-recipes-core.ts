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

export type RecipeLineCalcInput = { qtyPerSqm: number; wastePct: number; unitPrice: number };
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

const round = (n: number, d = 4) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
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

export type RecipeQuantity = { key: string; name: string; unit: string | null; qty: number; cost: number };

/**
 * Ποσότητες και κόστος για συγκεκριμένα τετραγωνικά: πόσο κύριο υλικό (m², με φύρα), πόσα από
 * κάθε βοηθητικό και πόσο εργατικό. Για προσφορές και παραγγελίες υλικών.
 */
export function recipeForArea(
  r: Omit<RecipeCalcInput, 'lines'> & { mtrlName?: string | null; lines: (RecipeLineCalcInput & { name: string; unit: string | null })[] },
  sqm: number,
): { rows: RecipeQuantity[]; labor: number; total: number } {
  const area = Number.isFinite(sqm) && sqm > 0 ? sqm : 0;
  const rows: RecipeQuantity[] = [];
  const mainQty = round(area * wasteFactor(r.wastePct), 3);
  rows.push({ key: 'main', name: r.mtrlName || 'Κύριο υλικό', unit: 'm²', qty: mainQty, cost: round(mainQty * r.materialPrice, 2) });
  r.lines.forEach((l, i) => {
    const qty = round(area * l.qtyPerSqm * wasteFactor(l.wastePct), 3);
    rows.push({ key: `l${i}`, name: l.name, unit: l.unit, qty, cost: round(qty * l.unitPrice, 2) });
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
    const perSqm = includedCost(recipeCost(r), inc);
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
  if (inc.accessories) r.lines.forEach((l, i) => {
    out.push({ kind: 'MATERIAL', mtrl: l.mtrl, code: l.code, name: l.name, unit: l.unit, qty: calc.rows[i + 1].qty, unitPrice: price(l.unitPrice), notes: null });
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
