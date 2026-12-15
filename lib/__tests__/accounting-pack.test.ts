import { describe, expect, it } from 'vitest';
import { monthLabel, monthOf, packRows, packTotals, type PackDoc } from '@/lib/accounting-pack';

const doc = (over: Partial<PackDoc> & { date?: string; number?: string; name?: string; net?: number; vat?: number } = {}): PackDoc => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  fileName: 'τιμολόγιο',
  originalName: over.originalName ?? 'scan.pdf',
  mimeType: over.mimeType ?? 'application/pdf',
  storageKey: 'ocr/x.pdf',
  docType: 'INVOICE',
  postedRef: over.postedRef ?? null,
  softoneName: null,
  softoneSeries: null,
  items: over.items ?? [{ softoneCode: '64.98.0001', code: null, name: 'Δαπάνη', softonePrjc: 12 }],
  extractedData: null,
  document: over.document ?? {
    date: over.date ?? '2026-12-04',
    type: { label: 'ΤΙΜΟΛΟΓΙΟ', series: 'Α', number: over.number ?? '1001', myDataType: null },
    issuer: { name: over.name ?? 'ΔΕΗ ΑΕ', vat: '090000045' },
    totals: { net: over.net ?? 100, vatAmount: over.vat ?? 24, total: (over.net ?? 100) + (over.vat ?? 24) },
    vatBreakdown: [{ rate: 24, net: over.net ?? 100, vat: over.vat ?? 24 }],
    lines: [],
  },
});

describe('monthOf', () => {
  it('διαβάζει τον μήνα από την ημερομηνία έκδοσης', () => {
    expect(monthOf(doc({ date: '2026-12-04' }))).toBe('2026-12');
  });
  it('δέχεται και ελληνική μορφή ημερομηνίας', () => {
    expect(monthOf(doc({ date: '04/12/2026' }))).toBe('2026-12');
  });
  it('επιστρέφει null όταν δεν υπάρχει αναγνωρίσιμη ημερομηνία', () => {
    expect(monthOf(doc({ date: 'άγνωστη' }))).toBeNull();
  });
});

describe('packRows', () => {
  it('ταξινομεί κατά ημερομηνία', () => {
    const rows = packRows([doc({ date: '2026-12-20' }), doc({ date: '2026-12-02' })]);
    expect(rows.map((r) => r.date)).toEqual(['2026-12-02', '2026-12-20']);
  });

  it('δίνει μοναδικό όνομα αρχείου σε δύο ίδια παραστατικά', () => {
    const rows = packRows([doc({ id: 'a' }), doc({ id: 'b' })]);
    expect(rows[0].file).not.toBe(rows[1].file);
    expect(rows[1].file).toContain('(2)');
  });

  it('το όνομα αρχείου κρατά ημερομηνία, εκδότη και αριθμό', () => {
    const [r] = packRows([doc({ date: '2026-12-04', name: 'ΔΕΗ ΑΕ', number: 'Α-77' })]);
    expect(r.file).toBe('2026-12-04_ΔΕΗ ΑΕ_Α-77.pdf');
  });

  it('καθαρίζει χαρακτήρες που δεν στέκουν σε όνομα αρχείου', () => {
    const [r] = packRows([doc({ name: 'ΑΦΟΙ Α/Β: ΟΕ', number: '1/2026' })]);
    expect(r.file).not.toMatch(/[\\/:*?"<>|]/);
  });

  it('κρατά την κατάληξη της εικόνας', () => {
    const [r] = packRows([doc({ mimeType: 'image/jpeg', originalName: 'απόδειξη.jpeg' })]);
    expect(r.file.endsWith('.jpeg')).toBe(true);
  });

  it('γράφει λογαριασμό και έργο της γραμμής', () => {
    const [r] = packRows([doc()]);
    expect(r.accounts).toBe('64.98.0001');
    expect(r.projects).toBe('12');
  });
});

describe('packTotals', () => {
  it('αθροίζει και ομαδοποιεί τον ΦΠΑ ανά συντελεστή', () => {
    const rows = packRows([doc({ net: 100, vat: 24 }), doc({ net: 50, vat: 12 })]);
    const t = packTotals(rows);
    expect(t.count).toBe(2);
    expect(t.net).toBe(150);
    expect(t.vatAmount).toBe(36);
    expect(t.total).toBe(186);
    expect(t.byRate).toEqual([{ rate: 24, net: 150, vat: 36 }]);
  });

  it('μετρά όσα δεν έχουν σταλεί στο SoftOne', () => {
    const rows = packRows([doc({ postedRef: 'ΤΔΑ-5' }), doc()]);
    expect(packTotals(rows).notPosted).toBe(1);
  });

  it('στρογγυλοποιεί μία φορά στο σύνολο', () => {
    const rows = packRows([doc({ net: 0.44, vat: 0.11 }), doc({ net: 0.44, vat: 0.11 }), doc({ net: 0.44, vat: 0.11 })]);
    expect(packTotals(rows).net).toBe(1.32);
  });
});

describe('monthLabel', () => {
  it('γράφει τον μήνα στα ελληνικά', () => {
    expect(monthLabel('2026-12')).toBe('Δεκέμβριος 2026');
  });
});
