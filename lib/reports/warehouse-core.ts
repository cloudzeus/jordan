/** Τύποι και σύνολα για την αναφορά αποθήκης — καθαροί, χωρίς βάση, ώστε να ελέγχονται. */

export type WarehouseItemRow = {
  mtrl: number;
  code: string;
  name: string;
  unit: string | null;
  /** Ποσότητα ανά αποθήκη (κωδικός αποθήκης → ποσότητα). */
  byWhouse: Record<string, number>;
  qty: number;
  /** Μέσο κόστος αγοράς· όπου δεν υπάρχει αγορά, ο τιμοκατάλογος. */
  cost: number | null;
  costSource: 'purchases' | 'catalog' | null;
  value: number;
  /** Τελευταία κίνηση αγοράς ή πώλησης — για να ξεχωρίζει το στάσιμο. */
  lastMove: string | null;
};

export type WarehouseTotals = {
  items: number;
  /** Είδη με θετικό υπόλοιπο. */
  withStock: number;
  negative: number;
  /** Είδη με υπόλοιπο αλλά χωρίς γνωστό κόστος — η αξία τους λείπει από το σύνολο. */
  withoutCost: number;
  qty: number;
  value: number;
};

export type WarehouseReport = {
  warehouses: { id: string; name: string }[];
  rows: WarehouseItemRow[];
  totals: WarehouseTotals;
  /** Αξία και ποσότητα ανά αποθήκη. */
  perWhouse: { id: string; name: string; qty: number; value: number; items: number; negatives: number }[];
  asOf: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function warehouseTotals(rows: WarehouseItemRow[]): WarehouseTotals {
  const t: WarehouseTotals = { items: rows.length, withStock: 0, negative: 0, withoutCost: 0, qty: 0, value: 0 };
  for (const r of rows) {
    if (r.qty > 0) t.withStock += 1;
    if (r.qty < 0) t.negative += 1;
    if (r.qty !== 0 && r.cost == null) t.withoutCost += 1;
    t.qty += r.qty;
    t.value += r.value;
  }
  t.qty = r2(t.qty);
  t.value = r2(t.value);
  return t;
}
