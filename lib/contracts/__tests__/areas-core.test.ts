import { describe, it, expect } from 'vitest';
import { guessAreaKind, orderWorks } from '../areas-core';

const rooms = [
  { id: 'r1', name: 'Σαλόνι', floorM2: 60, wallsM2: 0 },
  { id: 'r2', name: 'Μπάνιο', floorM2: 6, wallsM2: 18 },
];

describe('guessAreaKind', () => {
  it('βλέπει τον υγρό χώρο από το όνομα', () => {
    expect(guessAreaKind('Μπάνιο')).toBe('WET');
    expect(guessAreaKind('Πισίνα')).toBe('WET');
  });

  it('βλέπει τον εξωτερικό χώρο από το όνομα', () => {
    expect(guessAreaKind('Αυλή')).toBe('OUTDOOR');
    expect(guessAreaKind('Βεράντα 2ου')).toBe('OUTDOOR');
  });

  it('ό,τι δεν αναγνωρίζει το θεωρεί εσωτερικό', () => {
    expect(guessAreaKind('Σαλόνι')).toBe('INDOOR');
    expect(guessAreaKind('')).toBe('INDOOR');
  });
});

describe('orderWorks', () => {
  it('βάζει τις εργασίες σε σειρά που σέβεται τις εξαρτήσεις', () => {
    const r = orderWorks([
      { id: 'tile', dependsOn: ['seal'] },
      { id: 'seal', dependsOn: ['prep'] },
      { id: 'prep', dependsOn: [] },
    ]);
    expect(r.cycle).toBeNull();
    expect(r.order).toEqual(['prep', 'seal', 'tile']);
  });

  it('εντοπίζει κύκλο και τον επιστρέφει αντί να κολλήσει', () => {
    const r = orderWorks([{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }]);
    expect(r.cycle).toEqual(expect.arrayContaining(['a', 'b']));
    expect(r.order).toEqual([]);
  });

  it('αγνοεί εξάρτηση σε εργασία που δεν υπάρχει πια', () => {
    const r = orderWorks([{ id: 'a', dependsOn: ['χαμένη'] }]);
    expect(r).toEqual({ order: ['a'], cycle: null });
  });

  it('αγνοεί εργασία που εξαρτάται από τον εαυτό της', () => {
    const r = orderWorks([{ id: 'a', dependsOn: ['a'] }]);
    expect(r).toEqual({ order: ['a'], cycle: null });
  });
});
