import 'server-only';
import { prisma } from '@/lib/db';
import { listPartners } from '@/lib/partners';
import { mergeContacts } from '@/lib/contacts';
import type { TraderRecord } from '@/components/admin/traders-view';

/**
 * Διαβάζει τα μητρώα που ΕΠΙΤΡΕΠΕΤΑΙ να δει ο χρήστης και τα ενώνει. Το φιλτράρισμα γίνεται
 * εδώ, πριν την ένωση: χωρίς `partners.read` ο ρόλος ΣΥΝΕΡΓΑΤΗΣ δεν υπάρχει ούτε ως chip.
 */
export async function listContacts(opts: { traders: TraderRecord[]; canProspects: boolean; canPartners: boolean }) {
  const [prospects, partners] = await Promise.all([
    opts.canProspects
      ? prisma.prospect.findMany({
          orderBy: { name: 'asc' }, take: 1000,
          select: { id: true, name: true, afm: true, phone: true, email: true, city: true, address: true,
            zip: true, profession: true, doy: true, trdr: true, convertedAt: true, contactName: true },
        })
      : Promise.resolve([]),
    opts.canPartners ? listPartners() : Promise.resolve([]),
  ]);
  return mergeContacts(
    opts.traders,
    prospects.map((p) => ({ ...p, convertedAt: p.convertedAt?.toISOString() ?? null })),
    partners,
  );
}
