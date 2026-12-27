// lib/__tests__/stocktake-import.test.ts
// Η ΑΝΑΓΝΩΣΗ του συμπληρωμένου απογραφικού. Υπάρχει επειδή έλειπε: χωρίς αυτό το test, το
// `row.getCell(x)` αντί για `row.getCell(x).value` διάβαζε ΚΑΘΕ κελί ως κενό και ένα γεμάτο
// απογραφικό 529 γραμμών εμφανιζόταν άδειο, με τα unit tests όλα πράσινα.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import ExcelJS from 'exceljs';

const { warehouse } = vi.hoisted(() => ({ warehouse: { warehouseReport: vi.fn() } }));
vi.mock('@/lib/reports/warehouse', () => warehouse);

const report = {
  warehouses: [{ id: '1000', name: 'Κεντρική' }, { id: '1001', name: 'Υποκατάστημα' }],
  rows: [
    { mtrl: 1, code: 'A-100', name: 'Πλακάκι', unit: 'Μ2', byWhouse: { '1000': 10, '1001': -3 }, cost: 5 },
    { mtrl: 2, code: 'B-200', name: 'Βίδα', unit: 'ΤΕΜ', byWhouse: { '1000': 4 }, cost: 2 },
  ],
};

/** Φτιάχνει ένα απογραφικό όπως θα το έστελνε πίσω ο πελάτης. */
async function book(rows: unknown[][], sheet = 'Καταμέτρηση'): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheet);
  ws.addRow(['Α/Α', 'Αποθήκη', 'Κωδικός', 'Περιγραφή', 'Μονάδα', 'Μετρήθηκε', 'Παρατηρήσεις']);
  rows.forEach((r, i) => ws.addRow([i + 1, ...r]));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

async function read(rows: unknown[][], sheet?: string) {
  const { readStocktake } = await import('@/lib/stocktake/import');
  return readStocktake(await book(rows, sheet));
}

beforeEach(() => {
  vi.clearAllMocks();
  warehouse.warehouseReport.mockResolvedValue(report);
});

describe('ανάγνωση συμπληρωμένου απογραφικού', () => {
  it('διαβάζει κωδικό, αποθήκη και ποσότητα από τα κελιά', async () => {
    const r = await read([
      ['Κεντρική', 'A-100', '', '', 8, 'έλειπε ένα κιβώτιο'],
      ['Κεντρική', 'B-200', '', '', 4, ''],
    ]);
    expect(r.totals).toMatchObject({ counted: 2, shortage: 1, match: 1 });
    const short = r.lines.find((l) => l.code === 'A-100' && l.whouseId === '1000')!;
    expect(short).toMatchObject({ book: 10, counted: 8, diff: -2, value: -10 });
    expect(short.note).toBe('έλειπε ένα κιβώτιο');
  });

  it('κενό κελί δεν μετριέται ως μηδέν', async () => {
    const r = await read([['Κεντρική', 'A-100', '', '', null, '']]);
    expect(r.totals.counted).toBe(0);
    expect(r.lines.find((l) => l.code === 'A-100' && l.whouseId === '1000')!.status).toBe('uncounted');
  });

  it('δέχεται ποσότητα με ελληνικό κόμμα', async () => {
    const r = await read([['Κεντρική', 'A-100', '', '', '8,5', '']]);
    expect(r.lines.find((l) => l.code === 'A-100' && l.whouseId === '1000')!.counted).toBe(8.5);
  });

  it('απορρίπτει ό,τι δεν είναι αριθμός και λέει ποια γραμμή', async () => {
    const r = await read([['Κεντρική', 'A-100', '', '', 'τρία', ''], ['Κεντρική', 'B-200', '', '', 4, '']]);
    // Η κακή γραμμή πέφτει, η καλή περνά: μια λάθος μέτρηση δεν ακυρώνει όλη την απογραφή.
    expect(r.totals.counted).toBe(1);
    expect(r.problems.join(' ')).toContain('Γραμμή 2');
    expect(r.problems.join(' ')).toContain('A-100');
  });

  it('απορρίπτει αρνητική καταμέτρηση', async () => {
    const r = await read([['Κεντρική', 'A-100', '', '', -5, ''], ['Κεντρική', 'B-200', '', '', 4, '']]);
    expect(r.totals.counted).toBe(1);
    expect(r.lines.find((l) => l.code === 'A-100' && l.whouseId === '1000')!.status).toBe('uncounted');
    expect(r.problems.join(' ')).toContain('αρνητική');
  });

  it('όταν απορριφθούν όλες, το σφάλμα λέει τον λόγο', async () => {
    await expect(read([['Κεντρική', 'A-100', '', '', 'τρία', '']
      , ['Κεντρική', 'B-200', '', '', 'δύο', '']])).rejects.toThrow(/δεν είναι αριθμός/);
  });

  it('άγνωστη αποθήκη εξηγείται με τις σωστές ονομασίες', async () => {
    const r = await read([['Αποθήκη Φάντασμα', 'A-100', '', '', 5, '']]);
    expect(r.problems.join(' ')).toContain('Αποθήκη Φάντασμα');
    expect(r.problems.join(' ')).toContain('Κεντρική');
  });

  it('λάθος αρχείο λέει τι έπρεπε να ανεβεί', async () => {
    await expect(read([['Κεντρική', 'A-100', '', '', 5, '']], 'Φύλλο1')).rejects.toThrow(/Καταμέτρηση/);
  });

  it('εντελώς άδειο αρχείο δεν περνά για απογραφή', async () => {
    await expect(read([])).rejects.toThrow(/ΜΕΤΑ την καταμέτρηση/);
  });
});
