import { describe, expect, it } from 'vitest';
import { knowhowDoc, knowhowQuery, type KnowhowNoteLike } from './knowhow-core';

const note: KnowhowNoteLike = {
  id: 'kn1', kind: 'DATASHEET', title: 'Αστάρι πριν την τσιμεντοκονία',
  body: 'Σε απορροφητικό υπόστρωμα το αστάρι είναι υποχρεωτικό.',
  materialKind: 'CEMENT_MORTAR', areaKind: 'WET', tags: ['αστάρι'], sourceUrl: 'https://example.gr/tds.pdf',
};

describe('τεχνογνωσία', () => {
  it('φτιάχνει ερώτημα από το είδος υλικού, τα υλικά και το είδος χώρου', () => {
    const q = knowhowQuery({
      name: 'Τοποθέτηση πέτρας', materialKind: 'STONE',
      materials: [{ name: 'Πέτρα Κάρδου' }, { name: 'Κόλλα πέτρας' }], areaKind: 'OUTDOOR',
    });
    expect(q).toContain('Τοποθέτηση πέτρας');
    expect(q).toContain('πέτρα');
    expect(q).toContain('Κόλλα πέτρας');
    expect(q).toContain('εξωτερικός χώρος');
  });

  it('το knowhowDoc βάζει refKey knowhow:<id> και κρατά την πηγή στο meta', () => {
    const d = knowhowDoc(note)!;
    expect(d.refKey).toBe('knowhow:kn1');
    expect(d.source).toBe('knowhow');
    expect(d.url).toBe('https://example.gr/tds.pdf');
    expect(d.meta).toMatchObject({ kind: 'DATASHEET', origin: 'Από επίσημη πηγή', materialKind: 'CEMENT_MORTAR' });
    expect(d.body).toContain('Πηγή: https://example.gr/tds.pdf');
  });

  it('σημείωση χωρίς σώμα δεν ευρετηριάζεται', () => {
    expect(knowhowDoc({ ...note, body: '   ' })).toBeNull();
  });
});
