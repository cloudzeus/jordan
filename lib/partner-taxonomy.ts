import 'server-only';
import { z } from 'zod';
import { prisma } from '@/lib/db';

/** Οι δύο λίστες που κρατά ο χρήστης: κατηγορίες συνεργατών και εργασίες. */
export type PartnerTaxonomy = {
  categories: { id: string; name: string; color: string | null }[];
  works: { id: string; name: string }[];
};

export async function partnerTaxonomy(): Promise<PartnerTaxonomy> {
  const [categories, works] = await Promise.all([
    prisma.partnerCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, color: true } }),
    prisma.workType.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true } }),
  ]);
  return { categories, works };
}

export const taxonomyInput = z.object({
  kind: z.enum(['category', 'work']),
  name: z.string().trim().min(2, 'Πολύ σύντομο όνομα').max(80),
});

/**
 * Προσθήκη στη λίστα από την ίδια τη φόρμα. Ίδιο όνομα ⇒ επιστρέφει την υπάρχουσα
 * εγγραφή αντί για σφάλμα: ο χρήστης θέλει την κατηγορία, όχι μάθημα για τα διπλότυπα.
 * Μπαίνει στο τέλος της λίστας (sortOrder = max + 10).
 */
export async function addTaxonomyEntry(input: z.infer<typeof taxonomyInput>) {
  const name = input.name.trim();
  if (input.kind === 'category') {
    const found = await prisma.partnerCategory.findUnique({ where: { name }, select: { id: true, name: true, color: true } });
    if (found) return found;
    const last = await prisma.partnerCategory.findFirst({ orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
    return prisma.partnerCategory.create({ data: { name, sortOrder: (last?.sortOrder ?? 0) + 10 }, select: { id: true, name: true, color: true } });
  }
  const found = await prisma.workType.findUnique({ where: { name }, select: { id: true, name: true } });
  if (found) return found;
  const last = await prisma.workType.findFirst({ orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
  return prisma.workType.create({ data: { name, sortOrder: (last?.sortOrder ?? 0) + 10 }, select: { id: true, name: true } });
}
