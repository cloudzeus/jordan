import { describe, it, expect } from 'vitest';
import { findDiscrepancies, judge, type Ledger, type Movement } from '../pending-analysis-core';

const movement = (p: Partial<Movement> = {}): Movement => ({
  purchasedQty: 0, receivedQty: 0, deliveredQty: 0, invoicedQty: 0,
  offProjectQty: 0, siblingQty: 0, stock: [], ...p,
});
const ledger = (p: Partial<Ledger> = {}): Ledger => ({ charged: 0, paid: 0, unassignedPayments: 0, ...p });
const base = {
  code: 'Π001', name: 'Πλακάκι', unit: 'm²', project: 'Έργο', customer: 'Πελάτης ΟΕ',
  boughtQty: 0, invoicedQty: 0, offProjectQty: 0, siblingQty: 0, stockQty: 0,
  openQty: 0, openValue: 0, unassignedPayments: 0,
  movement: movement(), ledger: ledger(), docs: [],
};

describe('γιατί εκκρεμεί', () => {
  it('τιμολογήθηκε χωρίς έργο → δεν εκκρεμεί', () => {
    const v = judge({ ...base, offProjectQty: 40, openQty: 0 });
    expect(v.verdict).toBe('invoiced-off-project');
  });

  it('παραδόθηκε με δελτίο και δεν τιμολογήθηκε', () => {
    const v = judge({ ...base, openQty: 10, movement: movement({ deliveredQty: 10 }) });
    expect(v.verdict).toBe('delivered-not-invoiced');
    expect(v.resolution).toContain('τιμολόγιο');
  });

  it('πλήρωσε αλλά το εμπόρευμα δεν ήρθε ακόμη: κατάσταση, όχι λάθος', () => {
    const v = judge({ ...base, openQty: 4, ledger: ledger({ paid: 35_000 }), movement: movement({ purchasedQty: 4 }) });
    expect(v.verdict).toBe('awaiting-goods');
  });

  it('πλήρωσε, το υλικό ήρθε και κάθεται: αυτό θέλει ενέργεια', () => {
    const v = judge({
      ...base, openQty: 4, stockQty: 0,
      ledger: ledger({ paid: 35_000 }),
      movement: movement({ purchasedQty: 4, receivedQty: 4 }),
    });
    expect(v.verdict).toBe('prepaid-undelivered');
  });
});

describe('αποκλίσεις', () => {
  it('παραδόθηκαν περισσότερα απ' + "'" + 'όσα τιμολογήθηκαν', () => {
    const d = findDiscrepancies({ unit: 'm²', customer: 'Π', movement: movement({ deliveredQty: 10, invoicedQty: 4 }), ledger: ledger() });
    expect(d.some((x) => x.kind === 'qty' && x.tone === 'bad')).toBe(true);
  });

  it('αρνητικό απόθεμα βγαίνει στην επιφάνεια', () => {
    const d = findDiscrepancies({ unit: 'm²', customer: 'Π', movement: movement({ stock: [{ whouse: '1001', qty: -391.68 }] }), ledger: ledger() });
    expect(d.some((x) => x.text.includes('Αρνητικό απόθεμα'))).toBe(true);
  });

  it('προκαταβολή για εμπόρευμα που δεν έχει έρθει δεν είναι απόκλιση', () => {
    const d = findDiscrepancies({ unit: 'm²', customer: 'Π', movement: movement(), ledger: ledger({ paid: 35_000 }) });
    expect(d.filter((x) => x.kind === 'money')).toHaveLength(0);
  });
});
