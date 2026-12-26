import { describe, it, expect } from 'vitest';
import { areaFromPlanRoom, guessAreaKind, orderWorks } from '../areas-core';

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

describe('areaFromPlanRoom', () => {
  const area = { name: '', kind: 'INDOOR' as const, floorM2: 0, wallsM2: 0, roomId: 'r2' };

  it('παίρνει όνομα, είδος και δάπεδο από την κάτοψη όταν ο χώρος είναι ανώνυμος', () => {
    const r = areaFromPlanRoom(area, { id: 'r2', name: 'Μπάνιο', floorM2: 6, wallsM2: 0 });
    expect(r).toMatchObject({ name: 'Μπάνιο', kind: 'WET', floorM2: 6 });
  });

  it('κρατά το όνομα και το είδος που έβαλε ο χρήστης', () => {
    const named = { ...area, name: 'Λουτρό ξενώνα', kind: 'OUTDOOR' as const };
    const r = areaFromPlanRoom(named, { id: 'r2', name: 'Μπάνιο', floorM2: 6, wallsM2: 0 });
    expect(r).toMatchObject({ name: 'Λουτρό ξενώνα', kind: 'OUTDOOR' });
  });

  // Η επιμέτρηση δεν μετρά τοίχους: ό,τι έγραψε ο χρήστης με το χέρι δεν το σβήνει νέα κάτοψη.
  it('κρατά τα χειρόγραφα m² τοίχων όταν η κάτοψη δεν φέρνει δικά της', () => {
    const typed = { ...area, name: 'Μπάνιο', wallsM2: 21.5 };
    const r = areaFromPlanRoom(typed, { id: 'r2', name: 'Μπάνιο', floorM2: 6, wallsM2: 0 });
    expect(r.wallsM2).toBe(21.5);
  });

  it('παλιά κάτοψη με αποθηκευμένους τοίχους τους επιβάλλει', () => {
    const typed = { ...area, name: 'Μπάνιο', wallsM2: 21.5 };
    const r = areaFromPlanRoom(typed, { id: 'r2', name: 'Μπάνιο', floorM2: 6, wallsM2: 18 });
    expect(r.wallsM2).toBe(18);
  });

  it('χώρος χωρίς αντίστοιχο δωμάτιο μένει ανέπαφος', () => {
    const typed = { ...area, name: 'Αποθήκη', floorM2: 12, wallsM2: 4, roomId: null };
    expect(areaFromPlanRoom(typed, null)).toBe(typed);
  });
});
