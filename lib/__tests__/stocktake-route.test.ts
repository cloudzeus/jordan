// lib/__tests__/stocktake-route.test.ts
// Το απογραφικό Excel, καλεσμένο ΑΠΕΥΘΕΙΑΣ ως handler με rbac και αναφορά mocked. Ελέγχει αυτό
// που δεν φαίνεται σε screenshot: ότι η «Καταμέτρηση» μένει ΤΥΦΛΗ, ότι οι δύο καρτέλες έχουν τις
// ίδιες γραμμές στην ίδια σειρά, και ότι οι τύποι του «Ελέγχου» δείχνουν στα σωστά κελιά.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import ExcelJS from 'exceljs';

const { rbac, warehouse } = vi.hoisted(() => ({
  rbac: { requirePermission: vi.fn(async () => ({ id: 'u1', email: 'a@b.c' })) },
  warehouse: { warehouseReport: vi.fn() },
}));
vi.mock('@/lib/rbac', () => rbac);
vi.mock('@/lib/reports/warehouse', () => warehouse);

const report = {
  warehouses: [{ id: '1000', name: 'Κεντρική' }, { id: '1001', name: 'Υποκατάστημα' }],
  rows: [
    { mtrl: 1, code: 'B-200', name: 'Βίδα', unit: 'ΤΕΜ', byWhouse: { '1000': 12 }, qty: 12, cost: 2.5, costSource: 'purchases', value: 30, lastMove: null },
    { mtrl: 2, code: 'A-100', name: 'Πλακάκι', unit: 'Μ2', byWhouse: { '1000': -3, '1001': 7 }, qty: 4, cost: 10, costSource: 'purchases', value: 40, lastMove: null },
    { mtrl: 3, code: 'C-300', name: 'Χωρίς απόθεμα', unit: null, byWhouse: {}, qty: 0, cost: null, costSource: null, value: 0, lastMove: null },
  ],
  totals: {}, perWhouse: [], asOf: null,
};

async function build(url = 'http://x/api/admin/reports/warehouse/stocktake') {
  const { GET } = await import('@/app/api/admin/reports/warehouse/stocktake/route');
  const res = await GET(new Request(url));
  expect(res.status).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await res.arrayBuffer());
  return wb;
}

beforeEach(() => {
  vi.clearAllMocks();
  warehouse.warehouseReport.mockResolvedValue(report);
  rbac.requirePermission.mockResolvedValue({ id: 'u1', email: 'a@b.c' });
});

describe('απογραφικό Excel', () => {
  it('έχει οδηγίες, καταμέτρηση και έλεγχο', async () => {
    const wb = await build();
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Οδηγίες', 'Καταμέτρηση', 'Έλεγχος']);
  });

  it('η καταμέτρηση δεν προδίδει το λογιστικό υπόλοιπο', async () => {
    const ws = (await build()).getWorksheet('Καταμέτρηση')!;
    const headers = ws.getRow(1).values as unknown[];
    expect(headers).toContain('Μετρήθηκε');
    expect(headers).not.toContain('Λογιστικό');
    // Καμία κυψέλη των στηλών δεδομένων δεν προδίδει ποσότητα — η στήλη Α/Α εξαιρείται,
    // γιατί η αρίθμηση των γραμμών περνά φυσιολογικά από το 12.
    const texts: unknown[] = [];
    ws.eachRow((r, i) => {
      if (i === 1) return;
      for (const col of ['B', 'C', 'D', 'E', 'F', 'G']) texts.push(r.getCell(col).value);
    });
    for (const book of [12, -3, 7]) expect(texts).not.toContain(book);
    // Η στήλη της καταμέτρησης φεύγει κενή: τη γεμίζει ο άνθρωπος στο ράφι.
    expect(texts.filter((v) => v != null && v !== '')).toHaveLength(3 * 4);
  });

  it('βάζει κάθε ζεύγος αποθήκης-είδους, μαζί τα αρνητικά, και παραλείπει όσα δεν έχουν απόθεμα', async () => {
    const ws = (await build()).getWorksheet('Έλεγχος')!;
    const got = ws.getRows(2, 3)!.map((r) => [r.getCell('B').value, r.getCell('C').value, r.getCell('E').value]);
    expect(got).toEqual([
      ['Κεντρική', 'A-100', -3],
      ['Κεντρική', 'B-200', 12],
      ['Υποκατάστημα', 'A-100', 7],
    ]);
    // Το C-300 δεν έχει γραμμή αποθέματος πουθενά, άρα δεν μετριέται.
    const codes: unknown[] = [];
    ws.eachRow((r) => codes.push(r.getCell('C').value));
    expect(codes).not.toContain('C-300');
  });

  it('οι δύο καρτέλες έχουν τις ίδιες γραμμές στην ίδια σειρά', async () => {
    const wb = await build();
    const count = wb.getWorksheet('Καταμέτρηση')!;
    const check = wb.getWorksheet('Έλεγχος')!;
    for (let row = 2; row <= 4; row += 1) {
      expect(count.getCell(`C${row}`).value).toBe(check.getCell(`C${row}`).value);
      expect(count.getCell(`B${row}`).value).toBe(check.getCell(`B${row}`).value);
    }
  });

  it('ο έλεγχος διαβάζει την καταμέτρηση με τύπο στη σωστή γραμμή', async () => {
    const ws = (await build()).getWorksheet('Έλεγχος')!;
    expect((ws.getCell('F2').value as { formula: string }).formula)
      .toBe(`IF('Καταμέτρηση'!F2="","",'Καταμέτρηση'!F2)`);
    expect((ws.getCell('G3').value as { formula: string }).formula).toBe('IF(F3="","",F3-E3)');
    expect((ws.getCell('I4').value as { formula: string }).formula)
      .toBe('IF(OR(G4="",H4=""),"",G4*H4)');
  });

  it('κενή καταμέτρηση δεν μετράει ως μηδέν στη διαφορά', async () => {
    const ws = (await build()).getWorksheet('Έλεγχος')!;
    // Ο τύπος γυρνά κενό όταν δεν μετρήθηκε — αλλιώς κάθε αμέτρητο είδος θα έβγαζε ψεύτικο έλλειμμα.
    expect((ws.getCell('G2').value as { formula: string }).formula).toContain('IF(F2=""');
  });

  it('αφήνει κενές γραμμές για είδη εκτός λίστας', async () => {
    const ws = (await build()).getWorksheet('Καταμέτρηση')!;
    // 1 κεφαλίδα + 3 γραμμές + 40 κενές
    expect(ws.rowCount).toBe(44);
    expect(ws.getCell('A44').value).toBe(43);
    expect(ws.getCell('C44').value).toBeFalsy();
  });

  it('το φίλτρο αποθήκης κρατά μόνο τη ζητούμενη', async () => {
    const ws = (await build('http://x/s?whouse=1001')).getWorksheet('Έλεγχος')!;
    const names = new Set<unknown>();
    ws.eachRow((r, i) => { if (i > 1) names.add(r.getCell('B').value); });
    names.delete('ΣΥΝΟΛΟ');
    expect([...names]).toEqual(['Υποκατάστημα']);
  });

  it('τυπώνεται οριζόντια με την κεφαλίδα σε κάθε σελίδα', async () => {
    const ws = (await build()).getWorksheet('Καταμέτρηση')!;
    expect(ws.pageSetup.orientation).toBe('landscape');
    expect(ws.pageSetup.printTitlesRow).toBe('1:1');
  });
});
