import { describe, it, expect } from 'vitest';
import { planAreaMigration, guessAreaKind, orderWorks } from '../areas-core';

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

describe('planAreaMigration', () => {
  it('φτιάχνει έναν χώρο ανά roomId των γραμμών, με τα τετραγωνικά της κάτοψης', () => {
    const r = planAreaMigration({
      lines: [{ id: 'l1', roomId: 'r1' }, { id: 'l2', roomId: 'r1' }, { id: 'l3', roomId: 'r2' }],
      rooms,
      optionChoices: {},
    });
    expect(r.areas.map((a) => ({ key: a.key, name: a.name, floorM2: a.floorM2, wallsM2: a.wallsM2 }))).toEqual([
      { key: 'r1', name: 'Σαλόνι', floorM2: 60, wallsM2: 0 },
      { key: 'r2', name: 'Μπάνιο', floorM2: 6, wallsM2: 18 },
    ]);
    expect(r.lineArea).toEqual({ l1: 'r1', l2: 'r1', l3: 'r2' });
  });

  it('βγάζει τα ψευδο-κλειδιά δικτύου σε ξεχωριστό χώρο «Δίκτυα»', () => {
    const r = planAreaMigration({
      lines: [{ id: 'l1', roomId: 'net:svc:electrical' }, { id: 'l2', roomId: 'net:abc:1f' }],
      rooms: [],
      optionChoices: {},
    });
    expect(r.areas).toHaveLength(1);
    expect(r.areas[0].name).toBe('Δίκτυα');
    expect(r.lineArea).toEqual({ l1: r.areas[0].key, l2: r.areas[0].key });
  });

  it('βάζει τις γραμμές χωρίς χώρο σε έναν χώρο «Γενικά»', () => {
    const r = planAreaMigration({ lines: [{ id: 'l1', roomId: null }], rooms: [], optionChoices: {} });
    expect(r.areas).toHaveLength(1);
    expect(r.areas[0].name).toBe('Γενικά');
    expect(r.lineArea.l1).toBe(r.areas[0].key);
  });

  it('κρατά χώρο της κάτοψης που δεν έχει ακόμη γραμμές', () => {
    const r = planAreaMigration({ lines: [{ id: 'l1', roomId: 'r1' }], rooms, optionChoices: {} });
    expect(r.areas.map((a) => a.key)).toEqual(['r1', 'r2']);
  });

  it('μεταφέρει τις επιλογές Α/Β από room:<roomId> σε area:<key> χωρίς απώλεια', () => {
    const r = planAreaMigration({
      lines: [{ id: 'l1', roomId: 'r1' }],
      rooms,
      optionChoices: { 'room:r1': 'B', 'room:r2': 'A' },
    });
    expect(r.optionChoices).toEqual({ 'area:r1': 'B', 'area:r2': 'A' });
  });

  it('αφήνει άθικτα τα κλειδιά επιλογών που δεν είναι χώροι', () => {
    const r = planAreaMigration({ lines: [], rooms: [], optionChoices: { 'line:k7': 'B' } });
    expect(r.optionChoices).toEqual({ 'line:k7': 'B' });
  });

  it('δεν αλλάζει επιλογή χώρου που δεν υπάρχει στην κάτοψη — μένει ως έχει', () => {
    const r = planAreaMigration({ lines: [], rooms: [], optionChoices: { 'room:ghost': 'B' } });
    expect(r.optionChoices).toEqual({ 'room:ghost': 'B' });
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
