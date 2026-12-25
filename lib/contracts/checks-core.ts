// Έλεγχος μιας τοποθέτησης — ΚΑΘΑΡΗ λογική, χωρίς βάση.
// Δύο ερωτήσεις που ο χρήστης δεν μπορεί να απαντήσει μόνος του σε κάθε προσφορά:
//   «τι λείπει;»     — έβαλες πέτρα, όχι κόλλα ή αρμούς.
//   «τι περισσεύει;» — 6 κιλά κόλλα το τετραγωνικό, όταν το φυλλάδιο λέει 4-5.

import { requiredRoles, ROLE_LABEL, type RecipeKind, type RecipeLineRole } from '@/lib/install-recipes-core';

export type WorkCheck = { level: 'MISSING' | 'HIGH' | 'LOW'; role: RecipeLineRole; text: string; source?: string };

export type CheckLine = { role: RecipeLineRole; qty: number; unit: string | null };
export type CheckNorm = {
  role: RecipeLineRole;
  minPerSqm: number | null;
  maxPerSqm: number | null;
  unit: string | null;
  source: 'RECIPE' | 'DATASHEET' | 'OWNER' | 'HISTORY';
  sourceQuote?: string | null;
};

const SOURCE_LABEL: Record<CheckNorm['source'], string> = {
  RECIPE: 'τη συνταγή μας',
  DATASHEET: 'το τεχνικό φυλλάδιο',
  OWNER: 'τον υπεύθυνο',
  HISTORY: 'προηγούμενες εγκαταστάσεις',
};

const nf = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 2 });

export function checkWork(input: {
  kind: RecipeKind;
  areaKind: 'OUTDOOR' | 'INDOOR' | 'WET';
  scope: string | null | undefined;
  floorM2: number;
  wallsM2: number;
  lines: CheckLine[];
  norms: CheckNorm[];
}): WorkCheck[] {
  const out: WorkCheck[] = [];
  const need = requiredRoles(input.kind, input.areaKind, input.scope);

  // Ποσότητα ανά ρόλο: πολλές γραμμές του ίδιου ρόλου (δύο κόλλες) μετρούν μαζί, ανά μονάδα.
  const byRole = new Map<RecipeLineRole, Map<string, number>>();
  for (const l of input.lines) {
    if (!(l.qty > 0)) continue;
    const u = l.unit ?? '';
    const m = byRole.get(l.role) ?? new Map<string, number>();
    m.set(u, (m.get(u) ?? 0) + l.qty);
    byRole.set(l.role, m);
  }

  for (const role of need) {
    if (!byRole.has(role)) out.push({ level: 'MISSING', role, text: `Λείπει: ${ROLE_LABEL[role].toLowerCase()}` });
  }

  // Η επιφάνεια αναφοράς είναι δάπεδο + τοίχοι· χωρίς τετραγωνικά δεν υπάρχει τίποτα να συγκριθεί.
  const m2 = input.floorM2 + input.wallsM2;
  if (m2 <= 0) return out;

  for (const n of input.norms) {
    const units = byRole.get(n.role);
    if (!units) continue;
    for (const [unit, qty] of units) {
      // Πρότυπο με μονάδα ισχύει μόνο για γραμμή ίδιας μονάδας: 5 κιλά δεν συγκρίνονται με 5 λίτρα.
      if (n.unit && n.unit !== unit) continue;
      const per = qty / m2;
      const from = SOURCE_LABEL[n.source];
      const quote = n.sourceQuote ? ` («${n.sourceQuote}»)` : '';
      const says = [n.minPerSqm, n.maxPerSqm].every((x) => x != null)
        ? `${nf.format(n.minPerSqm!)}–${nf.format(n.maxPerSqm!)}`
        : nf.format((n.maxPerSqm ?? n.minPerSqm)!);
      const found = `${nf.format(per)}${unit ? ` ${unit}` : ''}/m²`;
      if (n.maxPerSqm != null && per > n.maxPerSqm) {
        out.push({ level: 'HIGH', role: n.role, source: from, text: `Πολύ ${ROLE_LABEL[n.role].toLowerCase()}: ${found} — ${says} λέει ${from}${quote}` });
      } else if (n.minPerSqm != null && per < n.minPerSqm) {
        out.push({ level: 'LOW', role: n.role, source: from, text: `Λίγη ${ROLE_LABEL[n.role].toLowerCase()}: ${found} — ${says} λέει ${from}${quote}` });
      }
    }
  }
  return out;
}
