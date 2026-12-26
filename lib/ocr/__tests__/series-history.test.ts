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

/** Το μητρώο υπηρεσιών: τρεις καινούργιες για αγορές, μία παλιά που ΠΟΥΛΑΜΕ (έχει γραμμές). */
const SERVICES = [
  { mtrl: 755, code: '0000028', name: 'ΛΗΨΗ ΥΠΗΡΕΣΙΩΝ', isService: true },
  { mtrl: 756, code: '0000047', name: 'ΜΕΤΑΦΟΡΙΚΑ ΑΓΟΡΩΝ', isService: true },
  { mtrl: 757, code: '0000099', name: 'ΕΡΓΑΣΙΕΣ ΥΠΕΡΓΟΛΑΒΩΝ', isService: true },
  { mtrl: 115, code: '0000003', name: 'Μεταφορικά', isService: true },
];
const USED_ANYWHERE = new Set([115, 212, 310, 422]);

const LINES = [
  { mtrl: 212, findoc: 1 }, { mtrl: 212, findoc: 2 }, { mtrl: 212, findoc: 3 },
  { mtrl: 310, findoc: 3 }, { mtrl: 422, findoc: 3 },
];

beforeEach(() => {
  vi.clearAllMocks();
  db.softoneFindoc.findMany.mockResolvedValue([
    { findoc: 1, trdr: 900 }, { findoc: 2, trdr: 900 }, { findoc: 3, trdr: 777 },
  ]);
  db.softoneMtrLine.groupBy.mockImplementation((
    { where }: { where: { findoc?: { in: number[] }; mtrl?: { in: number[] } } },
  ) => {
    // Δύο σχήματα: οι γραμμές ΑΥΤΗΣ της σειράς (κατά findoc), και ο έλεγχος «χρησιμοποιήθηκε
    // ποτέ;» του μητρώου υπηρεσιών (κατά mtrl, χωρίς findoc).
    if (!where.findoc) {
      const asked = new Set(where.mtrl?.in ?? []);
      return Promise.resolve([...asked].filter((m) => USED_ANYWHERE.has(m)).map((mtrl) => ({ mtrl, _count: { _all: 1 } })));
    }
    const ids = new Set(where.findoc.in);
    const by = new Map<number, number>();
    for (const r of LINES.filter((x) => ids.has(x.findoc))) by.set(r.mtrl, (by.get(r.mtrl) ?? 0) + 1);
    return Promise.resolve([...by].map(([mtrl, n]) => ({ mtrl, _count: { _all: n } })));
  });
  db.softoneItem.findMany.mockImplementation(({ where }: { where: { isService?: boolean; mtrl?: { in?: number[]; notIn?: number[] } } }) => {
    if (where.isService) {
      const out = where.mtrl?.notIn?.length ? SERVICES.filter((s) => !where.mtrl!.notIn!.includes(s.mtrl)) : SERVICES;
      return Promise.resolve(out);
    }
    return Promise.resolve(ITEMS);
  });
});

describe('είδη από το ιστορικό της σειράς', () => {
  it('φέρνει τα είδη που χρησιμοποιήθηκαν, με τη συχνότητά τους', async () => {
    const rows = await historyItemsForSeries({ sosource: 1251, series: '8051' });
    const used = rows.filter((r) => r.lines > 0);
    expect(used.map((r) => r.code)).toEqual(['0000115', '0000209', '0000321']);
    expect(used[0].lines).toBe(3);
  });

  // Ο ίδιος προμηθευτής χρεώνει ξανά το ίδιο πράγμα: η δική του ιστορία προηγείται της γενικής.
  it('προηγούνται τα είδη του ΙΔΙΟΥ προμηθευτή', async () => {
    const rows = await historyItemsForSeries({ sosource: 1251, series: '8051', trdr: 777 });
    expect(rows[0].fromTrader).toBe(true);
    expect(rows.filter((r) => r.fromTrader).map((r) => r.code).sort()).toEqual(['0000115', '0000209', '0000321']);
  });

  // Τα καινούργια είδη υπηρεσίας δεν έχουν ιστορικό — χωρίς αυτά, μια υπηρεσία αγοράς δεν θα
  // προτεινόταν ΠΟΤΕ στο σωστό μητρώο: το ιστορικό δείχνει μόνο τα παλιά είδη αποθήκης.
  it('φέρνει και τα αχρησιμοποίητα είδη υπηρεσίας, με μηδέν γραμμές', async () => {
    const rows = await historyItemsForSeries({ sosource: 1251, series: '8051' });
    const fresh = rows.filter((r) => r.lines === 0);
    expect(fresh.map((r) => r.code)).toEqual(['0000028', '0000047', '0000099']);
    expect(fresh.every((r) => r.isService && !r.fromTrader)).toBe(true);
  });

  it('είδος υπηρεσίας που ΕΧΕΙ χρησιμοποιηθεί δεν μπαίνει ως καινούργιο', async () => {
    const rows = await historyItemsForSeries({ sosource: 1251, series: '8051' });
    expect(rows.filter((r) => r.mtrl === 115)).toEqual([]);
  });

  it('σειρά χωρίς ιστορικό δίνει μόνο τα καινούργια είδη υπηρεσίας', async () => {
    db.softoneFindoc.findMany.mockResolvedValue([]);
    const rows = await historyItemsForSeries({ sosource: 1261, series: '60' });
    expect(rows.map((r) => r.code)).toEqual(['0000028', '0000047', '0000099']);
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

  // Ίδιο ταίριασμα κειμένου, αλλά το ένα κινεί απόθεμα και το άλλο όχι: για μια υπηρεσία που
  // ΑΓΟΡΑΖΟΥΜΕ σωστό είναι το είδος υπηρεσίας, όσο κι αν το παλιό είδος αποθήκης έχει 43 γραμμές.
  it('με ίδιο ταίριασμα κειμένου προηγείται το είδος ΥΠΗΡΕΣΙΑΣ', () => {
    const fresh = { mtrl: 755, code: '0000028', name: 'ΛΗΨΗ ΥΠΗΡΕΣΙΩΝ', isService: true, lines: 0, fromTrader: false };
    expect(rankHistoryForLine('ΥΠΗΡΕΣΙΕΣ ΛΟΓΙΣΤΗ', [...HIST, fresh])[0].code).toBe('0000028');
  });

  // Δύο υπηρεσίες ταιριάζουν στο «ΜΕΤΑΦ»: κερδίζει αυτή που ΕΙΝΑΙ μεταφορικά, όχι εκείνη που
  // τυχαίνει να τα αναφέρει στο τέλος ενός μακριού ονόματος.
  it('σε ισοπαλία κερδίζει το πιο σφιχτό όνομα', () => {
    const freight = { mtrl: 756, code: '0000047', name: 'ΜΕΤΑΦΟΡΙΚΑ ΑΓΟΡΩΝ', isService: true, lines: 0, fromTrader: false };
    const sample = { mtrl: 211, code: '0000009', name: 'ΣΥΝΘΕΣΗ ΔΕΙΓΜΑΤΟΣ ΣΤΟ ΧΩΡΟ ΜΑΣ ΜΕ ΥΛΙΚΑ ΤΟΥ ΠΕΛΑΤΗ & ΜΕΤΑΦΟΡΑ', isService: true, lines: 0, fromTrader: false };
    expect(rankHistoryForLine('Μεταφορικά παράδοσης', [sample, freight])[0].code).toBe('0000047');
  });

  // Χωρίς ταίριασμα, τα αχρησιμοποίητα είδη υπηρεσίας ΔΕΝ πρέπει να πνίγουν το ιστορικό: σε μια
  // γραμμή «ΣΥΝΟΛΟ ΤΙΜΗΜΑΤΟΣ» το σωστό είναι ό,τι χρησιμοποιεί όντως η σειρά.
  it('χωρίς ταίριασμα το ιστορικό προηγείται των αχρησιμοποίητων υπηρεσιών', () => {
    const fresh = { mtrl: 755, code: '0000028', name: 'ΛΗΨΗ ΥΠΗΡΕΣΙΩΝ', isService: true, lines: 0, fromTrader: false };
    const sales = { mtrl: 211, code: '0000009', name: 'ΣΥΝΘΕΣΗ ΔΕΙΓΜΑΤΟΣ', isService: true, lines: 0, fromTrader: false };
    const out = rankHistoryForLine('ΣΥΝΟΛΟ ΤΙΜΗΜΑΤΟΣ', [sales, fresh, ...HIST]);
    expect(out.slice(0, 2).map((x) => x.code)).toEqual(['0000115', '0000209']);
  });
});
