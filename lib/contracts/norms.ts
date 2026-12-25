import 'server-only';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { RECIPE_KINDS, RECIPE_LINE_ROLES, type RecipeKind, type RecipeLineRole } from '@/lib/install-recipes-core';
import { normFromRecipeLine } from './norms-core';

export type MaterialNormDTO = {
  id: string;
  mtrl: number | null;
  kind: RecipeKind | null;
  role: RecipeLineRole;
  minPerSqm: number | null;
  maxPerSqm: number | null;
  unit: string | null;
  source: 'RECIPE' | 'DATASHEET' | 'OWNER' | 'HISTORY';
  sourceUrl: string | null;
  sourceQuote: string | null;
  note: string | null;
};

const dto = (n: {
  id: string; mtrl: number | null; kind: string | null; role: string; minPerSqm: number | null; maxPerSqm: number | null;
  unit: string | null; source: string; sourceUrl: string | null; sourceQuote: string | null; note: string | null;
}): MaterialNormDTO => ({ ...n, kind: n.kind as RecipeKind | null, role: n.role as RecipeLineRole, source: n.source as MaterialNormDTO['source'] });

const SELECT = {
  id: true, mtrl: true, kind: true, role: true, minPerSqm: true, maxPerSqm: true,
  unit: true, source: true, sourceUrl: true, sourceQuote: true, note: true,
} as const;

/**
 * Τα πρότυπα που ισχύουν για μια τοποθέτηση: όσα αφορούν τα συγκεκριμένα είδη της, και όσα
 * ισχύουν γενικά για αυτό το είδος υλικού. Το ειδικό υπερισχύει: μπαίνει τελευταίο στη λίστα.
 */
export async function normsFor(mtrls: number[], kind: RecipeKind): Promise<MaterialNormDTO[]> {
  const rows = await prisma.materialNorm.findMany({
    where: { OR: [{ kind }, ...(mtrls.length ? [{ mtrl: { in: mtrls } }] : [])] },
    select: SELECT,
  });
  return rows.map(dto).sort((a, b) => Number(a.mtrl != null) - Number(b.mtrl != null));
}

/**
 * Ο ρόλος κάθε είδους, όπως τον ξέρουμε από τις συνταγές και τα πρότυπα: χωρίς αυτόν ο έλεγχος
 * δεν μπορεί να πει «έβαλες πέτρα, όχι κόλλα» για γραμμές που δεν ήρθαν από συνταγή.
 */
export async function rolesFor(mtrls: number[]): Promise<Record<number, RecipeLineRole>> {
  if (!mtrls.length) return {};
  const [lines, norms] = await Promise.all([
    prisma.installRecipeLine.findMany({ where: { mtrl: { in: mtrls }, role: { not: 'OTHER' } }, select: { mtrl: true, role: true } }),
    prisma.materialNorm.findMany({ where: { mtrl: { in: mtrls } }, select: { mtrl: true, role: true } }),
  ]);
  const out: Record<number, RecipeLineRole> = {};
  for (const r of [...lines, ...norms]) if (r.mtrl != null) out[r.mtrl] = r.role as RecipeLineRole;
  return out;
}

export const normInput = z.object({
  id: z.string().min(1).max(64).nullish(),
  mtrl: z.coerce.number().int().positive().nullish().transform((v) => v ?? null),
  kind: z.enum(RECIPE_KINDS).nullish().transform((v) => v ?? null),
  role: z.enum(RECIPE_LINE_ROLES),
  minPerSqm: z.coerce.number().min(0).max(1e6).nullish().transform((v) => v ?? null),
  maxPerSqm: z.coerce.number().min(0).max(1e6).nullish().transform((v) => v ?? null),
  unit: z.string().trim().max(32).nullish().or(z.literal('')).transform((v) => v || null),
  source: z.enum(['RECIPE', 'DATASHEET', 'OWNER', 'HISTORY']),
  sourceUrl: z.string().trim().url().max(2000).nullish().or(z.literal('')).transform((v) => v || null),
  sourceQuote: z.string().trim().max(2000).nullish().or(z.literal('')).transform((v) => v || null),
  note: z.string().trim().max(2000).nullish().or(z.literal('')).transform((v) => v || null),
}).superRefine((n, ctx) => {
  if (n.mtrl == null && n.kind == null) ctx.addIssue({ code: 'custom', message: 'Το πρότυπο πρέπει να αφορά ένα είδος ή ένα είδος υλικού', path: ['kind'] });
  if (n.minPerSqm == null && n.maxPerSqm == null) ctx.addIssue({ code: 'custom', message: 'Δώστε τουλάχιστον ένα όριο', path: ['maxPerSqm'] });
  if (n.minPerSqm != null && n.maxPerSqm != null && n.maxPerSqm < n.minPerSqm) ctx.addIssue({ code: 'custom', message: 'Το μέγιστο είναι μικρότερο από το ελάχιστο', path: ['maxPerSqm'] });
});
export type NormInput = z.infer<typeof normInput>;

export async function upsertNorm(input: NormInput, userId: string): Promise<MaterialNormDTO> {
  const { id, ...data } = input;
  const row = id
    ? await prisma.materialNorm.update({ where: { id }, data, select: SELECT })
    : await prisma.materialNorm.create({ data: { ...data, createdById: userId }, select: SELECT });
  return dto(row);
}

export async function deleteNorm(id: string): Promise<void> {
  await prisma.materialNorm.delete({ where: { id } });
}

/**
 * Σπορά από τις συνταγές: κάθε γραμμή με ρόλο δίνει ένα πρότυπο ±25% για το είδος της. Είναι η
 * αφετηρία ώστε ο έλεγχος να λέει κάτι από την πρώτη μέρα· τα φυλλάδια το διορθώνουν μετά.
 * Δεν πειράζει πρότυπο που υπάρχει ήδη για το ίδιο είδος και ρόλο.
 */
export async function seedNormsFromRecipes(userId: string | null): Promise<number> {
  const lines = await prisma.installRecipeLine.findMany({
    where: { role: { not: 'OTHER' } },
    select: { mtrl: true, unit: true, qtyPerSqm: true, wastePct: true, role: true, recipe: { select: { name: true } } },
  });
  const existing = new Set(
    (await prisma.materialNorm.findMany({ where: { mtrl: { not: null } }, select: { mtrl: true, role: true } }))
      .map((n) => `${n.mtrl}:${n.role}`),
  );
  let made = 0;
  for (const l of lines) {
    const key = `${l.mtrl}:${l.role}`;
    if (existing.has(key)) continue;
    const limits = normFromRecipeLine(l);
    if (!limits) continue;
    await prisma.materialNorm.create({
      data: {
        mtrl: l.mtrl, role: l.role, unit: l.unit, ...limits, source: 'RECIPE',
        sourceQuote: `${l.qtyPerSqm}${l.unit ? ` ${l.unit}` : ''}/m² με φύρα ${l.wastePct}%`,
        note: `Από τη συνταγή «${l.recipe.name}»`, createdById: userId,
      },
    });
    existing.add(key);
    made++;
  }
  return made;
}
