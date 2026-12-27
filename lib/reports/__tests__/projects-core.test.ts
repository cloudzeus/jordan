import { describe, it, expect } from 'vitest';
import { marginPct, projectFlags, projectTotals, type ProjectRow } from '../projects-core';

const row = (over: Partial<ProjectRow> = {}): ProjectRow => ({
  prjc: 1, code: '0000001', name: 'Έργο', customer: 'Πελάτης', isActive: true, closeDate: null,
  quoted: 0, ordered: 0, revenue: 0, purchases: 0, expenses: 0, cost: 0, margin: 0, marginPct: null,
  charged: 0, received: 0, payments: 0, customerBalance: 0,
  docs: 1, firstDate: null, lastDate: null,
  ...over,
});

describe('περιθώριο', () => {
  it('βγαίνει ως ποσοστό του εσόδου', () => {
    expect(marginPct(1000, 250)).toBe(25);
  });

  it('χωρίς έσοδο δεν υπάρχει ποσοστό — ούτε διαίρεση με το μηδέν', () => {
    expect(marginPct(0, -500)).toBeNull();
    expect(marginPct(0.001, 100)).toBeNull();
  });

  it('αρνητικό περιθώριο δίνει αρνητικό ποσοστό', () => {
    expect(marginPct(1000, -200)).toBe(-20);
  });
});

describe('σημαίες έργου', () => {
  it('κόστος χωρίς τιμολόγηση', () => {
    expect(projectFlags(row({ cost: 5000, revenue: 0 }))).toContain('Κόστος χωρίς τιμολόγηση');
  });

  it('ζημιογόνο μόνο όταν υπάρχει έσοδο — αλλιώς το λέει η άλλη σημαία', () => {
    expect(projectFlags(row({ revenue: 1000, cost: 1500, margin: -500 }))).toContain('Ζημιογόνο έργο');
    expect(projectFlags(row({ revenue: 0, cost: 1500, margin: -1500 }))).not.toContain('Ζημιογόνο έργο');
  });

  it('ξεχωρίζει την απλήρωτη τιμολόγηση από την προκαταβολή χωρίς τιμολόγιο', () => {
    expect(projectFlags(row({ customerBalance: 5000 }))).toContain('Τιμολογήθηκε, δεν εισπράχθηκε');
    expect(projectFlags(row({ customerBalance: -5000 }))).toContain('Προκαταβολή χωρίς τιμολόγιο');
  });

  it('μικρές διαφορές δεν είναι εκκρεμότητα', () => {
    expect(projectFlags(row({ revenue: 1000, cost: 500, margin: 500, customerBalance: 12 }))).toEqual([]);
  });

  it('κλειστό έργο με εκκρεμότητα το λέει ρητά', () => {
    const flags = projectFlags(row({ closeDate: '2026-06-30', customerBalance: 4000 }));
    expect(flags).toContain('Κλειστό με εκκρεμότητα');
  });

  it('κλειστό έργο χωρίς εκκρεμότητα δεν βγάζει σημαία', () => {
    expect(projectFlags(row({ closeDate: '2026-06-30', revenue: 1000, cost: 400, margin: 600 }))).toEqual([]);
  });
});

describe('σύνολα', () => {
  it('αθροίζει και ξαναϋπολογίζει το ποσοστό στο σύνολο, όχι μέσο όρο των ποσοστών', () => {
    const t = projectTotals([
      row({ prjc: 1, revenue: 1000, purchases: 900, cost: 900, margin: 100, marginPct: 10 }),
      row({ prjc: 2, revenue: 100, purchases: 10, cost: 10, margin: 90, marginPct: 90 }),
    ]);
    expect(t.projects).toBe(2);
    expect(t.revenue).toBe(1100);
    expect(t.cost).toBe(910);
    expect(t.margin).toBe(190);
    // Ο μέσος όρος των ποσοστών θα έδινε 50%· το σωστό είναι 190/1100.
    expect(t.marginPct).toBe(17.3);
  });

  it('το κόστος είναι αγορές συν δαπάνες', () => {
    const t = projectTotals([row({ revenue: 1000, purchases: 300, expenses: 200, cost: 500, margin: 500 })]);
    expect(t.purchases).toBe(300);
    expect(t.expenses).toBe(200);
    expect(t.cost).toBe(500);
  });

  it('χωρίς έργα δεν σκάει', () => {
    const t = projectTotals([]);
    expect(t.projects).toBe(0);
    expect(t.marginPct).toBeNull();
  });
});
