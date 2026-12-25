// lib/contracts/knowhow-core.ts — ΚΑΘΑΡΗ λογική τεχνογνωσίας (χωρίς DB): τι ρωτάμε τη μηχανή
// αναζήτησης για μια εργασία, και πώς μια σημείωση γίνεται έγγραφο του ευρετηρίου του βοηθού.
import type { KnowledgeDoc } from '@/lib/assistant/indexer';

/** Από πού ήρθε η γνώση: φύλλο προϊόντος, ο ιδιοκτήτης, ή το συνεργείο στο έργο. */
export const KNOWHOW_KINDS = ['DATASHEET', 'OWNER', 'FIELD'] as const;
export type KnowhowKind = (typeof KNOWHOW_KINDS)[number];
export const KNOWHOW_LABEL: Record<KnowhowKind, string> = {
  DATASHEET: 'Από επίσημη πηγή',
  OWNER: 'Από τον ιδιοκτήτη',
  FIELD: 'Από το έργο',
};

export type KnowhowNoteLike = {
  id: string;
  kind: KnowhowKind;
  title: string;
  body: string;
  materialKind: string | null;
  areaKind: string | null;
  tags: string[];
  sourceUrl: string | null;
};

export type KnowhowWork = {
  name: string;
  materialKind: string | null;
  materials: { name: string }[];
  areaKind: string | null;
};

const MATERIAL_EL: Record<string, string> = { TILE: 'πλακάκι', STONE: 'πέτρα', CEMENT_MORTAR: 'τσιμεντοκονία', MOSAIC: 'μωσαϊκό' };
const AREA_EL: Record<string, string> = { OUTDOOR: 'εξωτερικός χώρος', INDOOR: 'εσωτερικός χώρος', WET: 'υγρός χώρος' };

/** Το ερώτημα που ψάχνει γνώση για μια εργασία: τι υλικό, ποια είδη, σε τι χώρο. */
export function knowhowQuery(work: KnowhowWork): string {
  const parts = [
    work.name.trim(),
    work.materialKind ? MATERIAL_EL[work.materialKind] ?? work.materialKind : null,
    ...work.materials.slice(0, 6).map((m) => m.name.trim()).filter(Boolean),
    work.areaKind ? AREA_EL[work.areaKind] ?? work.areaKind : null,
  ].filter((x): x is string => !!x);
  return [...new Set(parts)].join(' · ');
}

/** Σημείωση → έγγραφο ευρετηρίου. Χωρίς σώμα δεν ευρετηριάζεται (δεν έχει τι να πει). */
export function knowhowDoc(n: KnowhowNoteLike): KnowledgeDoc | null {
  const body = n.body.trim();
  if (!body) return null;
  return {
    source: 'knowhow',
    refKey: `knowhow:${n.id}`,
    title: n.title.trim() || 'Τεχνογνωσία',
    body: [body, n.sourceUrl ? `Πηγή: ${n.sourceUrl}` : null].filter(Boolean).join('\n\n'),
    url: n.sourceUrl,
    meta: { kind: n.kind, origin: KNOWHOW_LABEL[n.kind], materialKind: n.materialKind, areaKind: n.areaKind, sourceUrl: n.sourceUrl },
    extra: [...n.tags, n.materialKind, n.areaKind].filter((x): x is string => !!x),
  };
}
