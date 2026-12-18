import { describe, expect, it } from 'vitest';
import { groupOf } from '../doc-register-core';

// Η μόνη λογική που δεν είναι «βάλε τη στήλη στην οθόνη»: σε ποια ομάδα μπαίνει το παραστατικό.
// Τα έξοδα δεν έχουν δική τους ενότητα στο SoftOne της εγκατάστασης — βγαίνουν από τον τύπο σειράς.
describe('groupOf', () => {
  it('αγορές: οι σειρές εμπορευμάτων της ενότητας 1251', () => {
    expect(groupOf(1251, 'Τιμολόγιο Αγοράς')).toBe('purchases');
    expect(groupOf(1251, 'Δελτίο Παραλαβής')).toBe('purchases');
    expect(groupOf(1251, null)).toBe('purchases');
  });

  it('έξοδα: λήψη υπηρεσιών μέσα στις αγορές, και οι λοιπές χρεοπιστώσεις', () => {
    expect(groupOf(1251, 'Τιμολόγιο Λήψης Υπηρεσιών')).toBe('expenses');
    expect(groupOf(1253, 'Χρέωση Έναρξης')).toBe('expenses');
    expect(groupOf(1261, null)).toBe('expenses');
  });

  it('πωλήσεις και λοιπά', () => {
    expect(groupOf(1351, 'Τιμολόγιο')).toBe('sales');
    expect(groupOf(1351, 'Τιμολόγιο Παροχής Υπηρεσιών')).toBe('sales'); // υπηρεσία ΠΡΟΣ πελάτη = πώληση
    expect(groupOf(1413, 'Έμβασμα από πελάτη')).toBe('other');
    expect(groupOf(1151, 'Καταχώρηση Φυσικής Απογραφής')).toBe('other');
  });
});
