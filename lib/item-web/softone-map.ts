// lib/item-web/softone-map.ts — ΚΑΘΑΡΟ (τρέχει και στον browser). Αντιστοιχίζει τα χαρακτηριστικά
// που εγκρίθηκαν από την αναζήτηση web στα ΠΡΑΓΜΑΤΙΚΑ πεδία της καρτέλας MTRL:
//   • αριθμητικά → Καθαρό/Μικτό βάρος, Όγκος, Μήκος/Πλάτος/Ύψος (γράφονται με `editSoftoneItem`)
//   • μάρκα/κατασκευαστής → ΜΟΝΟ αν η τιμή ταιριάζει σε ΥΠΑΡΧΟΥΣΑ εγγραφή μητρώου (ποτέ νέα εγγραφή)
//   • ό,τι απομένει → γραμμές κειμένου στις Παρατηρήσεις (REMARKS)
// Οι μονάδες ΔΕΝ μετατρέπονται: ο αριθμός πάει όπως τον έδωσε η πηγή και ο χρήστης τον βλέπει με τη
// μονάδα του πριν επιβεβαιώσει. shortcut: χωρίς μετατροπή μονάδων, μπαίνει όταν ζητηθεί ρητά.
import type { Attribute } from './core';

export type NumberField = 'weight' | 'grossWeight' | 'volume' | 'dim1' | 'dim2' | 'dim3';
export type LookupField = 'brand' | 'manufacturer';
export type Opt = { id: string; name: string };
export type NumberHit = { field: NumberField; label: string; value: number; from: Attribute };
export type LookupHit = { field: LookupField; label: string; id: string; name: string; from: Attribute };
export type SoftonePlan = {
  numbers: NumberHit[];
  lookups: LookupHit[];
  /** Όσα πάνε ως κείμενο στις Παρατηρήσεις. */
  remarks: Attribute[];
  /** Μάρκα/κατασκευαστής που δεν βρέθηκε στο μητρώο — ενημερώνεται ο χρήστης, δεν γράφεται. */
  unknown: { label: string; value: string }[];
};

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('el').trim();

const RULES: { field: NumberField; label: string; test: RegExp }[] = [
  { field: 'grossWeight', label: 'Μικτό βάρος', test: /^(μικτ|μεικτ|μικτο|gross)/ },
  { field: 'weight', label: 'Καθαρό βάρος', test: /βαρος|^weight/ },
  { field: 'volume', label: 'Όγκος', test: /^ογκος|^volume/ },
  { field: 'dim1', label: 'Μήκος', test: /^μηκος|^length/ },
  { field: 'dim2', label: 'Πλάτος', test: /^πλατος|^width/ },
  { field: 'dim3', label: 'Ύψος', test: /^υψος|^height/ },
];

/** «1.234,5 kg» → 1234.5 · «25 kg» → 25 · «1.500» → 1500 (χιλιάδες) · χωρίς αριθμό → null. */
export function parseNumber(raw: string): number | null {
  const m = raw.replace(/[\s\u00a0]/g, '').match(/\d[\d.,]*/);
  if (!m) return null;
  let t = m[0].replace(/[.,]+$/, '');
  const dot = t.lastIndexOf('.');
  const comma = t.lastIndexOf(',');
  const dec = Math.max(dot, comma);
  if (dec >= 0) {
    const tail = t.slice(dec + 1);
    const onlySeparator = (dot < 0 || comma < 0) && t.indexOf(t[dec]) === dec;
    t = onlySeparator && tail.length === 3 ? t.replace(/[.,]/g, '') : `${t.slice(0, dec).replace(/[.,]/g, '')}.${tail}`;
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** «60 × 60 × 1 cm» → [60, 60, 1]. */
function triple(value: string): number[] | null {
  const parts = value.split(/[x×*]/i);
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map(parseNumber);
  return nums.every((n): n is number => n !== null) ? nums : null;
}

/** Ταίριασμα με υπάρχουσα εγγραφή μητρώου — μόνο όταν είναι μονοσήμαντο. */
export function matchOption(value: string, options: Opt[]): Opt | null {
  const v = fold(value);
  if (!v) return null;
  const exact = options.filter((o) => fold(o.name) === v);
  if (exact.length === 1) return exact[0];
  const partial = options.filter((o) => fold(o.name).includes(v) || v.includes(fold(o.name)));
  return partial.length === 1 ? partial[0] : null;
}

export function softonePlan(selected: Attribute[], options: { brands: Opt[]; manufacturers: Opt[] }): SoftonePlan {
  const plan: SoftonePlan = { numbers: [], lookups: [], remarks: [], unknown: [] };
  const taken = new Set<string>();
  const add = (field: NumberField, label: string, value: number, from: Attribute) => {
    if (taken.has(field)) return false;
    taken.add(field);
    plan.numbers.push({ field, label, value, from });
    return true;
  };
  for (const a of selected) {
    const name = fold(a.name);
    if (/διαστασ|dimension/.test(name)) {
      const dims = triple(a.value);
      if (dims) {
        const fields = [['dim1', 'Μήκος'], ['dim2', 'Πλάτος'], ['dim3', 'Ύψος']] as const;
        if (dims.every((v, i) => add(fields[i][0], fields[i][1], v, a))) continue;
      }
    }
    const rule = RULES.find((r) => r.test.test(name));
    if (rule) {
      const value = parseNumber(a.value);
      if (value !== null && add(rule.field, rule.label, value, a)) continue;
    }
    if (/^μαρκα|brand|κατασκευαστ|manufacturer/.test(name)) {
      const field: LookupField = /κατασκευαστ|manufacturer/.test(name) ? 'manufacturer' : 'brand';
      const label = field === 'manufacturer' ? 'Κατασκευαστής' : 'Μάρκα';
      const hit = matchOption(a.value, field === 'manufacturer' ? options.manufacturers : options.brands);
      if (hit) { plan.lookups.push({ field, label, id: hit.id, name: hit.name, from: a }); continue; }
      plan.unknown.push({ label, value: a.value });
    }
    plan.remarks.push(a);
  }
  return plan;
}

/** Οι Παρατηρήσεις όπως θα γραφτούν: το υπάρχον κείμενο + όσες γραμμές λείπουν. */
export function remarksText(current: string | null, lines: Attribute[], max = 2000): string {
  const existing = (current ?? '').trim();
  const added = lines
    .map((a) => `${a.name.trim()}: ${a.value.trim()}${a.unit?.trim() ? ` ${a.unit.trim()}` : ''}`)
    .filter((line) => !existing.includes(line));
  return [existing, ...added].filter(Boolean).join('\n').slice(0, max);
}
