import 'server-only';
import { listPartners } from '@/lib/partners';
import { listProspects } from '@/lib/prospects';
import { mergeContacts } from '@/lib/contacts';
import type { TraderRecord } from '@/components/admin/traders-view';

/**
 * Διαβάζει τα μητρώα που ΕΠΙΤΡΕΠΕΤΑΙ να δει ο χρήστης και τα ενώνει. Το φιλτράρισμα γίνεται
 * εδώ, πριν την ένωση: χωρίς `partners.read` ο ρόλος ΣΥΝΕΡΓΑΤΗΣ δεν υπάρχει ούτε ως chip.
 */
export async function listContacts(opts: { traders: TraderRecord[]; canProspects: boolean; canPartners: boolean }) {
  const [prospects, partners] = await Promise.all([
    opts.canProspects ? listProspects() : Promise.resolve([]),
    opts.canPartners ? listPartners() : Promise.resolve([]),
  ]);
  return mergeContacts(opts.traders, prospects, partners);
}
