// Χώροι εφαρμογής και εργασίες — ΚΑΘΑΡΗ λογική (χωρίς βάση), ελέγξιμη με tests.
// Ο χώρος εφαρμογής είναι υπο-έργο: δικά του υλικά, συνεργεία και κόστος. Μέχρι τώρα υπήρχε μόνο
// μέσα στην κάτοψη· εδώ ζει η μετάβαση των παλιών γραμμών σε χώρους, και η σειρά των εργασιών.

import { isNetworkKey } from '@/lib/floorplan/network';

export type AreaKind = 'OUTDOOR' | 'INDOOR' | 'WET';

export const AREA_KIND_LABEL: Record<AreaKind, string> = {
  OUTDOOR: 'εξωτερικός',
  INDOOR: 'εσωτερικός',
  WET: 'υγρός χώρος',
};

const WET = /μπαν|μπάν|λουτρ|πισιν|πισίν|ντουζ|wc|τουαλ/i;
const OUTDOOR = /αυλ|βεραντ|βεράντ|εξωτερ|ταρατσ|ταράτσ|κηπ|κήπ|πεζοδρ|σκαλ|μπαλκον|μπαλκόν/i;

/** Το είδος του χώρου από το όνομά του. Πρόταση — ο χρήστης τη διορθώνει. */
export function guessAreaKind(name: string): AreaKind {
  const n = (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (WET.test(name) || WET.test(n)) return 'WET';
  if (OUTDOOR.test(name) || OUTDOOR.test(n)) return 'OUTDOOR';
  return 'INDOOR';
}

export type MigrationRoom = { id: string; name: string; floorM2: number; wallsM2: number };
export type MigrationLine = { id: string; roomId: string | null };
export type MigrationArea = { key: string; name: string; kind: AreaKind; floorM2: number; wallsM2: number; roomId: string | null };

const NETWORK_KEY = '__network__';
const GENERAL_KEY = '__general__';

/**
 * Από τις υπάρχουσες γραμμές και την κάτοψη, ποιοι χώροι πρέπει να φτιαχτούν και πού πάει κάθε γραμμή.
 * Τα ψευδο-κλειδιά δικτύου («net:…») ΔΕΝ είναι χώροι της κάτοψης — πάνε σε δικό τους χώρο, αλλιώς
 * η μετάβαση γεννά έναν χώρο ανά καλώδιο.
 */
export function planAreaMigration(input: {
  lines: MigrationLine[];
  rooms: MigrationRoom[];
  optionChoices: Record<string, string>;
}): { areas: MigrationArea[]; lineArea: Record<string, string>; optionChoices: Record<string, string> } {
  const byKey = new Map<string, MigrationArea>();
  const lineArea: Record<string, string> = {};

  const add = (key: string, make: () => MigrationArea) => {
    if (!byKey.has(key)) byKey.set(key, make());
    return key;
  };

  // Πρώτα οι χώροι της κάτοψης, με τη σειρά της — κρατιούνται ακόμη κι αν δεν έχουν γραμμές.
  for (const r of input.rooms) {
    add(r.id, () => ({ key: r.id, name: r.name, kind: guessAreaKind(r.name), floorM2: r.floorM2, wallsM2: r.wallsM2, roomId: r.id }));
  }

  for (const l of input.lines) {
    const rid = l.roomId;
    if (isNetworkKey(rid)) {
      lineArea[l.id] = add(NETWORK_KEY, () => ({ key: NETWORK_KEY, name: 'Δίκτυα', kind: 'INDOOR', floorM2: 0, wallsM2: 0, roomId: null }));
      continue;
    }
    if (rid && byKey.has(rid)) {
      lineArea[l.id] = rid;
      continue;
    }
    if (rid) {
      // Χώρος που η γραμμή επικαλείται αλλά η κάτοψη δεν έχει πια: κρατιέται για να μη χαθεί η ομαδοποίηση.
      lineArea[l.id] = add(rid, () => ({ key: rid, name: rid, kind: 'INDOOR', floorM2: 0, wallsM2: 0, roomId: rid }));
      continue;
    }
    lineArea[l.id] = add(GENERAL_KEY, () => ({ key: GENERAL_KEY, name: 'Γενικά', kind: 'INDOOR', floorM2: 0, wallsM2: 0, roomId: null }));
  }

  // Οι επιλογές Α/Β του πελάτη αλλάζουν κλειδί μόνο όπου υπάρχει πραγματικά χώρος να δείξουν.
  const optionChoices: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.optionChoices)) {
    const roomId = k.startsWith('room:') ? k.slice(5) : null;
    optionChoices[roomId && byKey.has(roomId) ? `area:${roomId}` : k] = v;
  }

  return { areas: [...byKey.values()], lineArea, optionChoices };
}

export type OrderableWork = { id: string; dependsOn: string[] };

/**
 * Σειρά εκτέλεσης των εργασιών. Επιστρέφει κύκλο αντί να κολλήσει: ο χρήστης μπορεί να γράψει
 * «Α μετά το Β» και «Β μετά το Α» χωρίς να το καταλάβει.
 */
export function orderWorks(works: OrderableWork[]): { order: string[]; cycle: string[] | null } {
  const ids = new Set(works.map((w) => w.id));
  const deps = new Map(works.map((w) => [w.id, w.dependsOn.filter((d) => ids.has(d) && d !== w.id)]));
  const order: string[] = [];
  const done = new Set<string>();
  const path: string[] = [];
  const onPath = new Set<string>();
  let cycle: string[] | null = null;

  const visit = (id: string): void => {
    if (done.has(id) || cycle) return;
    if (onPath.has(id)) {
      cycle = [...path.slice(path.indexOf(id)), id];
      return;
    }
    onPath.add(id);
    path.push(id);
    for (const d of deps.get(id) ?? []) visit(d);
    path.pop();
    onPath.delete(id);
    done.add(id);
    order.push(id);
  };

  for (const w of works) visit(w.id);
  return cycle ? { order: [], cycle } : { order, cycle: null };
}
