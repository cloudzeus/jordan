import 'server-only';
import { prisma } from '@/lib/db';
import { softoneCall } from '@/lib/softone';
import type { ProjectEditSosource } from '@/lib/document-detail-core';

/**
 * Ανάθεση ΕΡΓΟΥ σε καταχωρημένο παραστατικό (`FINDOC.PRJC`) — η μόνη διόρθωση που κάνει τα ποσά
 * του να μετρήσουν στην καρτέλα του έργου.
 *
 * ΓΡΑΦΕΙ ΣΤΟ SOFTONE. Δύο προφυλάξεις, γιατί το `success: true` ΔΕΝ σημαίνει «αποθηκεύτηκε»:
 *  1. ξαναδιαβάζουμε την κεφαλή με `getData` και συγκρίνουμε το `PRJC`·
 *  2. συγκρίνουμε και το σύνολο με αυτό του καθρέφτη — αν το SoftOne ξαναϋπολόγισε το παραστατικό
 *     στο σώσιμο, το λέμε στον χρήστη αντί να το κρύψουμε.
 *
 * Το EditMaster ΔΕΝ είναι το ίδιο για κάθε ενότητα· επαληθεύτηκε ζωντανά (getData, 27/12/2026) ότι
 * `SALDOC` και `PURDOC` επιστρέφουν την κεφαλή με το `PRJC` της. Το `LINSUPDOC` (λοιπές συναλλαγές
 * προμηθευτών, 1253) διαβάζεται αλλά ΔΕΝ έχει `PRJC` στην κεφαλή, οπότε μένει εκτός.
 * shortcut: μόνο πωλήσεις (1351) και αγορές (1251) — πρόσθεσε ενότητα μόνο αφού επαληθεύσεις με
 * getData ότι η κεφαλή του object έχει PRJC.
 */
// Η λίστα των ενοτήτων ζει στο core (την διαβάζει και η οθόνη)· ο τύπος εδώ επιβάλλει να έχουν όλες object.
const EDIT_OBJECT: Record<ProjectEditSosource, string> = { 1351: 'SALDOC', 1251: 'PURDOC' };

/** Το object που δέχεται το setData για την κεφαλή, ή `null` όταν η ενότητα δεν υποστηρίζεται. */
export function projectEditObject(sosource: number): string | null {
  return EDIT_OBJECT[sosource as ProjectEditSosource] ?? null;
}

export class AssignProjectError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

type S1Head = Record<string, string | number | null | undefined>;
type S1Result = { success?: boolean; error?: string; errorcode?: number; data?: Record<string, S1Head[] | undefined> };

export type AssignResult = {
  fincode: string;
  project: { prjc: number; code: string; name: string };
  /** Το σύνολο άλλαξε στο σώσιμο — ο χρήστης πρέπει να το δει στο SoftOne. */
  totalChanged: boolean;
};

/** Βάζει το έργο στην κεφαλή του παραστατικού και ενημερώνει τον καθρέφτη. Δεν καθαρίζει έργο. */
export async function assignDocumentProject(findoc: number, prjc: number): Promise<AssignResult> {
  const doc = await prisma.softoneFindoc.findUnique({
    where: { findoc },
    select: { findoc: true, fincode: true, sosource: true, prjc: true, total: true, isCancel: true },
  });
  if (!doc) throw new AssignProjectError('Το παραστατικό δεν βρέθηκε.', 404);
  if (doc.isCancel !== 0) throw new AssignProjectError('Το παραστατικό είναι ακυρωμένο — δεν αλλάζει.', 422);
  const object = projectEditObject(doc.sosource);
  if (!object) throw new AssignProjectError('Η ανάθεση έργου υποστηρίζεται μόνο σε πωλήσεις και αγορές.', 422);

  const project = await prisma.softoneProject.findUnique({ where: { prjc }, select: { prjc: true, code: true, name: true } });
  if (!project) throw new AssignProjectError('Το έργο δεν βρέθηκε.', 400);

  const res = await softoneCall<S1Result>('setData', { OBJECT: object, KEY: String(findoc), data: { [object]: [{ PRJC: prjc }] } });
  if (res.success === false) {
    throw new AssignProjectError(res.error || `Το SoftOne απέρριψε την αλλαγή (code ${res.errorcode ?? '?'}).`, 502);
  }

  const back = await softoneCall<S1Result>('getData', { OBJECT: object, KEY: String(findoc) });
  const head = back.data?.[object]?.[0];
  if (!head) throw new AssignProjectError('Η αλλαγή στάλθηκε, αλλά το παραστατικό δεν ξαναδιαβάστηκε — έλεγξέ το στο SoftOne.', 502);
  if (Number(head.PRJC) !== prjc) {
    throw new AssignProjectError('Το SoftOne δέχτηκε την κλήση αλλά το έργο ΔΕΝ αποθηκεύτηκε — έλεγξέ το στο SoftOne.', 502);
  }

  const total = Number(head.SUMAMNT);
  const totalChanged = Number.isFinite(total) && Math.abs(total - doc.total) > 0.01;
  await prisma.softoneFindoc.update({ where: { findoc }, data: { prjc } });
  return { fincode: doc.fincode, project, totalChanged };
}
