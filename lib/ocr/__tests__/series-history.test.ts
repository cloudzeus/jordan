// «Πώς καταχωρίστηκαν τα προηγούμενα παραστατικά ΑΥΤΗΣ της σειράς;»
//
// Στα 50 «Τιμολόγια Λήψης Υπηρεσιών» της εγκατάστασης, οι 43 γραμμές πήγαν στο ίδιο είδος
// (0000115 ΥΠΗΡΕΣΙΕΣ) — αυτό δεν είναι πρόταση που μαντεύουμε, είναι η ίδια η πρακτική τους.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = {
  softoneFindoc: { findMany: vi.fn() },
  softoneMtrLine: { groupBy: vi.fn() },
  softoneItem: { findMany: vi.fn() },
};
vi.mock('@/lib/db', () => ({ prisma: db }));

const { historyItemsForSeries, rankHistoryForLine } = await import('@/lib/ocr/series-history');

const ITEMS = [
  { mtrl: 212, code: '0000115', name: 'ΥΠΗΡΕΣΙΕΣ', isService: false },
  { mtrl: 310, code: '0000209', name: 'ΜΕΤΑΦΟΡΑ ΕΜΠΟΡΕΥΜΑΤΩΝ', isService: false },
  { mtrl: 422, code: '0000321', name: 'ΕΡΓΑΣΙΕΣ', isService: false },
];

beforeEach(() => {
  vi.clearAllMocks();
  db.softoneFindoc.findMany.mockResolvedValue([
    { findoc: 1, trdr: 900 }, { findoc: 2, trdr: 900 }, { findoc: 3, trdr: 777 },
  ]);
  db.softoneMtrLine.groupBy.mockImplementation(({ where }: { where: { findoc: { in: number[] } } }) => {
    const ids = new Set(where.findoc.in);
    const rows = [
      { mtrl: 212, findoc: 1 }, { mtrl: 212, findoc: 2 }, { mtrl: 212, findoc: 3 },
      { mtrl: 310, findoc: 3 }, { mtrl: 422, findoc: 3 },
    ].filter((r) => ids.has(r.findoc));
    const by = new Map<number, number>();
    for (const r of rows) by.set(r.mtrl, (by.get(r.mtrl) ?? 0) + 1);
    return Promise.resolve([...by].map(([mtrl, n]) => ({ mtrl, _count: { _all: n } })));
  });
  db.softoneItem.findMany.mockResolvedValue(ITEMS);
});

describe('είδη από το ιστορικό της σειράς', () => {
  it('φέρνει τα είδη που χρησιμοποιήθηκαν, με τη συχνότητά τους', async () => {
    const rows = await historyItemsForSeries({ sosource: 1251, series: '8051' });
    expect(rows.map((r) => r.code)).toEqual(['0000115', '0000209', '0000321']);
    expect(rows[0].lines).toBe(3);
  });

  // Ο ίδιος προμηθευτής χρεώνει ξανά το ίδιο πράγμα: η δική του ιστορία προηγείται της γενικής.
  it('προηγούνται τα είδη του ΙΔΙΟΥ προμηθευτή', async () => {
    const rows = await historyItemsForSeries({ sosource: 1251, series: '8051', trdr: 777 });
    expect(rows[0].fromTrader).toBe(true);
    expect(rows.filter((r) => r.fromTrader).map((r) => r.code).sort()).toEqual(['0000115', '0000209', '0000321']);
  });

  it('σειρά χωρίς ιστορικό δεν δίνει τίποτα', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([]);
    expect(await historyItemsForSeries({ sosource: 1261, series: '60' })).toEqual([]);
    expect(db.softoneMtrLine.groupBy).not.toHaveBeenCalled();
  });

  it('είδος που έχει φύγει από το μητρώο δεν προτείνεται', async () => {
    db.softoneItem.findMany.mockResolvedValue(ITEMS.filter((i) => i.mtrl !== 212));
    const rows = await historyItemsForSeries({ sosource: 1251, series: '8051' });
    expect(rows.map((r) => r.mtrl)).not.toContain(212);
  });
});

describe('κατάταξη ανά γραμμή', () => {
  const HIST = [
    { mtrl: 212, code: '0000115', name: 'ΥΠΗΡΕΣΙΕΣ', isService: false, lines: 43, fromTrader: false },
    { mtrl: 310, code: '0000209', name: 'ΜΕΤΑΦΟΡΑ ΕΜΠΟΡΕΥΜΑΤΩΝ', isService: false, lines: 3, fromTrader: false },
  ];

  // Το κείμενο της γραμμής νικά τη συχνότητα: «Μεταφορικά» πάει στη ΜΕΤΑΦΟΡΑ ΕΜΠΟΡΕΥΜΑΤΩΝ,
  // όσο κι αν το γενικό «ΥΠΗΡΕΣΙΕΣ» είναι δεκαπλάσια συχνό.
  it('το κείμενο της γραμμής προηγείται της συχνότητας', () => {
    expect(rankHistoryForLine('Μεταφορικά έξοδα', HIST)[0].code).toBe('0000209');
  });

  it('χωρίς ταίριασμα κειμένου κερδίζει το συχνότερο', () => {
    expect(rankHistoryForLine('ΣΥΝΟΛΟ ΤΙΜΗΜΑΤΟΣ', HIST)[0].code).toBe('0000115');
  });

  it('το είδος του ίδιου προμηθευτή προηγείται του συχνότερου', () => {
    const withTrader = [HIST[0], { ...HIST[1], fromTrader: true }];
    expect(rankHistoryForLine('ΣΥΝΟΛΟ ΤΙΜΗΜΑΤΟΣ', withTrader)[0].code).toBe('0000209');
  });
});
