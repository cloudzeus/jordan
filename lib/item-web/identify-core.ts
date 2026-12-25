// lib/item-web/identify-core.ts — ΚΑΘΑΡΟ. Η μορφή της «ταυτότητας» ενός είδους όπως τη γυρίζει η
// αναζήτηση (barcode, κωδ. εργοστασίου, μάρκα, κατασκευαστής) και οι έλεγχοι που αποτρέπουν να
// μπει λάθος τιμή: κάθε πρόταση θέλει πηγή που όντως επέστρεψε η αναζήτηση, και το barcode πρέπει
// να περνά το ψηφίο ελέγχου του — ένα «σχεδόν σωστό» EAN είναι χειρότερο από κανένα.
import { z } from 'zod';
import { publicHttpsUrl, type Source } from './core';

export const IDENTITY_FIELDS = ['barcode', 'factoryCode', 'brand', 'manufacturer'] as const;
export type IdentityField = (typeof IDENTITY_FIELDS)[number];

export type IdentityProposal = {
  field: IdentityField;
  value: string;
  sourceUrl: string;
  sourceTitle: string;
  evidence: string;
};

const Raw = z.object({
  field: z.preprocess((v) => String(v ?? '').trim(), z.string()),
  value: z.preprocess((v) => String(v ?? '').trim().slice(0, 128), z.string()),
  sourceUrl: z.preprocess((v) => String(v ?? '').trim(), z.string()),
  evidence: z.preprocess((v) => String(v ?? '').trim().slice(0, 400), z.string()),
});

export const identityAnswer = z.object({
  note: z.preprocess((v) => String(v ?? '').trim().slice(0, 900), z.string()),
  fields: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(z.unknown())),
  group: z.preprocess((v) => String(v ?? '').trim().slice(0, 128), z.string()).optional(),
});

/** EAN-8/13, UPC-A/E, GTIN-14: μόνο ψηφία και σωστό ψηφίο ελέγχου (modulo 10). */
export function isValidGtin(raw: string): boolean {
  const d = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(d) || ![8, 12, 13, 14].includes(d.length)) return false;
  const digits = [...d].map(Number);
  const check = digits.pop()!;
  // Από δεξιά προς τα αριστερά: βάρος 3 στην πρώτη θέση, 1 στην επόμενη, εναλλάξ.
  const sum = digits.reverse().reduce((acc, n, i) => acc + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Σύγκριση ονομάτων χωρίς τόνους, κεφαλαία ή σημεία στίξης: «Cemher S.L.» = «cemher sl». */
export const normalizeName = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9α-ω]+/gi, '');

/** Η επιλογή του μητρώου που αντιστοιχεί στο όνομα, αν υπάρχει. */
export function matchOption<T extends { id: string; name: string }>(value: string, opts: T[]): T | null {
  const n = normalizeName(value);
  if (!n) return null;
  return opts.find((o) => normalizeName(o.name) === n) ?? null;
}

/** Σύγκριση κωδικών χωρίς κενά, παύλες και σημεία στίξης. */
const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * Κρατά μόνο προτάσεις με τιμή, αυτούσιο απόσπασμα και πηγή που ΟΝΤΩΣ επέστρεψε η αναζήτηση,
 * μία ανά πεδίο (η πρώτη κερδίζει). Ένα barcode που δεν περνά το ψηφίο ελέγχου πέφτει, και ένας
 * κωδικός που ΔΕΝ φαίνεται μέσα στο απόσπασμα πέφτει κι αυτός: αν δεν τον βλέπουμε στην πηγή,
 * δεν τον έχουμε επιβεβαιώσει.
 */
export function groundedIdentity(raw: unknown[], sources: Source[]): IdentityProposal[] {
  const out: IdentityProposal[] = [];
  for (const r of raw) {
    const v = Raw.safeParse(r);
    if (!v.success) continue;
    const field = IDENTITY_FIELDS.find((f) => f === v.data.field);
    if (!field || out.some((o) => o.field === field)) continue;
    if (!v.data.value || !v.data.evidence) continue;
    const url = publicHttpsUrl(v.data.sourceUrl);
    if (!url) continue;
    const source = sources.find((s) => s.url === url);
    if (!source) continue;
    const value = field === 'barcode' ? v.data.value.replace(/[\s-]/g, '') : v.data.value;
    if (field === 'barcode' && !isValidGtin(value)) continue;
    if ((field === 'barcode' || field === 'factoryCode') && !bare(v.data.evidence).includes(bare(value))) continue;
    out.push({ field, value, sourceUrl: url, sourceTitle: source.title, evidence: v.data.evidence });
  }
  return out;
}
