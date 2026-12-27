import { describe, it, expect } from 'vitest';
import {
  accountGroup, isExpenseAccount, buildAccountRows, expenseTotals, groupLabel, NO_ACCOUNT,
  type ExpenseLine,
} from '../expense-accounts-core';

const line = (over: Partial<ExpenseLine> = {}): ExpenseLine => ({
  account: '64.02.00.0006', code: '64.02.00.0006', name: 'Ενέργεια',
  month: 1, net: 100, vat: 24, findoc: 1,
  ...over,
});

describe('ομάδα λογαριασμού', () => {
  it('παίρνει τα δύο πρώτα ψηφία', () => {
    expect(accountGroup('64.02.00.0006')).toBe('64');
    expect(accountGroup('60.01.00.0000')).toBe('60');
  });

  it('μη αριθμητικός λογαριασμός δεν σπάει', () => {
    expect(accountGroup('ΧΩΡΙΣ')).toBe('—');
    expect(groupLabel('—')).toBe('Λοιποί λογαριασμοί');
  });
});

describe('τι μετράει ως δαπάνη', () => {
  it('η ομάδα 6 είναι δαπάνη', () => {
    expect(isExpenseAccount('60.01.00.0000')).toBe(true);
    expect(isExpenseAccount('64.02.00.0006')).toBe(true);
    expect(isExpenseAccount('66.01.00.0000')).toBe(true);
  });

  it('ανοίγματα, φόροι υπό απόδοση και τάξεως δεν είναι δαπάνη', () => {
    expect(isExpenseAccount('89.00.00.0000')).toBe(false);
    expect(isExpenseAccount('54.03.02.0100')).toBe(false);
    expect(isExpenseAccount('90000000001')).toBe(false);
    expect(isExpenseAccount('58.00.00.0000')).toBe(false);
  });

  it('τα έσοδα δεν είναι δαπάνη', () => {
    expect(isExpenseAccount('71.04.05.0000')).toBe(false);
  });
});

describe('πίνακας λογαριασμός × μήνας', () => {
  it('δύο χρεοπιστώσεις στον ίδιο λογαριασμό γίνονται μία γραμμή', () => {
    const rows = buildAccountRows([
      line({ account: '60.03.05.0000', code: '60.03.00.0003', name: 'Ψυχαγωγία', net: 100 }),
      line({ account: '60.03.05.0000', code: '60.03.00.0099', name: 'Άλλο', net: 50, findoc: 2 }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].codes).toEqual(['60.03.00.0003', '60.03.00.0099']);
    expect(rows[0].net).toBe(150);
    expect(rows[0].docs).toBe(2);
  });

  it('το ίδιο παραστατικό δύο φορές μετράει ως ένα', () => {
    const rows = buildAccountRows([line({ net: 100 }), line({ net: 40, month: 3 })]);
    expect(rows[0].docs).toBe(1);
    expect(rows[0].net).toBe(140);
  });

  it('οι μήνες μπαίνουν στη σωστή θέση', () => {
    const rows = buildAccountRows([line({ month: 1, net: 10 }), line({ month: 12, net: 20 })]);
    expect(rows[0].months[0]).toBe(10);
    expect(rows[0].months[11]).toBe(20);
    expect(rows[0].months.filter((v) => v !== 0)).toHaveLength(2);
  });

  it('άκυρος μήνας αγνοείται αντί να σπάσει τον πίνακα', () => {
    expect(buildAccountRows([line({ month: 0 }), line({ month: 13 })])).toEqual([]);
  });

  it('γραμμές χωρίς λογαριασμό δεν χάνονται', () => {
    const rows = buildAccountRows([line({ account: null, net: 77 }), line({ account: '  ', net: 23 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].account).toBe(NO_ACCOUNT);
    expect(rows[0].net).toBe(100);
    expect(rows[0].isExpense).toBe(false);
  });

  it('ταξινομεί κατά λογαριασμό', () => {
    const rows = buildAccountRows([
      line({ account: '64.02.00.0006' }), line({ account: '60.01.00.0000' }),
    ]);
    expect(rows.map((r) => r.account)).toEqual(['60.01.00.0000', '64.02.00.0006']);
  });
});

describe('σύνολα', () => {
  it('ξεχωρίζει τη δαπάνη από το άνοιγμα ισολογισμού', () => {
    const t = expenseTotals(buildAccountRows([
      line({ account: '64.02.00.0006', net: 1000, vat: 240 }),
      line({ account: '89.00.00.0000', code: '890000000', name: 'Άνοιγμα', net: 50000, vat: 0, findoc: 2 }),
    ]));
    expect(t.accounts).toBe(2);
    expect(t.net).toBe(51000);
    // Αυτό είναι το νούμερο που πάει στον λογιστή, όχι το 51.000.
    expect(t.expenseNet).toBe(1000);
    expect(t.vat).toBe(240);
  });

  it('τα μηνιαία σύνολα αθροίζουν σε όλους τους λογαριασμούς', () => {
    const t = expenseTotals(buildAccountRows([
      line({ account: '64.02.00.0006', month: 2, net: 100 }),
      line({ account: '60.01.00.0000', month: 2, net: 900, findoc: 2 }),
    ]));
    expect(t.months[1]).toBe(1000);
  });

  it('χωρίς γραμμές δεν σκάει', () => {
    const t = expenseTotals([]);
    expect(t.accounts).toBe(0);
    expect(t.months).toHaveLength(12);
    expect(t.expenseNet).toBe(0);
  });
});
