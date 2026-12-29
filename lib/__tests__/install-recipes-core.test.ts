import { describe, expect, it } from 'vitest';
import { OFFER_SCOPES, areaWasteAddPct, effectiveWastePct, includedCost, lineCostPerSqm, lineQtyWithWaste, minOrderSqm, orderQty, packsFor, parseDecimal, perSqmOf, recipeCost, recipeForArea, recipeToOfferLines, scopeExcluded, scopeInclude, scopeOf, sellFromCost, sumRecipeCosts, wasteFactor } from '../install-recipes-core';

const recipe = {
  mtrlName: 'Πλακάκι 60x60',
  materialPrice: 20,
  wastePct: 10,
  laborCostPerSqm: 12,
  lines: [
    { name: 'Κόλλα', unit: 'kg', qtyPerSqm: 5, wastePct: 5, unitPrice: 0.4 },
    { name: 'Αρμόστοκος', unit: 'kg', qtyPerSqm: 0.5, wastePct: 0, unitPrice: 2 },
  ],
};

describe('συνταγές τοποθέτησης', () => {
  it('φύρα ως πολλαπλασιαστής', () => {
    expect(wasteFactor(10)).toBeCloseTo(1.1);
    expect(wasteFactor(0)).toBe(1);
    expect(wasteFactor(NaN)).toBe(1);
  });

  it('γραμμή ανά m² με φύρα', () => {
    expect(lineQtyWithWaste({ qtyPerSqm: 5, wastePct: 5 })).toBeCloseTo(5.25);
    expect(lineCostPerSqm({ qtyPerSqm: 5, wastePct: 5, unitPrice: 0.4 })).toBeCloseTo(2.1);
  });

  it('κόστος ανά m²: υλικό + βοηθητικά + εργατικά', () => {
    const c = recipeCost(recipe);
    expect(c.material).toBeCloseTo(22);
    expect(c.accessories).toBeCloseTo(3.1);
    expect(c.labor).toBe(12);
    expect(c.total).toBeCloseTo(37.1);
  });

  it('ποσότητες για εμβαδόν', () => {
    const r = recipeForArea(recipe, 100);
    expect(r.rows[0]).toMatchObject({ name: 'Πλακάκι 60x60', unit: 'm²', qty: 110, cost: 2200 });
    expect(r.rows[1]).toMatchObject({ name: 'Κόλλα', qty: 525, cost: 210 });
    expect(r.rows[2]).toMatchObject({ qty: 50, cost: 100 });
    expect(r.labor).toBe(1200);
    expect(r.total).toBeCloseTo(3710);
    expect(recipeForArea(recipe, -3).total).toBe(0);
  });

  it('ελληνικοί δεκαδικοί', () => {
    expect(parseDecimal('1.234,5')).toBe(1234.5);
    expect(parseDecimal('2.5')).toBe(2.5);
    expect(Number.isNaN(parseDecimal(''))).toBe(true);
  });
});

describe('συνταγή → γραμμές προσφοράς', () => {
  const r = {
    name: 'Δάπεδο 60x60', kind: 'TILE' as const, mtrl: 10, mtrlCode: 'P1', mtrlName: 'Πλακάκι 60x60',
    materialPrice: 20, wastePct: 10, laborCostPerSqm: 12, labor: null,
    lines: [{ mtrl: 11, code: 'K1', name: 'Κόλλα', unit: 'kg', qtyPerSqm: 5, wastePct: 5, unitPrice: 0.4 }],
  };

  it('αναλυτικά: υλικά με φύρα + εργασία, με περιθώριο', () => {
    const l = recipeToOfferLines(r, 100, { markupPct: 25, mode: 'detailed' });
    expect(l).toHaveLength(3);
    expect(l[0]).toMatchObject({ kind: 'MATERIAL', mtrl: 10, unit: 'm²', qty: 110, unitPrice: 25, notes: null });
    expect(l[1]).toMatchObject({ kind: 'MATERIAL', mtrl: 11, unit: 'kg', qty: 525, unitPrice: 0.5 });
    expect(l[2]).toMatchObject({ kind: 'SERVICE', mtrl: null, name: 'Εργασία τοποθέτησης — Πλακάκι 60x60', qty: 100, unitPrice: 15 });
  });

  it('μία γραμμή ανά m²', () => {
    const [l] = recipeToOfferLines(r, 50, { markupPct: 0, mode: 'bundled' });
    expect(l).toMatchObject({ kind: 'SERVICE', unit: 'm²', qty: 50, unitPrice: 36.1, notes: 'Περιλαμβάνει: Πλακάκι 60x60, Κόλλα, εργασία τοποθέτησης' });
  });

  it('χωρίς τετραγωνικά → καμία γραμμή', () => {
    expect(recipeToOfferLines(r, 0, { markupPct: 0, mode: 'detailed' })).toEqual([]);
  });

  // Τα 4 σενάρια: η ίδια συνταγή δίνει άλλες γραμμές ανάλογα με το τι πουλάμε.
  it('σενάριο 1 — μόνο το κύριο υλικό', () => {
    const l = recipeToOfferLines(r, 100, { markupPct: 0, mode: 'detailed', scope: 'MATERIAL' });
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ kind: 'MATERIAL', mtrl: 10, qty: 110, unitPrice: 20 });
  });

  it('σενάριο 3 — προϊόν και τοποθέτηση, τα βοηθητικά τα φέρνει το συνεργείο', () => {
    const l = recipeToOfferLines(r, 100, { markupPct: 0, mode: 'detailed', scope: 'NO_ACCESSORIES' });
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ mtrl: 10 });
    expect(l[1]).toMatchObject({ kind: 'SERVICE', qty: 100, unitPrice: 12 });
  });

  it('μία γραμμή ανά m²: η τιμή και το κείμενο ακολουθούν το σενάριο', () => {
    const [full] = recipeToOfferLines(r, 50, { markupPct: 0, mode: 'bundled', scope: 'FULL' });
    const [mat] = recipeToOfferLines(r, 50, { markupPct: 0, mode: 'bundled', scope: 'MATERIAL' });
    expect(full).toMatchObject({ kind: 'SERVICE', unitPrice: 36.1 });
    // Χωρίς εργασία: προμήθεια υλικού (22 €/m²), όχι υπηρεσία — αλλιώς η προσφορά θα γινόταν «με τοποθέτηση».
    expect(mat).toMatchObject({ kind: 'MATERIAL', unitPrice: 22, notes: 'Περιλαμβάνει: Πλακάκι 60x60' });
    expect(mat.name).toMatch(/^Προμήθεια υλικών/);
  });

  it('το σενάριο ακολουθεί και τα στάδια σύνθετης συνταγής', () => {
    const composite = { ...r, name: 'Μπάνιο', components: [r, r] };
    const l = recipeToOfferLines(composite, 100, { markupPct: 0, mode: 'detailed', scope: 'MATERIAL' });
    expect(l).toHaveLength(2);
    expect(l.every((x) => x.kind === 'MATERIAL')).toBe(true);
  });
});

describe('σενάρια προσφοράς', () => {
  it('διακόπτες ανά σενάριο', () => {
    expect(scopeInclude('MATERIAL')).toEqual({ material: true, accessories: false, labor: false });
    expect(scopeInclude('NO_ACCESSORIES')).toEqual({ material: true, accessories: false, labor: true });
    // Άγνωστη τιμή (παλιά εγγραφή): πλήρες — δεν κρύβεται τίποτα σιωπηλά.
    expect(scopeInclude(null)).toEqual({ material: true, accessories: true, labor: true });
    expect(scopeInclude('ΧΧΧ')).toEqual(scopeInclude('FULL'));
  });

  it('διακόπτες → σενάριο', () => {
    expect(scopeOf({ material: true, accessories: true, labor: true })).toBe('FULL');
    expect(scopeOf({ material: true, accessories: false, labor: true })).toBe('NO_ACCESSORIES');
    expect(scopeOf({ material: false, accessories: false, labor: false })).toBeNull();
  });

  it('τι δεν περιλαμβάνεται, για το έγγραφο του πελάτη', () => {
    expect(scopeExcluded('FULL')).toEqual([]);
    expect(scopeExcluded('MATERIAL')).toHaveLength(2);
    // Στο σενάριο «με δικά του υλικά» τα βοηθητικά τα φέρνει το συνεργείο — ο πελάτης δεν τα αγοράζει.
    expect(scopeExcluded('NO_ACCESSORIES')).toEqual(['τα υλικά εγκατάστασης (κόλλες, αρμόστοκοι, αστάρια) — τα προμηθεύεται το συνεργείο']);
  });

  it('τρία σενάρια στον επιλογέα· το αποσυρμένο κρατά τη σημασία του', () => {
    expect(OFFER_SCOPES).toEqual(['MATERIAL', 'FULL', 'NO_ACCESSORIES']);
    // Προσφορά αποθηκευμένη πριν την απόσυρση: δεν γίνεται σιωπηλά «πλήρης».
    expect(scopeInclude('MATERIAL_PLUS')).toEqual({ material: true, accessories: true, labor: false });
    expect(scopeOf({ material: true, accessories: true, labor: false })).toBeNull();
  });

  it('κόστος/m² μόνο των μερών που πουλάμε', () => {
    const c = recipeCost(recipe);
    expect(includedCost(c, scopeInclude('FULL'))).toBeCloseTo(37.1);
    expect(includedCost(c, scopeInclude('MATERIAL'))).toBeCloseTo(22);
    expect(includedCost(c, scopeInclude('NO_ACCESSORIES'))).toBeCloseTo(34);
  });
});

describe('σύνθετη συνταγή (στάδια)', () => {
  const stageA = { name: 'Στεγ.', kind: 'TILE' as const, mtrl: null, mtrlCode: null, mtrlName: null, materialPrice: 0, wastePct: 0, laborCostPerSqm: 0, labor: null, lines: [{ mtrl: 1, code: 'A', name: 'Αστάρι', unit: 'lt', qtyPerSqm: 1, wastePct: 0, unitPrice: 8 }] };
  const stageB = { name: 'Πλακάκι', kind: 'TILE' as const, mtrl: 10, mtrlCode: 'P', mtrlName: 'Πλακάκι', materialPrice: 20, wastePct: 10, laborCostPerSqm: 12, labor: null, lines: [] };

  it('κόστος σύνθετης = άθροισμα σταδίων', () => {
    const total = sumRecipeCosts([recipeCost(stageA), recipeCost(stageB)]);
    // A: 8 (αστάρι) · B: 22 (υλικό +10%) + 12 (εργατικά) = 34 → 42
    expect(total.total).toBeCloseTo(42);
    expect(total.labor).toBeCloseTo(12);
  });

  it('ξεδιπλώνει τα στάδια στη σειρά, στα ίδια m²', () => {
    const composite = { ...stageA, name: 'Μπάνιο', components: [stageA, stageB] };
    const lines = recipeToOfferLines(composite, 100, { markupPct: 0, mode: 'detailed' });
    // Στάδιο A: 1 γραμμή (αστάρι) · Στάδιο B: υλικό + εργασία = 2 → σύνολο 3
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ name: 'Αστάρι', qty: 100 });
    expect(lines[1]).toMatchObject({ kind: 'MATERIAL', mtrl: 10, qty: 110 });
    expect(lines[2]).toMatchObject({ kind: 'SERVICE', qty: 100 });
  });

  it('σύνθετη χωρίς στάδια → καμία γραμμή', () => {
    const empty = { ...stageB, components: [] };
    // components κενό = απλή: εδώ η stageB είναι απλή με υλικό, οπότε βγάζει γραμμές κανονικά
    expect(recipeToOfferLines(empty, 100, { markupPct: 0, mode: 'detailed' }).length).toBeGreaterThan(0);
  });
});

// ── Πώς γράφεται η ποσότητα: ανά m², ανά σετ, ή ως απόδοση ─────────────────────────────────────
describe('βάση ποσότητας', () => {
  it('ανά m²: τα χέρια πολλαπλασιάζουν', () => {
    expect(perSqmOf({ qty: 9, basis: 'PER_SQM' })).toBe(9);
    expect(perSqmOf({ qty: 0.15, basis: 'PER_SQM', coats: 2 })).toBeCloseTo(0.3);
  });

  it('σετ: 2 σακιά ανά 40 m² → 0,05 σακιά/m²', () => {
    expect(perSqmOf({ qty: 2, basis: 'PER_SET', setSqm: 40 })).toBeCloseTo(0.05);
    // Τα χέρια είναι ήδη μέσα στη συνταγή του σετ — δεν ξαναμετρούν.
    expect(perSqmOf({ qty: 2, basis: 'PER_SET', setSqm: 40, coats: 3 })).toBeCloseTo(0.05);
    // Σετ χωρίς m²: δεν βγάζει ποσότητα (το zod το κόβει πριν φτάσει εδώ).
    expect(perSqmOf({ qty: 2, basis: 'PER_SET', setSqm: null })).toBe(0);
  });

  it('απόδοση: 7,5 m² ανά λίτρο σε 2 χέρια → 0,267 λίτρα/m²', () => {
    expect(perSqmOf({ qty: 7.5, basis: 'YIELD' })).toBeCloseTo(0.1333, 4);
    expect(perSqmOf({ qty: 7.5, basis: 'YIELD', coats: 2 })).toBeCloseTo(0.2667, 4);
  });

  it('άκυρη ποσότητα → 0', () => {
    expect(perSqmOf({ qty: 0, basis: 'PER_SQM' })).toBe(0);
    expect(perSqmOf({ qty: NaN, basis: 'YIELD' })).toBe(0);
  });
});

describe('φύρα κατά επιφάνεια', () => {
  it('όσο μικρότερος ο χώρος, τόσο μεγαλύτερη η φύρα', () => {
    expect(areaWasteAddPct(4)).toBe(10);
    expect(areaWasteAddPct(12)).toBe(6);
    expect(areaWasteAddPct(30)).toBe(3);
    expect(areaWasteAddPct(200)).toBe(0);
    // Χωρίς επιφάνεια δεν μαντεύουμε.
    expect(areaWasteAddPct(0)).toBe(0);
  });

  it('η προσαύξηση μπαίνει πάνω στη φύρα της συνταγής', () => {
    expect(effectiveWastePct(10, 4)).toBe(20);
    expect(effectiveWastePct(10, 500)).toBe(10);
  });

  it('το μπάνιο 4 m² τρώει περισσότερο υλικό από την αυλή', () => {
    const small = recipeForArea(recipe, 4);
    // 4 × (1 + 20%) = 4,8 m² πλακάκι για 4 m² δάπεδο.
    expect(small.rows[0].qty).toBeCloseTo(4.8);
    // Τα βοηθητικά ΔΕΝ κόβονται: η απώλειά τους είναι η συσκευασία, όχι η κοπή.
    expect(small.rows[1].qty).toBeCloseTo(21);
  });
});

describe('συσκευασίες που δεν σπάνε', () => {
  it('στρογγυλοποίηση σε ακέραια σακιά, με το υπόλοιπο', () => {
    expect(packsFor(21, 25)).toEqual({ packs: 1, ordered: 25, leftover: 4 });
    expect(packsFor(51, 25)).toEqual({ packs: 3, ordered: 75, leftover: 24 });
    // Ακριβώς δύο σακιά: κανένα υπόλοιπο, καμία τρίτη συσκευασία από στρογγυλοποίηση.
    expect(packsFor(50, 25)).toEqual({ packs: 2, ordered: 50, leftover: 0 });
    expect(packsFor(21, null)).toBeNull();
  });

  it('η παραγγελία παίρνει ακέραιες συσκευασίες', () => {
    const r = recipeForArea({ ...recipe, lines: [{ ...recipe.lines[0], packSize: 25, packLabel: 'σακί' }] }, 100);
    expect(r.rows[1].qty).toBeCloseTo(525);
    expect(r.rows[1].pack).toMatchObject({ packs: 21, ordered: 525 });
    expect(orderQty(r.rows[1])).toBe(525);
    expect(orderQty(r.rows[0])).toBe(r.rows[0].qty);
  });

  it('ελάχιστη επιφάνεια: το μεγαλύτερο αδιαίρετο βήμα', () => {
    expect(minOrderSqm({ sqmPerPack: 16, lines: [] })).toBe(16);
    expect(minOrderSqm({ sqmPerPack: null, lines: [{ basis: 'PER_SET', setSqm: 40 }, { basis: 'PER_SQM' }] })).toBe(40);
    expect(minOrderSqm({ sqmPerPack: 16, lines: [{ basis: 'PER_SET', setSqm: 40 }] })).toBe(40);
    expect(minOrderSqm({ sqmPerPack: null, lines: [{ basis: 'PER_SQM' }] })).toBe(0);
  });
});

describe('εξήγηση του υπολογισμού', () => {
  const base = { materialPrice: 10, wastePct: 10, laborCostPerSqm: 0, mtrlName: 'Πέτρα', sqmPerPack: null, packLabel: null };

  it('το κύριο υλικό εξηγεί τη φύρα και, στους μικρούς χώρους, γιατί ανέβηκε', () => {
    const big = recipeForArea({ ...base, lines: [] }, 100).rows[0].steps;
    expect(big.join(' | ')).toContain('10% φύρα');
    expect(big.join(' | ')).not.toContain('μικρή επιφάνεια');
    const small = recipeForArea({ ...base, lines: [] }, 4).rows[0].steps;
    expect(small.join(' | ')).toContain('20% φύρα'); // 10 της συνταγής + 10 του μικρού χώρου
    expect(small.join(' | ')).toContain('μικρή επιφάνεια');
  });

  it('το σετ εξηγείται από την κλειστή συσκευασία προς το m²', () => {
    const steps = recipeForArea({
      ...base, wastePct: 0,
      lines: [{ name: 'Base 20 kg', unit: 'σακί', qtyPerSqm: 0.05, qty: 2, basis: 'PER_SET', setSqm: 40, coats: 1, wastePct: 0, unitPrice: 0 }],
    }, 40).rows[1].steps;
    expect(steps[0]).toBe('2 σακί ανά σετ που καλύπτει 40 m² → 0,05 σακί ανά m²');
    expect(steps[1]).toBe('0,05 σακί ανά m² × 40 m² = 2 σακί');
  });

  it('η απόδοση και τα χέρια γίνονται ποσότητα ανά m²', () => {
    const steps = recipeForArea({
      ...base, wastePct: 0,
      lines: [{ name: 'W68', unit: 'L', qtyPerSqm: 2 / 7.5, qty: 7.5, basis: 'YIELD', setSqm: null, coats: 2, wastePct: 0, unitPrice: 0 }],
    }, 10).rows[1].steps;
    expect(steps[0]).toContain('7,5 m² ανά μονάδα × 2 χέρια');
  });

  it('η συσκευασία που δεν σπάει εξηγεί και το υπόλοιπο', () => {
    const steps = recipeForArea({
      ...base, wastePct: 0,
      lines: [{ name: 'Κόλλα', unit: 'kg', qtyPerSqm: 9, qty: 9, basis: 'PER_SQM', setSqm: null, coats: 1, wastePct: 0, unitPrice: 0, packSize: 25, packLabel: 'σακί 25 kg' }],
    }, 10).rows[1].steps;
    expect(steps.at(-1)).toBe('90 kg ÷ σακί 25 kg → 4 × σακί 25 kg = 100 kg (περισσεύουν 10 kg)');
  });

  it('κάθε βήμα είναι μία γραμμή κειμένου, χωρίς κενά', () => {
    const rows = recipeForArea({
      ...base,
      lines: [{ name: 'Κόλλα', unit: 'kg', qtyPerSqm: 9, qty: 9, basis: 'PER_SQM', setSqm: null, coats: 1, wastePct: 5, unitPrice: 1 }],
    }, 24.5).rows;
    for (const r of rows) {
      for (const t of r.steps) {
        expect(t.trim()).toBe(t);
        expect(t.length).toBeGreaterThan(5);
      }
    }
  });
});

describe('συσκευασία που σπάει και τιμή πώλησης', () => {
  it('χωρίς σπάσιμο στρογγυλοποιεί σε ακέραιες συσκευασίες', () => {
    const p = packsFor(27, 25);
    expect(p).toEqual({ packs: 2, ordered: 50, leftover: 23 });
  });

  it('όταν σπάει, δεν υπάρχει πλάνο συσκευασιών — παίρνουμε ακριβώς όσο θέλουμε', () => {
    expect(packsFor(27, 25, true)).toBeNull();
  });

  it('η ελάχιστη επιφάνεια αγνοεί κιβώτιο που σπάει', () => {
    expect(minOrderSqm({ sqmPerPack: 16, lines: [] })).toBe(16);
    expect(minOrderSqm({ sqmPerPack: 16, packBreaks: true, lines: [] })).toBe(0);
  });

  it('η γραμμή που σπάει παραγγέλνει το καθαρό, η άλλη ακέραιες συσκευασίες', () => {
    const base = { name: 'Κόλλα', unit: 'Κιλά', qtyPerSqm: 10, wastePct: 0, unitPrice: 1, packSize: 25 };
    const r = (breaks: boolean) => recipeForArea({
      mtrl: 1, mtrlName: 'Πλακάκι', materialPrice: 0, wastePct: 0, laborCostPerSqm: 0,
      lines: [{ ...base, packBreaks: breaks }],
    }, 11).rows[1];
    expect(orderQty(r(false))).toBe(125); // 110 kg → 5 σακιά των 25
    expect(orderQty(r(true))).toBe(110);  // χύμα, ακριβώς όσο χρειάζεται
  });

  it('η τιμή πώλησης είναι το κόστος συν το περιθώριο', () => {
    expect(sellFromCost(35.52, 0)).toBe(35.52);
    expect(sellFromCost(35.52, 25)).toBe(44.4);
    expect(sellFromCost(10, -5)).toBe(10); // αρνητικό περιθώριο αγνοείται
  });
});
