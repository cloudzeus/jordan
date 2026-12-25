// Η αμοιβή μπαίνει στην ΕΡΓΑΣΙΑ (νέα οθόνη), αλλά κάθε υπολογισμός και κάθε PDF διαβάζει ΓΡΑΜΜΗ.
import { describe, it, expect } from 'vitest';
import { spreadCrewFee, awardableLines } from '@/lib/contracts/crew-fee-core';

const L = (key: string, taskId: string | null, kind: 'SERVICE' | 'MATERIAL', qty: number, unitPrice: number, partyKey: string | null = null) =>
  ({ key, taskId, kind, qty, unitPrice, partyKey });

describe('spreadCrewFee', () => {
  it('μοιράζει την αμοιβή της εργασίας στις γραμμές υπηρεσίας της, με βάρος την αξία', () => {
    const fees = spreadCrewFee(
      [{ id: 't1', crewFee: 1500 }],
      [L('a', 't1', 'SERVICE', 1, 300), L('b', 't1', 'SERVICE', 1, 100), L('c', 't1', 'MATERIAL', 10, 50)],
    );
    expect(fees.get('a')).toBe(1125);
    expect(fees.get('b')).toBe(375);
    expect(fees.has('c')).toBe(false);
  });

  it('χωρίς γραμμές υπηρεσίας πέφτει στις υπόλοιπες γραμμές της εργασίας', () => {
    const fees = spreadCrewFee([{ id: 't1', crewFee: 200 }], [L('m', 't1', 'MATERIAL', 2, 50)]);
    expect(fees.get('m')).toBe(200);
  });

  it('δεν αγγίζει γραμμή με δικό της συνεργείο ούτε εργασία χωρίς αμοιβή', () => {
    const fees = spreadCrewFee(
      [{ id: 't1', crewFee: 500 }, { id: 't2', crewFee: null }],
      [L('own', 't1', 'SERVICE', 1, 100, 'p1'), L('x', 't1', 'SERVICE', 1, 100), L('y', 't2', 'SERVICE', 1, 100)],
    );
    expect(fees.get('own')).toBeUndefined();
    expect(fees.get('x')).toBe(500);
    expect(fees.get('y')).toBeUndefined();
  });
});

describe('awardableLines', () => {
  it('με εργασία: μόνο οι γραμμές υπηρεσίας εκείνης της εργασίας, ακόμη κι αν έχουν ήδη συνεργείο', () => {
    const lines = [
      { id: '1', kind: 'SERVICE', taskId: 't1', partyId: 'p9' },
      { id: '2', kind: 'SERVICE', taskId: 't2', partyId: null },
      { id: '3', kind: 'MATERIAL', taskId: 't1', partyId: null },
    ];
    expect(awardableLines(lines, 't1').map((l) => l.id)).toEqual(['1']);
  });

  it('χωρίς εργασία: όλες οι γραμμές υπηρεσίας χωρίς συνεργείο', () => {
    const lines = [
      { id: '1', kind: 'SERVICE', taskId: 't1', partyId: 'p9' },
      { id: '2', kind: 'SERVICE', taskId: 't2', partyId: null },
    ];
    expect(awardableLines(lines, null).map((l) => l.id)).toEqual(['2']);
  });
});
