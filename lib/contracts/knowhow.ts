// lib/contracts/knowhow.ts — SERVER. Η τεχνογνωσία της εταιρίας: ό,τι μαθαίνουμε από επίσημες πηγές,
// από τον ιδιοκτήτη ή από το έργο, γραμμένο μία φορά και προτεινόμενο στην εργασία που ταιριάζει.
// Η αναζήτηση γίνεται με την ΥΠΑΡΧΟΥΣΑ μηχανή του βοηθού (AssistantChunk), όχι με δικό της ευρετήριο.
import 'server-only';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { searchKnowledge } from '@/lib/assistant/search';
import { syncAssistantChunk } from '@/lib/assistant/indexer';
import { RECIPE_KINDS } from '@/lib/install-recipes-core';
import { KNOWHOW_KINDS, knowhowQuery, type KnowhowWork } from './knowhow-core';

export const knowhowInput = z.object({
  kind: z.enum(KNOWHOW_KINDS).default('OWNER'),
  title: z.string().trim().min(1, 'Δώστε τίτλο').max(200),
  body: z.string().trim().min(1, 'Γράψτε τι ξέρουμε').max(8000),
  materialKind: z.enum(RECIPE_KINDS).nullish().transform((v) => v ?? null),
  areaKind: z.enum(['OUTDOOR', 'INDOOR', 'WET']).nullish().transform((v) => v ?? null),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  sourceUrl: z.string().trim().url().max(500).nullish().transform((v) => v ?? null),
  sourceTitle: z.string().trim().max(200).nullish().transform((v) => v ?? null),
  mtrl: z.number().int().positive().nullish().transform((v) => v ?? null),
  contractId: z.string().max(64).nullish().transform((v) => v ?? null),
  taskId: z.string().max(64).nullish().transform((v) => v ?? null),
});
export type KnowhowInput = z.infer<typeof knowhowInput>;

/** Γράφει μια γνώση και την περνά αμέσως στο ευρετήριο, ώστε να βρίσκεται στην επόμενη εργασία. */
export async function saveKnowhow(raw: unknown, userId: string) {
  const input = knowhowInput.parse(raw);
  const n = await prisma.knowhowNote.create({ data: { ...input, createdById: userId } });
  await syncAssistantChunk(`knowhow:${n.id}`, userId).catch((e) => console.error('[knowhow] index', e));
  return n;
}

export type KnowhowHit = { id: string; title: string; body: string; url: string | null; kind: string; score: number };

/** Οι σχετικές γνώσεις για μια εργασία — νόημα, όχι λέξεις-κλειδιά. */
export async function relevantKnowhow(work: KnowhowWork, limit = 5): Promise<KnowhowHit[]> {
  const q = knowhowQuery(work);
  if (!q) return [];
  const hits = await searchKnowledge(q, { sources: ['knowhow'], limit });
  const ids = hits.map((h) => h.refKey.slice('knowhow:'.length)).filter(Boolean);
  if (!ids.length) return [];
  const rows = await prisma.knowhowNote.findMany({ where: { id: { in: ids } }, select: { id: true, kind: true, title: true, body: true, sourceUrl: true } });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return hits
    .map((h) => {
      const r = byId.get(h.refKey.slice('knowhow:'.length));
      return r ? { id: r.id, title: r.title, body: r.body, url: r.sourceUrl, kind: r.kind as string, score: h.score } : null;
    })
    .filter((x): x is KnowhowHit => !!x);
}
