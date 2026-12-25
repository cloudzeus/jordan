import { describe, it, expect } from 'vitest';
import { groundedIdentity, isValidGtin, matchOption, normalizeName } from './identify-core';

describe('isValidGtin', () => {
  it('δέχεται έγκυρα EAN-13 / EAN-8 / UPC-A', () => {
    for (const c of ['5201234567894', '4006381333931', '96385074', '036000291452']) expect(isValidGtin(c)).toBe(true);
  });

  it('απορρίπτει λάθος ψηφίο ελέγχου — ένα «σχεδόν σωστό» barcode είναι χειρότερο από κανένα', () => {
    expect(isValidGtin('4006381333932')).toBe(false);
  });

  it('απορρίπτει λάθος μήκος, γράμματα και κενό', () => {
    for (const c of ['12345', '400638133393X', '', '   ']) expect(isValidGtin(c)).toBe(false);
  });

  it('αγνοεί κενά και παύλες', () => {
    expect(isValidGtin('4006-3813 33931')).toBe(true);
  });
});

describe('matchOption', () => {
  const opts = [{ id: '7', name: 'CEMHER' }, { id: '9', name: 'Pinturas Kilnher S.L.' }];

  it('ταιριάζει χωρίς κεφαλαία, τόνους ή σημεία στίξης', () => {
    expect(matchOption('Cemher', opts)?.id).toBe('7');
    expect(matchOption('pinturas kilnher sl', opts)?.id).toBe('9');
  });

  it('δεν ταιριάζει άλλη μάρκα ούτε κενό', () => {
    expect(matchOption('Sika', opts)).toBeNull();
    expect(matchOption('   ', opts)).toBeNull();
  });

  it('αφαιρεί τόνους και στα ελληνικά', () => {
    expect(normalizeName('Χρώματα Α.Ε.')).toBe(normalizeName('χρωματα αε'));
  });
});

describe('groundedIdentity', () => {
  const sources = [{ url: 'https://cemher.com/ficha.pdf', title: 'Ficha técnica — Cemher' }];
  const base = { sourceUrl: 'https://cemher.com/ficha.pdf', evidence: 'EAN 4006381333931' };

  it('κρατά πρόταση με πηγή της αναζήτησης και βάζει τον τίτλο της', () => {
    const r = groundedIdentity([{ ...base, field: 'barcode', value: '4006381333931' }], sources);
    expect(r).toHaveLength(1);
    expect(r[0].sourceTitle).toBe('Ficha técnica — Cemher');
  });

  it('πετά barcode που δεν περνά το ψηφίο ελέγχου', () => {
    expect(groundedIdentity([{ ...base, field: 'barcode', value: '4006381333932' }], sources)).toHaveLength(0);
  });

  it('πετά πρόταση με URL που δεν επέστρεψε η αναζήτηση', () => {
    expect(groundedIdentity([{ ...base, field: 'brand', value: 'Cemher', sourceUrl: 'https://example.com/x' }], sources)).toHaveLength(0);
  });

  it('πετά άγνωστο πεδίο και πρόταση χωρίς απόσπασμα', () => {
    expect(groundedIdentity([
      { ...base, field: 'price', value: '10' },
      { ...base, field: 'brand', value: 'Cemher', evidence: '' },
    ], sources)).toHaveLength(0);
  });

  it('πετά κωδικό που δεν φαίνεται μέσα στο απόσπασμα — δεν τον έχουμε δει στην πηγή', () => {
    expect(groundedIdentity([
      { field: 'barcode', value: '8008980001392', sourceUrl: base.sourceUrl, evidence: 'Brand: FILA SKU : 800898' },
      { field: 'factoryCode', value: '60610006', sourceUrl: base.sourceUrl, evidence: 'Litri: 1LT FOB XTREM' },
    ], sources)).toHaveLength(0);
  });

  it('δέχεται κωδικό που φαίνεται στο απόσπασμα έστω με παύλες', () => {
    const r = groundedIdentity([
      { field: 'factoryCode', value: '60610006', sourceUrl: base.sourceUrl, evidence: 'SKU 606-100-06 FOB XTREME' },
    ], sources);
    expect(r.map((p) => p.value)).toEqual(['60610006']);
  });

  it('κρατά μία πρόταση ανά πεδίο — η πρώτη κερδίζει', () => {
    const r = groundedIdentity([
      { ...base, field: 'brand', value: 'Cemher' },
      { ...base, field: 'brand', value: 'Άλλη' },
    ], sources);
    expect(r.map((p) => p.value)).toEqual(['Cemher']);
  });
});
