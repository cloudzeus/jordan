import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = {
  purchaseDocType: { findMany: vi.fn() },
  softoneDocSeries: { findMany: vi.fn() },
};
vi.mock('@/lib/db', () => ({ prisma: db }));
vi.mock('@/lib/ocr/extract', () => ({ callTextLLM: vi.fn(), callTextViaVision: vi.fn(), resolveCfg: vi.fn() }));

const { loadEnabledSeries } = await import('@/lib/ocr/doc-type');

beforeEach(() => { vi.clearAllMocks(); db.purchaseDocType.findMany.mockResolvedValue([]); });

describe('υποψήφιες σειρές για εισερχόμενο παραστατικό', () => {
  /**
   * Σε σειρά ΠΩΛΗΣΕΩΝ δεν καταχωρείται ποτέ εισερχόμενο τιμολόγιο — όσο κι αν είναι
   * «σε χρήση». Αλλιώς ο ταξινομητής βάζει λογαριασμό ΕΥΔΑΠ σε «Τιμολόγιο Παροχής
   * Υπηρεσιών» πωλήσεων και η καρτέλα λέει «άγνωστος προορισμός».
   */
  it('αφήνει έξω τις ενότητες όπου δεν καταχωρείται εισερχόμενο', async () => {
    db.softoneDocSeries.findMany.mockResolvedValue([
      { code: '5067', abbrev: 'ΤΙΜΠΥ', name: 'Τιμολόγιο Παροχής Υπηρεσιών', sosource: 1351 }, // πωλήσεις
      { code: '1001', abbrev: 'ΤΙΜΔ', name: 'Τιμολόγιο Δαπανών', sosource: 1653 },            // πιστωτές
      { code: '1003', abbrev: 'ΕΜΒ', name: 'Έμβασμα από πελάτη', sosource: 1413 },            // εισπράξεις
    ]);
    const rows = await loadEnabledSeries();
    expect(rows.map((r) => `${r.sosource}:${r.code}`)).toEqual(['1653:1001']);
  });

  it('κρατά όλες τις ενότητες που δέχονται εισερχόμενο', async () => {
    db.purchaseDocType.findMany.mockResolvedValue([{ code: '8061', abbrev: 'ΤΑ', name: 'Τιμολόγιο Αγοράς' }]);
    db.softoneDocSeries.findMany.mockResolvedValue([
      { code: '1001', abbrev: 'ΤΔΑ', name: 'Τιμολόγιο Δαπανών', sosource: 1253 },
      { code: '60', abbrev: 'ΤΛΥΠ', name: 'Λήψη Υπηρεσιών', sosource: 1261 },
      { code: '6645', abbrev: 'ΤΙΔΠ', name: 'Τιμολόγιο Δαπανών', sosource: 1553 },
      { code: '1001', abbrev: 'ΤΙΜΔ', name: 'Τιμολόγιο Δαπανών', sosource: 1653 },
    ]);
    const rows = await loadEnabledSeries();
    expect(rows.map((r) => r.sosource).sort()).toEqual([1251, 1253, 1261, 1553, 1653]);
  });
});
