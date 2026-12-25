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
