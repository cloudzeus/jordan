import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = {
  partnerCategory: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
  workType: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
};
vi.mock('@/lib/db', () => ({ prisma: db }));

const { addTaxonomyEntry, taxonomyInput } = await import('@/lib/partner-taxonomy');

beforeEach(() => { vi.clearAllMocks(); });

describe('λίστες συνεργατών', () => {
  it('απορρίπτει πολύ σύντομο όνομα και άγνωστο είδος', () => {
    expect(taxonomyInput.safeParse({ kind: 'category', name: 'Α' }).success).toBe(false);
    expect(taxonomyInput.safeParse({ kind: 'χχχ', name: 'Συνεργείο' }).success).toBe(false);
    expect(taxonomyInput.safeParse({ kind: 'work', name: '  Στεγάνωση  ' })).toMatchObject({ data: { name: 'Στεγάνωση' } });
  });

  // Ο χρήστης θέλει την κατηγορία, όχι μάθημα για τα διπλότυπα.
  it('ίδιο όνομα επιστρέφει την υπάρχουσα εγγραφή, χωρίς δεύτερη', async () => {
    db.partnerCategory.findUnique.mockResolvedValue({ id: 'pcat_crew', name: 'Συνεργείο', color: '#2A7F7F' });
    const r = await addTaxonomyEntry({ kind: 'category', name: 'Συνεργείο' });
    expect(r).toEqual({ id: 'pcat_crew', name: 'Συνεργείο', color: '#2A7F7F' });
    expect(db.partnerCategory.create).not.toHaveBeenCalled();
  });

  it('νέα εργασία μπαίνει στο τέλος της λίστας', async () => {
    db.workType.findUnique.mockResolvedValue(null);
    db.workType.findFirst.mockResolvedValue({ sortOrder: 150 });
    db.workType.create.mockResolvedValue({ id: 'wt_new', name: 'Πισίνες' });
    await addTaxonomyEntry({ kind: 'work', name: 'Πισίνες' });
    expect(db.workType.create).toHaveBeenCalledWith(expect.objectContaining({ data: { name: 'Πισίνες', sortOrder: 160 } }));
  });

  it('πρώτη εγγραφή σε άδεια λίστα ξεκινά από το 10', async () => {
    db.workType.findUnique.mockResolvedValue(null);
    db.workType.findFirst.mockResolvedValue(null);
    db.workType.create.mockResolvedValue({ id: 'wt_first', name: 'Πισίνες' });
    await addTaxonomyEntry({ kind: 'work', name: 'Πισίνες' });
    expect(db.workType.create).toHaveBeenCalledWith(expect.objectContaining({ data: { name: 'Πισίνες', sortOrder: 10 } }));
  });
});
