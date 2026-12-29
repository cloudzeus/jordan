// Κιλά και κυβικά μιας παραγγελίας, για να ζητάμε προσφορά μεταφορικών.
//
// Τα στοιχεία έρχονται από το μητρώο ειδών (MTRL του SoftOne, καθρέφτης `SoftoneItem`): βάρη σε kg
// και όγκος σε m³ ανά ΒΑΣΙΚΗ μονάδα, διαστάσεις σε mm. Το μητρώο είναι σχεδόν άδειο σε αυτά, οπότε
// δύο πράγματα έχουν σημασία: (α) να βγάζουμε ό,τι μπορεί να βγει μόνο του, (β) να λέμε ΡΗΤΑ τι
// λείπει αντί να παρουσιάζουμε ένα σύνολο που μοιάζει πλήρες ενώ δεν είναι.

/** Χωρίς τόνους και κεφαλαία, για να ταιριάζει «Κιλά», «ΚΙΛΑ», «κιλα». */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const KG_UNITS = ['κιλα', 'kg', 'kgr'];
const LITRE_UNITS = ['λιτρα', 'lt', 'l', 'litre'];

export type ShippingItem = {
  name: string;
  /** Η βασική μονάδα του είδους, όπως τη δείχνει το μητρώο («Κιλά», «Τεμάχια», «Λίτρα»…). */
  unit: string | null;
  weight: number | null;      // καθαρό, kg ανά μονάδα
  grossWeight: number | null; // μικτό, kg ανά μονάδα — αυτό ταξιδεύει
  volume: number | null;      // m³ ανά μονάδα
  dim1: number | null;        // mm
  dim2: number | null;
  dim3: number | null;
};

/** Από πού βγήκε ο αριθμός — ώστε να μη μοιάζει μετρημένο ό,τι απλώς συμπεράναμε. */
export type LoadSource = 'gross' | 'net' | 'unit' | 'volume' | 'dims';

export const SOURCE_LABEL: Record<LoadSource, string> = {
  gross: 'μικτό βάρος',
  net: 'καθαρό βάρος',
  unit: 'από τη μονάδα',
  volume: 'όγκος',
  dims: 'από τις διαστάσεις',
};

const round = (n: number, d = 3) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

/** kg ανά μία βασική μονάδα, και από πού το ξέρουμε. `null` = δεν ξέρουμε. */
export function kgPerUnit(i: ShippingItem): { value: number; source: LoadSource } | null {
  if (i.grossWeight && i.grossWeight > 0) return { value: i.grossWeight, source: 'gross' };
  if (i.weight && i.weight > 0) return { value: i.weight, source: 'net' };
  // Είδος που μετριέται με το κιλό ζυγίζει ένα κιλό η μονάδα του — δεν χρειάζεται καταχώριση.
  if (i.unit && KG_UNITS.includes(norm(i.unit))) return { value: 1, source: 'unit' };
  return null;
}

/** m³ ανά μία βασική μονάδα. Το λίτρο ΕΙΝΑΙ 0,001 m³ — ταυτότητα, όχι εκτίμηση. */
export function m3PerUnit(i: ShippingItem): { value: number; source: LoadSource } | null {
  if (i.volume && i.volume > 0) return { value: i.volume, source: 'volume' };
  if (i.dim1 && i.dim2 && i.dim3 && i.dim1 > 0 && i.dim2 > 0 && i.dim3 > 0) {
    return { value: round((i.dim1 * i.dim2 * i.dim3) / 1e9, 6), source: 'dims' };
  }
  if (i.unit && LITRE_UNITS.includes(norm(i.unit))) return { value: 0.001, source: 'unit' };
  return null;
}

export type LoadRow = {
  name: string;
  qty: number;
  unit: string | null;
  kg: number | null;
  kgSource: LoadSource | null;
  m3: number | null;
  m3Source: LoadSource | null;
};

export type ShippingLoad = {
  rows: LoadRow[];
  /** Σύνολα ΜΟΝΟ από όσα ξέρουμε. */
  kg: number;
  m3: number;
  /** Ονόματα ειδών χωρίς στοιχείο — το σύνολο είναι μικρότερο από το πραγματικό. */
  missingKg: string[];
  missingM3: string[];
  /** true όταν κάθε είδος έδωσε και τα δύο: μόνο τότε το φορτίο είναι πλήρες. */
  complete: boolean;
};

/**
 * Το φορτίο μιας λίστας γραμμών. Οι ποσότητες είναι στη ΒΑΣΙΚΗ μονάδα του είδους — την ίδια που
 * βγάζουν οι συνταγές και ο προϋπολογισμός έργου.
 */
export function shippingLoad(lines: { qty: number; item: ShippingItem }[]): ShippingLoad {
  const rows: LoadRow[] = [];
  const missingKg: string[] = [];
  const missingM3: string[] = [];
  let kg = 0;
  let m3 = 0;
  for (const { qty, item } of lines) {
    const q = Number.isFinite(qty) && qty > 0 ? qty : 0;
    const w = kgPerUnit(item);
    const v = m3PerUnit(item);
    if (!w && !missingKg.includes(item.name)) missingKg.push(item.name);
    if (!v && !missingM3.includes(item.name)) missingM3.push(item.name);
    if (w) kg += q * w.value;
    if (v) m3 += q * v.value;
    rows.push({
      name: item.name, qty: q, unit: item.unit,
      kg: w ? round(q * w.value, 2) : null, kgSource: w?.source ?? null,
      m3: v ? round(q * v.value, 4) : null, m3Source: v?.source ?? null,
    });
  }
  return {
    rows, kg: round(kg, 2), m3: round(m3, 4), missingKg, missingM3,
    complete: missingKg.length === 0 && missingM3.length === 0,
  };
}
