import type { TraderRecord } from '@/components/admin/traders-view';
// ΜΟΝΟ τύποι: τα δύο αρχεία είναι server-only, αλλά τα `import type` σβήνονται στο build.
import type { ProspectRow } from '@/lib/prospects';
import type { PartnerListRow } from '@/lib/partners';

/**
 * Πελατολόγιο — ένα μητρώο ανθρώπων και εταιριών.
 *
 * ΚΑΘΑΡΟ module: το φορτώνει και ο client (chips, πλακίδια, φίλτρα), οπότε δεν μπαίνει εδώ
 * τίποτα server-only. Η ανάγνωση από τη βάση ζει στο lib/contacts-list.ts.
 *
 * Τα δεδομένα μένουν εκεί που είναι (SoftoneTrader, Prospect, Partner)· εδώ ενώνονται μόνο
 * στην ΑΝΑΓΝΩΣΗ, με κλειδί το ΑΦΜ. Καμία migration, καμία δεύτερη αλήθεια δίπλα στο SoftOne.
 * Σχεδίαση: docs/superpowers/specs/2026-12-25-unified-contacts-design.md
 */

export type ContactRole = 'customer' | 'supplier' | 'prospect' | 'partner' | 'debtor' | 'creditor' | 'cash';

/** Σειρά εμφάνισης των chips — πρώτα ο ρόλος που δουλεύει ο κόσμος. */
const ROLE_ORDER: ContactRole[] = ['customer', 'supplier', 'prospect', 'partner', 'debtor', 'creditor', 'cash'];

export const ROLE_BY_SODTYPE: Record<number, ContactRole> = {
  13: 'customer', 12: 'supplier', 15: 'debtor', 16: 'creditor', 14: 'cash',
};

/** Ρόλοι που είναι δομή του SoftOne και δεν τους δουλεύει κανείς — μαζεύονται σε ένα πλακίδιο. */
export const RARE_ROLES: ReadonlySet<ContactRole> = new Set<ContactRole>(['debtor', 'creditor', 'cash']);

/**
 * Γραμμή του πελατολογίου. Είναι `TraderRecord` ώστε οι υπάρχουσες στήλες και το πάνελ να
 * δουλεύουν αυτούσια. Γραμμή ΧΩΡΙΣ καρτέλα SoftOne παίρνει `sodtype: 0` και αρνητικό `trdr`:
 * οι δύο αυτές τιμές είναι το σήμα ότι δεν υπάρχει TRDR να ρωτηθεί, και κάθε ενέργεια που
 * χρειάζεται καρτέλα φράζεται πάνω τους.
 */
export type ContactRow = TraderRecord & {
  roles: ContactRole[];
  /** Δεύτερη γραμμή κάτω από την επωνυμία — το «γιατί» της εγγραφής. */
  note: string | null;
  prospectId?: number;
  partnerId?: string;
  /**
   * Η ΠΛΗΡΗΣ τοπική εγγραφή, όταν υπάρχει. Την κουβαλά η γραμμή ώστε οι ενέργειες του
   * δυνητικού και του συνεργάτη να δουλεύουν μέσα στο πελατολόγιο, χωρίς δεύτερη σελίδα.
   */
  prospect?: ProspectRow;
  partner?: PartnerListRow;
};

export const hasSoftoneCard = (r: ContactRow) => r.sodtype !== 0;

/** Τα αρνητικά `trdr` των τοπικών εγγραφών δεν φεύγουν ποτέ προς το SoftOne. */
const PROSPECT_BASE = -1_000_000;
const PARTNER_BASE = -2_000_000;

/** ΑΦΜ ως κλειδί ένωσης: χωρίς κενά, τελείες και παύλες, κεφαλαία. Κενό = δεν ενώνεται. */
export function afmKey(afm: string | null | undefined): string | null {
  const clean = (afm ?? '').replace(/[\s.\-/]/g, '').toUpperCase();
  return clean.length >= 8 ? clean : null;
}

export type ProspectLite = ProspectRow;
export type PartnerLite = PartnerListRow;

/**
 * Ενώνει τα τρία μητρώα σε γραμμές με ρόλους.
 *
 * Κανόνες, με τη σειρά που εφαρμόζονται:
 *  1. Δύο εγγραφές με το ΙΔΙΟ ΑΦΜ είναι ο ίδιος άνθρωπος → μία γραμμή, πολλά chips.
 *  2. Χωρίς ΑΦΜ δεν ενώνεται τίποτα (η λιανική μένει ξεχωριστή — σωστό).
 *  3. Δυνητικός με `trdr` (έγινε πελάτης) ενώνεται και από εκεί, ακόμη κι αν λείπει το ΑΦΜ.
 *  4. Ποια καρτέλα δίνει τα στοιχεία της γραμμής: του πελάτη, γιατί είναι ο πολυπληθέστερος
 *     τύπος και το όνομα που ξέρει ο κόσμος· αλλιώς του προμηθευτή· αλλιώς η μικρότερη TRDR.
 */
export function mergeContacts(
  traders: TraderRecord[],
  prospects: ProspectLite[],
  partners: PartnerLite[],
): ContactRow[] {
  const rows: ContactRow[] = [];
  /** ΑΦΜ → θέση στο `rows`. */
  const byAfm = new Map<string, number>();
  /** TRDR → θέση στο `rows`, για τον κανόνα 3. */
  const byTrdr = new Map<number, number>();

  // Οι καρτέλες SoftOne πρώτες: δίνουν τη ραχοκοκαλιά και τα στοιχεία επικοινωνίας.
  const rank = (sodtype: number) => (sodtype === 13 ? 0 : sodtype === 12 ? 1 : 2);
  for (const t of [...traders].sort((a, b) => rank(a.sodtype) - rank(b.sodtype) || a.trdr - b.trdr)) {
    const role = ROLE_BY_SODTYPE[t.sodtype];
    const key = afmKey(t.afm);
    const at = key != null ? byAfm.get(key) : undefined;
    if (at != null) {
      const row = rows[at];
      if (role && !row.roles.includes(role)) row.roles.push(role);
      // Τα σκαναρίσματα μετριούνται ανά καρτέλα· η ενωμένη γραμμή τα αθροίζει.
      row.docCount = (row.docCount ?? 0) + (t.docCount ?? 0);
      byTrdr.set(t.trdr, at);
      continue;
    }
    const row: ContactRow = { ...t, roles: role ? [role] : [], note: null };
    rows.push(row);
    const i = rows.length - 1;
    if (key != null) byAfm.set(key, i);
    byTrdr.set(t.trdr, i);
  }

  for (const p of prospects) {
    const key = afmKey(p.afm);
    const at = (key != null ? byAfm.get(key) : undefined) ?? (p.trdr != null ? byTrdr.get(p.trdr) : undefined);
    if (at != null) {
      const row = rows[at];
      // Δυνητικός που ΕΓΙΝΕ πελάτης δεν είναι πια δυνητικός — ο ρόλος είναι τωρινή κατάσταση.
      if (p.convertedAt == null && !row.roles.includes('prospect')) row.roles.push('prospect');
      row.prospectId = p.id;
      row.prospect = p;
      continue;
    }
    rows.push({
      trdr: PROSPECT_BASE - p.id, sodtype: 0, kind: 'Δυνητικός', code: '', name: p.name,
      afm: p.afm, doy: p.doy, profession: p.profession, address: p.address, district: null,
      zip: p.zip, city: p.city, phone: p.phone, phone2: null, fax: null, email: p.email,
      webpage: null, docCount: 0,
      roles: ['prospect'], note: p.contactName ? `υπόψη ${p.contactName}` : null, prospectId: p.id, prospect: p,
    });
    const i = rows.length - 1;
    if (key != null) byAfm.set(key, i);
  }

  for (const p of partners) {
    const key = afmKey(p.afm);
    const at = key != null ? byAfm.get(key) : undefined;
    if (at != null) {
      const row = rows[at];
      if (!row.roles.includes('partner')) row.roles.push('partner');
      row.partnerId = p.id;
      row.partner = p;
      if (!row.note) row.note = p.categoryName ?? p.specialty;
      continue;
    }
    rows.push({
      trdr: PARTNER_BASE - rows.length, sodtype: 0, kind: 'Συνεργάτης', code: '', name: p.name,
      afm: p.afm, doy: null, profession: p.categoryName ?? p.specialty, address: null, district: null, zip: null,
      city: p.city, phone: p.phone ?? p.mobile, phone2: p.phone ? p.mobile : null, fax: null,
      email: p.email, webpage: null, docCount: 0,
      roles: ['partner'], note: p.categoryName ?? p.specialty, partnerId: p.id, partner: p,
    });
    if (key != null) byAfm.set(key, rows.length - 1);
  }

  for (const r of rows) r.roles.sort((a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b));
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'el'));
}
