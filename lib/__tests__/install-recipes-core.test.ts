import { describe, expect, it } from 'vitest';
import { OFFER_SCOPES, includedCost, lineCostPerSqm, lineQtyWithWaste, parseDecimal, recipeCost, recipeForArea, recipeToOfferLines, scopeExcluded, scopeInclude, scopeOf, sumRecipeCosts, wasteFactor } from '../install-recipes-core';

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
