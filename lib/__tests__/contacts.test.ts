// lib/__tests__/contacts.test.ts
// Η ένωση των μητρώων (SoftOne, δυνητικοί, συνεργάτες) σε γραμμές με ρόλους. Καθαρή συνάρτηση,
// χωρίς βάση — ελέγχεται ο κανόνας του ΑΦΜ και οι περιπτώσεις που δεν πρέπει να ενωθούν.
import { describe, it, expect } from 'vitest';

import { mergeContacts, afmKey, type ContactRow } from '@/lib/contacts';
import type { TraderRecord } from '@/components/admin/traders-view';

const trader = (o: Partial<TraderRecord> & { trdr: number; sodtype: number }): TraderRecord => ({
  kind: '', code: String(o.trdr), name: `Καρτέλα ${o.trdr}`, afm: null, doy: null, profession: null,
  address: null, district: null, zip: null, city: null, phone: null, phone2: null, fax: null,
  email: null, webpage: null, docCount: 0, ...o,
});
const prospect = (id: number, o: Record<string, unknown> = {}) => ({
  id, name: `Δυνητικός ${id}`, afm: null, phone: null, email: null, city: null, address: null,
  zip: null, profession: null, doy: null, trdr: null, convertedAt: null, contactName: null, ...o,
} as Parameters<typeof mergeContacts>[1][number]);
const partner = (id: string, o: Record<string, unknown> = {}) => ({
  id, name: `Συνεργάτης ${id}`, afm: null, phone: null, mobile: null, email: null, city: null,
  specialty: null, isActive: true, ...o,
} as Parameters<typeof mergeContacts>[2][number]);

const find = (rows: ContactRow[], name: string) => rows.find((r) => r.name === name)!;

describe('afmKey', () => {
  it('καθαρίζει κενά, τελείες και παύλες', () => {
    expect(afmKey(' 094.014-201 ')).toBe('094014201');
    expect(afmKey('fr28840689079')).toBe('FR28840689079');
  });
  it('δεν δίνει κλειδί σε κενό ή πολύ κοντό ΑΦΜ', () => {
    expect(afmKey(null)).toBeNull();
    expect(afmKey('')).toBeNull();
    expect(afmKey('1234')).toBeNull();
  });
});

describe('mergeContacts', () => {
  it('ενώνει δύο καρτέλες με το ίδιο ΑΦΜ σε μία γραμμή με δύο ρόλους', () => {
    const rows = mergeContacts([
      trader({ trdr: 1, sodtype: 12, afm: '094014201', name: 'ΚΕΡΑΜΙΚΗ ΑΕ', docCount: 2 }),
      trader({ trdr: 2, sodtype: 13, afm: '094.014.201', name: 'ΚΕΡΑΜΙΚΗ ΑΤΤΙΚΗΣ ΑΕ', docCount: 3 }),
    ], [], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].roles).toEqual(['customer', 'supplier']);
    // Τα στοιχεία της γραμμής έρχονται από την καρτέλα ΠΕΛΑΤΗ, όχι από τη μικρότερη TRDR.
    expect(rows[0].name).toBe('ΚΕΡΑΜΙΚΗ ΑΤΤΙΚΗΣ ΑΕ');
    expect(rows[0].trdr).toBe(2);
    // Τα σκαναρίσματα και των δύο καρτελών μετριούνται στη γραμμή.
    expect(rows[0].docCount).toBe(5);
  });

  it('δεν ενώνει γραμμές χωρίς ΑΦΜ — η λιανική μένει ξεχωριστή', () => {
    const rows = mergeContacts([
      trader({ trdr: 1, sodtype: 13, name: 'ΜΑΡΙΑ Κ.' }),
      trader({ trdr: 2, sodtype: 13, name: 'ΓΙΩΡΓΟΣ Π.' }),
    ], [], []);
    expect(rows).toHaveLength(2);
  });

  it('ο δυνητικός με ίδιο ΑΦΜ γίνεται ρόλος πάνω στην υπάρχουσα γραμμή', () => {
    const rows = mergeContacts(
      [trader({ trdr: 1, sodtype: 13, afm: '045612378', name: 'ΓΡΑΦΕΙΟ ΛΑΜΠΡΟΥ' })],
      [prospect(7, { afm: '045612378' })], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].roles).toEqual(['customer', 'prospect']);
    expect(rows[0].prospectId).toBe(7);
  });

  it('ο δυνητικός που ΕΓΙΝΕ πελάτης δεν κρατά το chip — ο ρόλος είναι τωρινή κατάσταση', () => {
    const rows = mergeContacts(
      [trader({ trdr: 9, sodtype: 13, afm: '045612378', name: 'ΓΡΑΦΕΙΟ ΛΑΜΠΡΟΥ' })],
      [prospect(7, { afm: '045612378', trdr: 9, convertedAt: '2026-12-01T00:00:00.000Z' })], []);
    expect(rows[0].roles).toEqual(['customer']);
    expect(rows[0].prospectId).toBe(7);
  });

  it('ενώνει τον δυνητικό από το trdr ακόμη κι όταν λείπει το ΑΦΜ', () => {
    const rows = mergeContacts(
      [trader({ trdr: 9, sodtype: 13, name: 'ΠΕΛΑΤΗΣ' })],
      [prospect(7, { trdr: 9 })], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].prospectId).toBe(7);
  });

  it('εγγραφή χωρίς καρτέλα SoftOne παίρνει sodtype 0 και αρνητικό trdr', () => {
    const rows = mergeContacts([], [prospect(7)], [partner('abc', { specialty: 'Αρχιτέκτονας' })]);
    const p = find(rows, 'Δυνητικός 7');
    const s = find(rows, 'Συνεργάτης abc');
    expect(p.sodtype).toBe(0);
    expect(p.trdr).toBeLessThan(0);
    expect(s.sodtype).toBe(0);
    expect(s.trdr).toBeLessThan(0);
    expect(s.trdr).not.toBe(p.trdr);
    expect(s.note).toBe('Αρχιτέκτονας');
  });

  it('ο συνεργάτης με ΑΦΜ πελάτη δίνει δεύτερο chip στην ίδια γραμμή', () => {
    const rows = mergeContacts(
      [trader({ trdr: 1, sodtype: 13, afm: '111222333', name: 'ΒΑΣΙΛΕΙΟΥ ΑΕ' })],
      [], [partner('abc', { afm: '111222333' })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].roles).toEqual(['customer', 'partner']);
    expect(rows[0].partnerId).toBe('abc');
  });

  it('τα chips βγαίνουν με σταθερή σειρά, όποια κι αν είναι η σειρά εισόδου', () => {
    const rows = mergeContacts([
      trader({ trdr: 1, sodtype: 15, afm: '555666777' }),
      trader({ trdr: 2, sodtype: 12, afm: '555666777' }),
      trader({ trdr: 3, sodtype: 13, afm: '555666777' }),
    ], [], []);
    expect(rows[0].roles).toEqual(['customer', 'supplier', 'debtor']);
  });
});
