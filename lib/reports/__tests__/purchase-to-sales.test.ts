import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = {
  softoneFindoc: { findMany: vi.fn() },
  softoneMtrLine: { findMany: vi.fn() },
  softoneItem: { findMany: vi.fn() },
  softoneTrader: { findMany: vi.fn() },
  softoneProject: { findMany: vi.fn() },
  softoneUnit: { findMany: vi.fn() },
  softoneDocSeries: { findMany: vi.fn() },
  purchaseDocType: { findMany: vi.fn() },
  contractLine: { findMany: vi.fn() },
  softoneStock: { groupBy: vi.fn() },
  itemSameAs: { findMany: vi.fn() },
  pendingInvoiceSplit: { findMany: vi.fn() },
  pendingResolution: { findMany: vi.fn() },
};
vi.mock('@/lib/db', () => ({ prisma: db }));
vi.mock('@/lib/softone-mirror/read', () => ({ docMirror: async () => ({ freshness: 'fresh', syncedAt: new Date('2026-12-26T08:00:00Z') }) }));

const { purchaseToSalesReport } = await import('@/lib/reports/purchase-to-sales');

const head = (findoc: number, sosource: number, series: string, trdr: number, prjc: number | null = null, day = '2026-03-01') => ({
  findoc, fincode: `Α-${findoc}`, trnDate: new Date(`${day}T00:00:00Z`), sosource, series, trdr, prjc,
});
const line = (findoc: number, mtrl: number, qty1: number, netLineVal: number, prjc: number | null = null) => ({
  findoc, mtrl, qty1, netLineVal, prjc,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.softoneItem.findMany.mockResolvedValue([
    { mtrl: 10, code: 'Π001', name: 'Πλακάκι', unit1: '102', price: 30 },
    { mtrl: 20, code: 'Π002', name: 'Βρύση', unit1: '101', price: 0 },
  ]);
  db.contractLine.findMany.mockResolvedValue([]);
  db.softoneStock.groupBy.mockResolvedValue([]);
  db.itemSameAs.findMany.mockResolvedValue([]);
  db.pendingInvoiceSplit.findMany.mockResolvedValue([]);
  db.pendingResolution.findMany.mockResolvedValue([]);
  // Το είδος κρατά τον ΚΩΔΙΚΟ της μονάδας — η αναφορά δείχνει τη σύντμηση.
  db.softoneUnit.findMany.mockResolvedValue([{ code: 101, shortcut: 'τεμ.' }, { code: 102, shortcut: 'm²' }]);
  db.softoneTrader.findMany.mockResolvedValue([
    { trdr: 1, name: 'Προμηθευτής ΑΕ' },
    { trdr: 2, name: 'Πελάτης ΟΕ' },
  ]);
  db.softoneProject.findMany.mockResolvedValue([{ prjc: 7, code: 'Ε07', name: 'Βίλα Γλυφάδας', trdr: 2 }]);
  // Αγορές: τιμολόγιο + παραγγελία (δεν μετρά). Πωλήσεις: τιμολόγιο + προσφορά (δεν μετρά).
  db.purchaseDocType.findMany.mockResolvedValue([
    { code: '8061', name: 'Τιμολόγιο Αγοράς', section: 'Τιμολόγιο Αγοράς' },
    { code: '8001', name: 'Παραγγελία Αγοράς', section: 'Παραγγελία Αγοράς' },
    { code: '8161', name: 'Πιστωτικό Τιμολόγιο Αγοράς (ΔΑ)', section: 'Πιστωτικό Τιμολόγιο Αγοράς (ΔΑ)' },
  ]);
  db.softoneDocSeries.findMany.mockResolvedValue([
    { code: '5061', name: 'Τιμολόγιο', section: null },
    { code: '5001', name: 'Προσφορά', section: null },
    { code: '5071', name: 'Απόδειξη Λιανικής Πώλησης', section: null },
  ]);
});

describe('αναφορά «Αγορές → Πωλήσεις»', () => {
  it('συνδέει αγορά και πώληση στο είδος, και κρατά πελάτη/έργο', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1), // αγορά 100 m² × 10 €
      head(2, 1351, '5061', 2, 7), // πώληση 40 m² × 25 €
      head(3, 1351, '5001', 2), // προσφορά — δεν μετρά
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      line(1, 10, 100, 1000),
      line(2, 10, 40, 1000),
      line(3, 10, 60, 2000),
    ]);

    const r = await purchaseToSalesReport();
    expect(r.rows).toHaveLength(1);
    const row = r.rows[0];
    expect(row).toMatchObject({
      code: 'Π001', unit: 'm²', purchasedQty: 100, purchasedValue: 1000,
      soldQty: 40, soldValue: 1000, state: 'partial', unitCost: 10,
    });
    expect(row.soldPct).toBeCloseTo(40);
    expect(row.margin).toBe(600); // 1000 − 40×10
    expect(row.stillOwnedValue).toBe(600);
    expect(row.customers).toEqual(['Πελάτης ΟΕ']);
    expect(row.purchaseProjects).toEqual([]);
    expect(row.projects).toEqual(['Βίλα Γλυφάδας']);
    // Η προσφορά δεν κινεί ποσότητα στο SoftOne — ούτε στις λίστες εμφανίζεται.
    expect(row.saleLines).toHaveLength(1);
    expect(row.saleLines[0].kind).toBe('invoice');
    expect(r.totals).toMatchObject({ items: 1, byState: { none: 0, partial: 1, full: 0 }, soldValue: 1000 });
  });

  it('δεν μετρά παραγγελίες αγοράς και δείχνει «στο ράφι» ό,τι δεν πουλήθηκε', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1), head(2, 1251, '8001', 1)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 20, 5, 500), line(2, 20, 5, 500)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0]).toMatchObject({ purchasedQty: 5, purchasedValue: 500, soldQty: 0, state: 'none', margin: 0 });
    expect(r.totals.byState.none).toBe(1);
  });

  it('το υπόλοιπο κρατά το έργο για το οποίο αγοράστηκε', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 20, 5, 500)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0]).toMatchObject({ state: 'none', purchaseProjects: ['Βίλα Γλυφάδας'] });
  });

  it('πιστωτικό με επιστροφή υλικού αφαιρεί ποσότητα και αξία από την αγορά', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1), head(2, 1251, '8161', 1)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 20, 10, 1000), line(2, 20, 4, 400)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0]).toMatchObject({ purchasedQty: 6, purchasedValue: 600, unitCost: 100 });
  });

  it('είδος που πουλήθηκε χωρίς αγορά στον καθρέφτη δεν μπαίνει στην αναφορά', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(2, 1351, '5061', 2)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(2, 10, 3, 300)]);

    const r = await purchaseToSalesReport();
    expect(r.rows).toHaveLength(0);
    expect(r.totals.items).toBe(0);
  });

  it('η απόδειξη λιανικής μετρά σαν πώληση — οι περισσότερες πωλήσεις γίνονται έτσι', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1), head(2, 1351, '5071', 2)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 10, 100), line(2, 10, 10, 250)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0]).toMatchObject({ soldQty: 10, soldValue: 250, state: 'full' });
    expect(r.rows[0].saleLines).toHaveLength(1);
  });

  it('το φίλτρο οικονομικού έτους κόβει τα παραστατικά άλλης χρονιάς', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, null, '2025-05-01'),
      head(2, 1251, '8061', 1, null, '2026-05-01'),
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 20, 4, 400), line(2, 20, 6, 600)]);

    const all = await purchaseToSalesReport();
    expect(all.years).toEqual([2026, 2025]);
    expect(all.year).toBeNull();
    expect(all.rows[0].purchasedQty).toBe(10);

    const y2025 = await purchaseToSalesReport({ year: 2025 });
    expect(y2025.year).toBe(2025);
    expect(y2025.rows[0]).toMatchObject({ purchasedQty: 4, purchasedValue: 400 });
    // Το υπόλοιπο ανά έργο είναι σωρευτικό: δεν φουσκώνει όταν στενεύει το έτος.
    expect(y2025.rows[0].remainders).toEqual([]);
    // Έτος που δεν υπάρχει στον καθρέφτη αγνοείται.
    expect((await purchaseToSalesReport({ year: 1999 })).year).toBeNull();
  });

  it('το υπόλοιπο έργου μετρά όλη τη χρήση, όχι μόνο το επιλεγμένο έτος', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, 7, '2025-05-01'), // αγορά 100 για το έργο, πέρσι
      head(2, 1351, '5061', 2, 7, '2026-05-01'), // τιμολογήθηκαν φέτος
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 100, 1000), line(2, 10, 100, 3000)]);

    // Με φίλτρο 2025 η πώληση είναι εκτός έτους — η εκκρεμότητα όμως έχει κλείσει.
    const y2025 = await purchaseToSalesReport({ year: 2025 });
    expect(y2025.rows[0]).toMatchObject({ purchasedQty: 100, soldQty: 0, suggestedValue: 0 });
    expect(y2025.rows[0].remainders).toEqual([]);
  });

  it('ανά έργο: τι μένει να τιμολογηθεί και σε τι τιμή', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, 7), // αγορά 100 m² για το έργο
      head(2, 1351, '5061', 2, 7), // τιμολογήθηκαν 30 m² στο έργο
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 100, 1000), line(2, 10, 30, 900)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0].remainders).toHaveLength(1);
    expect(r.rows[0].remainders[0]).toMatchObject({
      prjc: 7, label: 'Βίλα Γλυφάδας', boughtQty: 100, invoicedQty: 30, openQty: 70,
      openCost: 700, suggestedPrice: 30, priceSource: 'catalog', suggestedValue: 2100,
    });
    expect(r.rows[0]).toMatchObject({ openQty: 70, suggestedValue: 2100 });
    expect(r.totals.suggestedValue).toBe(2100);
  });

  it('ό,τι είναι ακόμη στην αποθήκη βγαίνει από την εκκρεμότητα', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7), head(2, 1351, '5061', 2, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 100, 1000), line(2, 10, 30, 900)]);
    db.softoneStock.groupBy.mockResolvedValue([{ mtrl: 10, _sum: { qty: 50 } }]);

    const r = await purchaseToSalesReport();
    // 100 αγορές − 30 τιμολογημένα = 70, μείον 50 που κάθονται ακόμη στην αποθήκη.
    expect(r.rows[0].remainders[0]).toMatchObject({ inStock: 50, openQty: 20, suggestedValue: 600 });
    expect(r.rows[0]).toMatchObject({ openQty: 20, suggestedValue: 600 });
  });

  it('αρνητικό απόθεμα δεν μεγαλώνει την εκκρεμότητα, και το απόθεμα μοιράζεται αναλογικά', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7), head(2, 1251, '8061', 1, 8)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 30, 300), line(2, 10, 10, 100)]);
    db.softoneStock.groupBy.mockResolvedValue([{ mtrl: 10, _sum: { qty: -20 } }]);

    const neg = await purchaseToSalesReport();
    expect(neg.rows[0].remainders.map((x) => x.openQty).sort((a, b) => a - b)).toEqual([10, 30]);

    db.softoneStock.groupBy.mockResolvedValue([{ mtrl: 10, _sum: { qty: 20 } }]);
    const r = await purchaseToSalesReport();
    // 20 τεμ. αποθέματος σε υπόλοιπα 30 και 10 → 15 και 5, άρα μένουν 15 και 5.
    expect(r.rows[0].remainders.map((x) => x.inStock).sort((a, b) => a - b)).toEqual([5, 15]);
    expect(r.rows[0].openQty).toBe(20);
  });

  it('η τιμή της σύμβασης του έργου νικά τον τιμοκατάλογο στην πρόταση', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 10, 100)]);
    db.contractLine.findMany.mockResolvedValue([
      { mtrl: 10, unitPrice: 50, discount: 20, contract: { prjc: 7, stage: 'CONTRACT', updatedAt: new Date('2026-02-01') } },
    ]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0].remainders[0]).toMatchObject({ suggestedPrice: 40, priceSource: 'contract', suggestedValue: 400 });
  });

  it('αγορά χωρίς έργο είναι απόθεμα, όχι εκκρεμότητα τιμολόγησης', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 20, 5, 500)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0].remainders).toEqual([]);
    expect(r.rows[0]).toMatchObject({ suggestedValue: 0, openQty: 0, stillOwnedValue: 500 });
  });

  it('έργο χωρίς τιμοκατάλογο και χωρίς πώληση δίνει πρόταση χωρίς τιμή', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 20, 5, 500)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0].remainders[0]).toMatchObject({ prjc: 7, openQty: 5, priceSource: 'none', suggestedValue: null });
    expect(r.rows[0].suggestedValue).toBe(0);
  });

  it('πλήρης πώληση με ανοχή στρογγυλοποίησης μετρά ως «πουλήθηκε»', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1), head(2, 1351, '5061', 2)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 10, 100), line(2, 10, 9.9995, 150)]);

    const r = await purchaseToSalesReport();
    expect(r.rows[0].state).toBe('full');
  });
});

describe('διπλοκαταχωρημένα είδη', () => {
  it('ίδιο προϊόν σε δύο κωδικούς: η γραμμή σημαδεύεται και το υπόλοιπο δείχνει τον αδελφό κωδικό', async () => {
    // Π003 αγοράζει για το έργο χωρίς να τιμολογεί· Π004 (ίδιο όνομα) τιμολογεί στο ΙΔΙΟ έργο.
    db.softoneItem.findMany.mockResolvedValue([
      { mtrl: 30, code: 'Π003', name: 'ZELLIGE NATURAL 10x10', unit1: '101', price: 5 },
      { mtrl: 31, code: 'Π004', name: 'Zellige natural 10x10', unit1: '101', price: 5 },
    ]);
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, 7), // αγορά 100 στον Π003 για το έργο
      head(2, 1351, '5061', 2, 7), // πώληση 100 στον Π004, ίδιο έργο
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      { ...line(1, 30, 100, 500, 7), sodtype: 51, findocs: null },
      { ...line(2, 31, 100, 900, 7), sodtype: 51, findocs: null },
    ]);

    const { rows } = await purchaseToSalesReport();
    const bought = rows.find((r) => r.code === 'Π003')!;
    expect(bought.family?.members.map((m) => m.code).sort()).toEqual(['Π003', 'Π004']);
    expect(bought.family?.reason).toBe('name');
    // Το υπόλοιπο μένει ανοιχτό στον Π003, αλλά λέει ότι ο Π004 τιμολόγησε ήδη στο ίδιο έργο.
    expect(bought.remainders[0].openQty).toBe(100);
    expect(bought.remainders[0].siblingInvoiced).toEqual([{ code: 'Π004', qty: 100 }]);
  });

  it('όταν ο χρήστης επιβεβαιώσει την ομάδα, τα δύο γίνονται ένα: η εκκρεμότητα κλείνει', async () => {
    db.softoneItem.findMany.mockResolvedValue([
      { mtrl: 30, code: 'Π003', name: 'ZELLIGE NATURAL 10x10', unit1: '101', price: 5 },
      { mtrl: 31, code: 'AM.ZELLI/NAT1010', name: 'Zellige natural 10x10', unit1: '101', price: 5 },
    ]);
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, 7),
      head(2, 1351, '5061', 2, 7),
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      { ...line(1, 30, 100, 500, 7), sodtype: 51, findocs: null },
      { ...line(2, 31, 100, 900, 7), sodtype: 51, findocs: null },
    ]);
    db.itemSameAs.findMany.mockResolvedValue([
      { mtrl: 30, groupKey: 'g1', retired: false },
      { mtrl: 31, groupKey: 'g1', retired: false },
    ]);

    const { rows } = await purchaseToSalesReport();
    const merged = rows.find((r) => r.code === 'Π003')!.family!.merged!;
    expect(merged.codes.sort()).toEqual(['AM.ZELLI/NAT1010', 'Π003']);
    // Πάντα ο κωδικός του προμηθευτή κρατιέται.
    expect(merged.primaryCode).toBe('AM.ZELLI/NAT1010');
    expect(merged.purchasedQty).toBe(100);
    expect(merged.soldQty).toBe(100);
    // Αγορά 100 − τιμολόγηση 100 στο ίδιο έργο: τίποτα δεν εκκρεμεί πια.
    expect(merged.openQty).toBe(0);
    expect(merged.remainders).toEqual([]);
  });

  it('είδος χωρίς δίδυμο δεν παίρνει σήμανση', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1)]);
    db.softoneMtrLine.findMany.mockResolvedValue([{ ...line(1, 10, 10, 100), sodtype: 51, findocs: null }]);
    const { rows } = await purchaseToSalesReport();
    expect(rows[0].family).toBeUndefined();
    expect(rows[0].remainders.every((r) => !r.siblingInvoiced)).toBe(true);
  });

  it('τιμολόγιο ΧΩΡΙΣ έργο κλείνει την εκκρεμότητα του έργου του ίδιου πελάτη', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, 7),            // αγορά 100 για το έργο 7
      head(2, 1351, '5061', 2, null),         // τιμολόγιο στον πελάτη 2 ΧΩΡΙΣ έργο
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      line(1, 10, 100, 3000, 7),
      line(2, 10, 100, 5000, null),
    ]);
    const rep = await purchaseToSalesReport({ year: null });
    const row = rep.rows.find((r) => r.mtrl === 10)!;
    expect(row.remainders).toEqual([]);
  });

  it('το τιμολόγιο χωρίς έργο δεν πιστώνεται σε έργο ΑΛΛΟΥ πελάτη', async () => {
    db.softoneTrader.findMany.mockResolvedValue([
      { trdr: 1, name: 'Προμηθευτής ΑΕ' },
      { trdr: 2, name: 'Πελάτης ΟΕ' },
      { trdr: 3, name: 'Άλλος πελάτης' },
    ]);
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, 7),
      head(2, 1351, '5061', 3, null),         // τιμολόγιο σε ΑΛΛΟΝ πελάτη
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      line(1, 10, 100, 3000, 7),
      line(2, 10, 100, 5000, null),
    ]);
    const rep = await purchaseToSalesReport({ year: null });
    const row = rep.rows.find((r) => r.mtrl === 10)!;
    expect(row.remainders.map((r) => r.openQty)).toEqual([100]);
  });

  it('μια ομάδα με δύο διαφορετικά προϊόντα σπάει σε δύο ενώσεις', async () => {
    // Πλακάκι σε m² (10, 20) και bullnose σε μέτρα (30, 31): ο χρήστης τα σημάδεψε όλα μαζί.
    db.softoneItem.findMany.mockResolvedValue([
      { mtrl: 10, code: 'Π001', name: 'ZELLIGE DARK GREEN', unit1: '102', price: 0 },
      { mtrl: 20, code: 'AM.Z/DAGR', name: 'ΠΛΑΚΑΚΙΑ ZELLIGE DARK GREEN', unit1: '102', price: 0 },
      { mtrl: 30, code: 'Π002', name: 'ZELLIGE BULLNOSE DARK GREEN', unit1: '103', price: 0 },
      { mtrl: 31, code: 'AM.Z/BLDG', name: 'ΠΛΑΚΑΚΙΑ ZELLIGE BULLNOSE DARK GREEN', unit1: '103', price: 0 },
    ]);
    db.softoneUnit.findMany.mockResolvedValue([
      { code: 102, shortcut: 'm²' },
      { code: 103, shortcut: 'Μέτρα' },
    ]);
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      line(1, 10, 5, 500, 7), line(1, 20, 5, 500, 7),
      line(1, 30, 4, 200, 7), line(1, 31, 4, 200, 7),
    ]);
    db.itemSameAs.findMany.mockResolvedValue([10, 20, 30, 31].map((mtrl) => ({ mtrl, groupKey: 'g1', retired: false })));

    const { rows } = await purchaseToSalesReport();
    const f = rows.find((r) => r.code === 'AM.Z/DAGR')!.family!;
    // Τα m² μαζί, τα μέτρα χωριστά — ποτέ τα δύο προϊόντα σε ένα άθροισμα.
    expect(f.merged!.codes.sort()).toEqual(['AM.Z/DAGR', 'Π001']);
    expect(f.merged!.unit).toBe('m²');
    expect(f.mergedOthers?.[0].codes.sort()).toEqual(['AM.Z/BLDG', 'Π002']);
    expect(f.mergedOthers?.[0].unit).toBe('Μέτρα');
  });

  it('τακτοποιημένη εκκρεμότητα βγαίνει από τα σύνολα', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 100, 3000, 7)]);
    db.pendingResolution.findMany.mockResolvedValue([{ mtrl: 10, prjc: 7, kind: 'IN_CONTRACT', note: null }]);

    const { rows, totals } = await purchaseToSalesReport();
    const row = rows.find((r) => r.mtrl === 10)!;
    // Η γραμμή μένει ορατή και σημαδεμένη, αλλά δεν μετράει στα €.
    expect(row.remainders[0].resolved?.kind).toBe('IN_CONTRACT');
    expect(row.suggestedValue).toBe(0);
    expect(totals.suggestedValue).toBe(0);
  });
});
