import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = {
  softoneFindoc: { findMany: vi.fn() },
  softoneMtrLine: { findMany: vi.fn() },
  softoneItem: { findMany: vi.fn() },
  softoneTrader: { findMany: vi.fn() },
  softoneProject: { findMany: vi.fn() },
  softoneDocSeries: { findMany: vi.fn() },
  softoneUnit: { findMany: vi.fn() },
  purchaseDocType: { findMany: vi.fn() },
  deliveryProjectMatch: { findMany: vi.fn() },
  contractLine: { findMany: vi.fn() },
};
vi.mock('@/lib/db', () => ({ prisma: db }));
vi.mock('@/lib/softone-mirror/read', () => ({ docMirror: async () => ({ freshness: 'fresh', syncedAt: new Date('2026-12-26T08:00:00Z') }) }));

const { pendingInvoicingReport } = await import('@/lib/reports/pending-invoicing');
const { filterGroups } = await import('@/lib/reports/pending-invoicing-core');

const NOW = Date.parse('2026-12-26T00:00:00Z');
const head = (findoc: number, sosource: number, series: string, trdr: number, prjc: number | null = null, day = '2026-10-01') => ({
  findoc, fincode: `Δ-${findoc}`, trnDate: new Date(`${day}T00:00:00Z`), sosource, series, trdr, prjc,
});
const line = (findoc: number, mtrl: number, qty1: number, netLineVal = 0, extra: { prjc?: number | null; findocs?: number | null; sodtype?: number } = {}) => ({
  findoc, mtrl, qty1, netLineVal, prjc: extra.prjc ?? null, findocs: extra.findocs ?? null, sodtype: extra.sodtype ?? 51,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.softoneDocSeries.findMany.mockResolvedValue([
    { code: '5041', name: 'Δελτίο Αποστολής' },
    { code: '5043', name: 'Δελτίο ποσοτικής παραλαβής από πελάτη' },
    { code: '5061', name: 'Τιμολόγιο' },
    { code: '7021', name: 'Παραγγελία' },
  ]);
  db.purchaseDocType.findMany.mockResolvedValue([{ code: '8061', name: 'Τιμολόγιο Αγοράς', section: 'Τιμολόγιο Αγοράς' }]);
  db.softoneItem.findMany.mockResolvedValue([
    { mtrl: 10, code: 'Π001', name: 'Πλακάκι', unit1: '102', price: 40 },
    { mtrl: 20, code: 'Π002', name: 'Βρύση', unit1: '101', price: 0 },
  ]);
  db.softoneTrader.findMany.mockResolvedValue([{ trdr: 2, name: 'Πελάτης ΟΕ' }, { trdr: 1, name: 'Προμηθευτής ΑΕ' }]);
  db.softoneProject.findMany.mockResolvedValue([
    { prjc: 7, code: 'Ε07', name: 'Βίλα Γλυφάδας', isActive: true, closeDate: null },
    { prjc: 8, code: 'Ε08', name: 'Κλειστό έργο', isActive: true, closeDate: new Date('2026-01-01') },
  ]);
  db.softoneUnit.findMany.mockResolvedValue([{ code: 101, shortcut: 'τεμ.' }, { code: 102, shortcut: 'm²' }]);
  db.deliveryProjectMatch.findMany.mockResolvedValue([]);
  db.contractLine.findMany.mockResolvedValue([]);
});

describe('αναφορά «Προς τιμολόγηση» — παραδόσεις', () => {
  it('δελτίο χωρίς τιμολόγιο μένει ανοιχτό, με τιμή από τον τιμοκατάλογο', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1351, '5041', 2, 7, '2026-09-26')]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 25)]);

    const r = await pendingInvoicingReport(NOW);
    expect(r.groups).toHaveLength(1);
    const g = r.groups[0];
    expect(g).toMatchObject({ kind: 'project', label: 'Ε07 · Βίλα Γλυφάδας', docCount: 1, amount: 1000 });
    expect(g.docs[0].ageDays).toBe(91);
    expect(g.docs[0].lines[0]).toMatchObject({ openQty: 25, unitPrice: 40, priceSource: 'catalog', amount: 1000 });
  });

  it('τιμολογημένο δελτίο φεύγει· μερικώς τιμολογημένο κρατά μόνο το υπόλοιπο', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1351, '5041', 2, 7), head(2, 1351, '5041', 2, 7), head(3, 1351, '5061', 2, 7),
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      line(1, 10, 25), // τιμολογήθηκε ολόκληρο
      line(2, 10, 40), // τιμολογήθηκαν 10 από 40
      line(3, 10, 25, 1000, { findocs: 1 }),
      line(3, 10, 10, 400, { findocs: 2 }),
    ]);

    const r = await pendingInvoicingReport(NOW);
    const docs = r.groups.flatMap((g) => g.docs);
    expect(docs.map((d) => d.findoc)).toEqual([2]);
    expect(docs[0].lines[0]).toMatchObject({ deliveredQty: 40, invoicedQty: 10, openQty: 30 });
  });

  it('τιμολόγιο κομμένο κατευθείαν από την παραγγελία καλύπτει και το δελτίο της', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(9, 1351, '7021', 2, 7), head(1, 1351, '5041', 2, 7), head(3, 1351, '5061', 2, 7),
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([
      line(9, 10, 25, 1200),
      line(1, 10, 25, 0, { findocs: 9 }), // το δελτίο βγήκε από την παραγγελία 9
      line(3, 10, 25, 1200, { findocs: 9 }), // …και το τιμολόγιο επίσης
    ]);

    const r = await pendingInvoicingReport(NOW);
    expect(r.groups).toHaveLength(0);
  });

  it('«δελτίο ποσοτικής παραλαβής από πελάτη» δεν είναι προς τιμολόγηση', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1351, '5043', 2, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 25)]);

    const r = await pendingInvoicingReport(NOW);
    expect(r.groups).toHaveLength(0);
  });

  it('δελτίο χωρίς έργο ομαδοποιείται στον πελάτη — και η αντιστοίχιση της εφαρμογής το πάει στο έργο', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1351, '5041', 2)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 20, 3)]);

    const before = await pendingInvoicingReport(NOW);
    expect(before.groups[0]).toMatchObject({ kind: 'customer', label: 'Πελάτης ΟΕ', prjc: null });
    expect(before.groups[0].docs[0]).toMatchObject({ projectFrom: null, unpricedLines: 1 });

    db.deliveryProjectMatch.findMany.mockResolvedValue([{ findoc: 1, prjc: 7 }]);
    const after = await pendingInvoicingReport(NOW);
    expect(after.groups[0]).toMatchObject({ kind: 'project', label: 'Ε07 · Βίλα Γλυφάδας' });
    expect(after.groups[0].docs[0].projectFrom).toBe('app');
  });

  it('η τιμή της σύμβασης του έργου νικά τον τιμοκατάλογο', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1351, '5041', 2, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 10)]);
    db.contractLine.findMany.mockResolvedValue([
      { mtrl: 10, unitPrice: 100, discount: 10, contract: { prjc: 7, stage: 'CONTRACT', updatedAt: new Date('2026-05-01') } },
      { mtrl: 10, unitPrice: 80, discount: 0, contract: { prjc: 7, stage: 'OFFER', updatedAt: new Date('2026-06-01') } },
    ]);

    const r = await pendingInvoicingReport(NOW);
    expect(r.groups[0].docs[0].lines[0]).toMatchObject({ unitPrice: 90, priceSource: 'contract', amount: 900 });
  });

  it('τα φίλτρα ηλικίας και σειράς κόβουν δελτία και ξαναμετρούν τα σύνολα', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1351, '5041', 2, 7, '2026-12-20'), head(2, 1351, '5041', 2, 7, '2026-01-10'),
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 1), line(2, 10, 2)]);

    const r = await pendingInvoicingReport(NOW);
    expect(r.groups[0].docCount).toBe(2);
    const old = filterGroups(r.groups, { group: 'all', age: '90', series: [] });
    expect(old[0].docCount).toBe(1);
    expect(old[0].amount).toBe(80);
    expect(filterGroups(r.groups, { group: 'all', age: 'all', series: ['9999'] })).toHaveLength(0);
    expect(filterGroups(r.groups, { group: 'noProject', age: 'all', series: [] })).toHaveLength(0);
  });
});

describe('αναφορά «Προς τιμολόγηση» — υλικά έργων', () => {
  it('δείχνει το κόστος των υλικών του έργου που δεν τιμολογήθηκαν', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([
      head(1, 1251, '8061', 1, 7), // αγορά 100 m² × 10 € για το έργο
      head(2, 1351, '5061', 2, 7), // τιμολογήθηκαν 30 m²
    ]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 100, 1000), line(2, 10, 30, 1500)]);

    const r = await pendingInvoicingReport(NOW);
    expect(r.materials).toHaveLength(1);
    expect(r.materials[0]).toMatchObject({ code: 'Ε07', boughtCost: 1000, invoicedRevenue: 1500, openCost: 700 });
    expect(r.materials[0].items[0]).toMatchObject({ boughtQty: 100, invoicedQty: 30, openQty: 70, openCost: 700 });
  });

  it('έργο με όλα τα υλικά τιμολογημένα δεν εμφανίζεται', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([head(1, 1251, '8061', 1, 7), head(2, 1351, '5061', 2, 7)]);
    db.softoneMtrLine.findMany.mockResolvedValue([line(1, 10, 100, 1000), line(2, 10, 100, 4000)]);

    const r = await pendingInvoicingReport(NOW);
    expect(r.materials).toHaveLength(0);
  });
});
