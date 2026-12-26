import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = {
  softoneFindoc: { groupBy: vi.fn() },
  softoneDocSeries: { findMany: vi.fn(), updateMany: vi.fn() },
  purchaseDocType: { findMany: vi.fn(), updateMany: vi.fn() },
};
vi.mock('@/lib/db', () => ({ prisma: db }));

const { markSeriesUsedFromDocuments } = await import('@/lib/doc-series-usage');

beforeEach(() => {
  vi.clearAllMocks();
  db.softoneDocSeries.updateMany.mockResolvedValue({ count: 0 });
  db.purchaseDocType.updateMany.mockResolvedValue({ count: 0 });
});

describe('σήμανση σειρών από τα παραστατικά', () => {
  it('ανάβει μόνο όσες έχουν παραστατικά και δεν ήταν ήδη αναμμένες', async () => {
    db.softoneFindoc.groupBy.mockResolvedValue([
      { sosource: 1351, series: '5001', _count: { _all: 134 } },
      { sosource: 1351, series: '5061', _count: { _all: 69 } },
    ]);
    db.softoneDocSeries.findMany.mockResolvedValue([
      { id: 1, sosource: 1351, code: '5001', enabled: false },
      { id: 2, sosource: 1351, code: '5061', enabled: true },
      { id: 3, sosource: 1351, code: '5099', enabled: false }, // χωρίς παραστατικά — δεν την αγγίζουμε
    ]);
    db.purchaseDocType.findMany.mockResolvedValue([]);
    db.softoneDocSeries.updateMany.mockResolvedValue({ count: 1 });

    const r = await markSeriesUsedFromDocuments();

    expect(db.softoneDocSeries.updateMany).toHaveBeenCalledWith({ where: { id: { in: [1] } }, data: { enabled: true } });
    expect(r).toMatchObject({ marked: 1, already: 1, unknown: [] });
  });

  // Οι αγορές (1251) ζουν σε δικό τους μητρώο — αλλιώς θα έμεναν για πάντα σβηστές.
  it('βρίσκει τις σειρές αγορών στο PurchaseDocType', async () => {
    db.softoneFindoc.groupBy.mockResolvedValue([{ sosource: 1251, series: '8061', _count: { _all: 141 } }]);
    db.softoneDocSeries.findMany.mockResolvedValue([]);
    db.purchaseDocType.findMany.mockResolvedValue([{ id: 7, code: '8061', enabled: false }]);
    db.purchaseDocType.updateMany.mockResolvedValue({ count: 1 });

    const r = await markSeriesUsedFromDocuments();

    expect(db.purchaseDocType.updateMany).toHaveBeenCalledWith({ where: { id: { in: [7] } }, data: { enabled: true } });
    expect(r).toMatchObject({ marked: 1, unknown: [] });
  });

  // Σειρά με παραστατικά που λείπει από το μητρώο: το λέμε, δεν τη σιωπούμε.
  it('αναφέρει τις σειρές που δεν υπάρχουν στο μητρώο', async () => {
    db.softoneFindoc.groupBy.mockResolvedValue([{ sosource: 1351, series: '7099', _count: { _all: 23 } }]);
    db.softoneDocSeries.findMany.mockResolvedValue([]);
    db.purchaseDocType.findMany.mockResolvedValue([]);

    const r = await markSeriesUsedFromDocuments();

    expect(r.marked).toBe(0);
    expect(r.unknown).toEqual([{ sosource: 1351, series: '7099', docs: 23 }]);
    expect(db.softoneDocSeries.updateMany).not.toHaveBeenCalled();
  });

  it('χωρίς παραστατικά δεν γράφει τίποτα', async () => {
    db.softoneFindoc.groupBy.mockResolvedValue([]);
    const r = await markSeriesUsedFromDocuments();
    expect(r).toMatchObject({ marked: 0, already: 0, unknown: [] });
    expect(db.softoneDocSeries.updateMany).not.toHaveBeenCalled();
    expect(db.purchaseDocType.updateMany).not.toHaveBeenCalled();
  });
});
