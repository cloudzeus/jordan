import { describe, expect, it } from 'vitest';
import { groupOf, docKindOf, flowStepOf, suggestSource, isOrphan, isProjectless, type FlowDoc } from '../doc-register-core';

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

// Ροή: ποια παραστατικά ΟΦΕΙΛΟΥΝ να έχουν πηγή, και ποιο μοιάζει να είναι.
describe('flowStepOf', () => {
  it('βάζει στη ροή μόνο προσφορά → παραγγελία → δελτίο → τιμολόγιο', () => {
    expect(flowStepOf('sales', 'Προσφορά')).toBe(1);
    expect(flowStepOf('purchases', 'Παραγγελία')).toBe(2);
    expect(flowStepOf('sales', 'Δελτίο Αποστολής')).toBe(3);
    expect(flowStepOf('purchases', 'Δελτίο Παραλαβής')).toBe(3);
    expect(flowStepOf('sales', 'Απόδειξη Λιανικής Πώλησης')).toBe(4);
    expect(flowStepOf('expenses', 'Τιμολόγιο Λήψης Υπηρεσιών')).toBe(4);
  });

  it('αφήνει έξω ό,τι δεν μετασχηματίζεται — εμβάσματα, χρεοπιστώσεις, πιστωτικά', () => {
    expect(flowStepOf('other', 'Έμβασμα από πελάτη')).toBeNull();
    expect(flowStepOf('expenses', 'Χρέωση Έναρξης')).toBeNull();
    expect(flowStepOf('sales', 'Πιστωτικό Τιμολόγιο - Δελτίο Αποστολής')).toBeNull();
    expect(flowStepOf('sales', null)).toBeNull();
  });
});

// Ο τύπος δίνει και το χρώμα του badge: τα πιστωτικά ΔΕΝ είναι τιμολόγια.
describe('docKindOf', () => {
  it('ξεχωρίζει πιστωτικά, προσφορές, παραγγελίες, δελτία και τιμολόγια', () => {
    expect(docKindOf('sales', 'Πιστωτικό Τιμολόγιο - Δελτίο Αποστολής')).toBe('credit');
    expect(docKindOf('purchases', 'Προσφορά')).toBe('quote');
    expect(docKindOf('purchases', 'Παραγγελία')).toBe('order');
    expect(docKindOf('sales', 'Συνοδευτικό Παραστατικό Διακίνησης')).toBe('delivery');
    expect(docKindOf('sales', 'Απόδειξη Λιανικής Πώλησης')).toBe('invoice');
    expect(docKindOf('expenses', 'Χρέωση Έναρξης')).toBe('other');
    expect(docKindOf('other', 'Έμβασμα από πελάτη')).toBe('other');
  });
});

describe('isOrphan', () => {
  it('μόνο παραστατικά της ροής από το 2ο βήμα και πάνω, χωρίς πηγή και μη ακυρωμένα', () => {
    expect(isOrphan({ flowStep: 4, sourceCode: null, isCancel: false })).toBe(true);
    expect(isOrphan({ flowStep: 4, sourceCode: 'ΠΑΡ-1', isCancel: false })).toBe(false);
    expect(isOrphan({ flowStep: 1, sourceCode: null, isCancel: false })).toBe(false); // η προσφορά ΞΕΚΙΝΑ τη ροή
    expect(isOrphan({ flowStep: null, sourceCode: null, isCancel: false })).toBe(false);
    expect(isOrphan({ flowStep: 4, sourceCode: null, isCancel: true })).toBe(false);
  });
});

describe('isProjectless', () => {
  it('χωρίς έργο και μη ακυρωμένο — τα ακυρωμένα δεν ζητούν διόρθωση', () => {
    expect(isProjectless({ projectName: null, isCancel: false })).toBe(true);
    expect(isProjectless({ projectName: 'Ε-007', isCancel: false })).toBe(false);
    expect(isProjectless({ projectName: null, isCancel: true })).toBe(false);
  });
});

const doc = (p: Partial<FlowDoc> & Pick<FlowDoc, 'findoc' | 'step'>): FlowDoc => ({
  fincode: `Δ-${p.findoc}`, trdr: 7, prjc: null, net: 100, date: '2026-06-01T00:00:00.000Z', items: new Set(), ...p,
});

describe('suggestSource', () => {
  const target = doc({ findoc: 10, step: 4, prjc: 3, net: 500, items: new Set([1, 2]) });

  it('ίδιο έργο και ίδια είδη ⇒ πρόταση με τις ενδείξεις', () => {
    const hint = suggestSource(target, [doc({ findoc: 1, step: 2, prjc: 3, net: 480, date: '2026-05-01T00:00:00.000Z', items: new Set([1, 2]) })]);
    expect(hint).toMatchObject({ findoc: 1, why: 'ίδιο έργο · όλα τα είδη', others: 0 });
  });

  it('μόνο κοινά είδη δεν φτάνει', () => {
    expect(suggestSource(target, [doc({ findoc: 2, step: 2, net: 999, items: new Set([1, 9]) })])).toBeNull();
  });

  it('ίδιο ποσό μόνο του φτάνει, αλλά όχι σε μηδενική αξία', () => {
    expect(suggestSource(target, [doc({ findoc: 3, step: 2, net: 500 })])).toMatchObject({ findoc: 3, why: 'ίδιο ποσό' });
    const zero = doc({ findoc: 11, step: 3, net: 0, items: new Set([1]) });
    expect(suggestSource(zero, [doc({ findoc: 4, step: 2, net: 0 })])).toBeNull();
  });

  it('αγνοεί άλλον συναλλασσόμενο, επόμενο βήμα, το μέλλον και ό,τι είναι πάνω από έναν χρόνο πριν', () => {
    expect(suggestSource(target, [doc({ findoc: 5, step: 2, trdr: 8, net: 500 })])).toBeNull();
    expect(suggestSource(target, [doc({ findoc: 6, step: 4, net: 500 })])).toBeNull();
    expect(suggestSource(target, [doc({ findoc: 7, step: 2, net: 500, date: '2026-07-01T00:00:00.000Z' })])).toBeNull();
    expect(suggestSource(target, [doc({ findoc: 8, step: 2, net: 500, date: '2025-01-01T00:00:00.000Z' })])).toBeNull();
  });

  it('ισοβαθμία: το πιο κοντινό σε ημερομηνία, και λέει πόσοι ακόμη', () => {
    const hint = suggestSource(target, [
      doc({ findoc: 20, step: 2, net: 500, date: '2026-01-10T00:00:00.000Z' }),
      doc({ findoc: 21, step: 2, net: 500, date: '2026-05-20T00:00:00.000Z' }),
    ]);
    expect(hint).toMatchObject({ findoc: 21, others: 1 });
  });
});
