import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { softone, db } = vi.hoisted(() => ({
  softone: { softoneCall: vi.fn() },
  db: {
    softoneFindoc: { findUnique: vi.fn(), update: vi.fn() },
    softoneProject: { findUnique: vi.fn() },
  },
}));
vi.mock('@/lib/softone', () => softone);
vi.mock('@/lib/db', () => ({ prisma: db }));

import { assignDocumentProject, projectEditObject, AssignProjectError } from '../document-project';

const SALE = { findoc: 500, fincode: 'ΤΙΜ000123', sosource: 1351, prjc: null, total: 1240, isCancel: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  db.softoneFindoc.findUnique.mockResolvedValue(SALE);
  db.softoneProject.findUnique.mockResolvedValue({ prjc: 7, code: 'Ε-007', name: 'Κατοικία Αθήνα' });
  db.softoneFindoc.update.mockResolvedValue({});
});

/** Η κεφαλή όπως την ξαναδιαβάζουμε μετά το setData. */
const readBack = (head: Record<string, string>) => ({ success: true, data: { SALDOC: [head] } });

describe('projectEditObject', () => {
  it('μόνο οι ενότητες που επαληθεύτηκαν', () => {
    expect(projectEditObject(1351)).toBe('SALDOC');
    expect(projectEditObject(1251)).toBe('PURDOC');
    expect(projectEditObject(1253)).toBeNull(); // διαβάζεται, αλλά η κεφαλή του δεν έχει PRJC
    expect(projectEditObject(1413)).toBeNull();
  });
});

describe('assignDocumentProject', () => {
  it('γράφει μόνο το PRJC, επαληθεύει με getData και ενημερώνει τον καθρέφτη', async () => {
    softone.softoneCall
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce(readBack({ PRJC: '7', SUMAMNT: '1240' }));
    const r = await assignDocumentProject(500, 7);
    expect(softone.softoneCall.mock.calls[0]).toEqual(['setData', {
      OBJECT: 'SALDOC', KEY: '500', data: { SALDOC: [{ PRJC: 7 }] },
    }]);
    expect(softone.softoneCall.mock.calls[1]).toEqual(['getData', { OBJECT: 'SALDOC', KEY: '500' }]);
    expect(db.softoneFindoc.update).toHaveBeenCalledWith({ where: { findoc: 500 }, data: { prjc: 7 } });
    expect(r).toMatchObject({ fincode: 'ΤΙΜ000123', totalChanged: false, project: { code: 'Ε-007' } });
  });

  it('«success» χωρίς να αποθηκευτεί ⇒ σφάλμα και ΚΑΜΙΑ αλλαγή στον καθρέφτη', async () => {
    softone.softoneCall
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce(readBack({ PRJC: '0', SUMAMNT: '1240' }));
    await expect(assignDocumentProject(500, 7)).rejects.toBeInstanceOf(AssignProjectError);
    expect(db.softoneFindoc.update).not.toHaveBeenCalled();
  });

  it('αν το SoftOne ξαναϋπολόγισε το σύνολο, το λέει', async () => {
    softone.softoneCall
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce(readBack({ PRJC: '7', SUMAMNT: '1300' }));
    await expect(assignDocumentProject(500, 7)).resolves.toMatchObject({ totalChanged: true });
  });

  it('απόρριψη από το SoftOne ⇒ δεν διαβάζει πίσω και δεν γράφει', async () => {
    softone.softoneCall.mockResolvedValueOnce({ success: false, error: 'Κλειδωμένο παραστατικό', errorcode: 0 });
    await expect(assignDocumentProject(500, 7)).rejects.toThrow('Κλειδωμένο παραστατικό');
    expect(softone.softoneCall).toHaveBeenCalledTimes(1);
    expect(db.softoneFindoc.update).not.toHaveBeenCalled();
  });

  it('δεν αγγίζει ακυρωμένα, άγνωστες ενότητες ή άγνωστο έργο', async () => {
    db.softoneFindoc.findUnique.mockResolvedValueOnce({ ...SALE, isCancel: 1 });
    await expect(assignDocumentProject(500, 7)).rejects.toThrow('ακυρωμένο');

    db.softoneFindoc.findUnique.mockResolvedValueOnce({ ...SALE, sosource: 1413 });
    await expect(assignDocumentProject(500, 7)).rejects.toThrow('πωλήσεις και αγορές');

    db.softoneProject.findUnique.mockResolvedValueOnce(null);
    await expect(assignDocumentProject(500, 7)).rejects.toThrow('έργο δεν βρέθηκε');

    expect(softone.softoneCall).not.toHaveBeenCalled();
  });
});
