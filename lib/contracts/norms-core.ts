// Πρότυπα κατανάλωσης — καθαρή λογική.
import { lineQtyWithWaste } from '@/lib/install-recipes-core';

/**
 * Πρότυπο από γραμμή συνταγής: ±25% γύρω από την ποσότητα που ΠΑΡΑΓΓΕΛΝΕΤΑΙ ανά τετραγωνικό
 * (με τη φύρα μέσα — η γραμμή της προσφοράς υπολογίζεται έτσι, αλλιώς κάθε σύγκριση θα έβγαζε
 * υπερβολή). Είναι η αδύναμη πηγή: ένα φυλλάδιο κατασκευαστή τη διορθώνει.
 */
export function normFromRecipeLine(line: { qtyPerSqm: number; wastePct: number }): { minPerSqm: number; maxPerSqm: number } | null {
  const q = lineQtyWithWaste(line);
  if (!(q > 0)) return null;
  return { minPerSqm: Math.round(q * 0.75 * 1000) / 1000, maxPerSqm: Math.round(q * 1.25 * 1000) / 1000 };
}
