// Η αμοιβή του συνεργείου γράφεται πλέον στην ΕΡΓΑΣΙΑ (μία δουλειά, ένα συνεργείο, μία αμοιβή),
// αλλά όλα όσα τη διαβάζουν — σύνολα, PDF ανάθεσης, πύλη συνεργείου, περιθώριο — κοιτούν ΓΡΑΜΜΗ.
// Γι' αυτό η αμοιβή μοιράζεται στις γραμμές της εργασίας τη στιγμή της αποθήκευσης.
import { distributeAmount } from '@/lib/rfp/core';

export type FeeTask = { id: string; crewFee?: number | null };
export type FeeLine = { key: string; taskId: string | null; kind: string; qty: number; unitPrice: number; partyKey?: string | null };

/**
 * Αμοιβή ανά γραμμή: η αμοιβή κάθε εργασίας μοιράζεται στις γραμμές υπηρεσίας της (βάρος = αξία)
 * και, αν δεν έχει καμία, στις υπόλοιπες γραμμές της. Γραμμή με δικό της συνεργείο μένει ως έχει.
 */
export function spreadCrewFee(tasks: FeeTask[], lines: FeeLine[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of tasks) {
    if (!(t.crewFee && t.crewFee > 0)) continue;
    const mine = lines.filter((l) => l.taskId === t.id && !l.partyKey);
    const pick = mine.filter((l) => l.kind === 'SERVICE');
    const target = pick.length ? pick : mine;
    for (const [k, v] of distributeAmount(target.map((l) => ({ id: l.key, weight: l.qty * l.unitPrice })), t.crewFee)) out.set(k, v);
  }
  return out;
}

/**
 * Ποιες γραμμές παίρνει η ανάθεση ενός αιτήματος: όταν το αίτημα αφορά ΜΙΑ εργασία, μόνο τις δικές
 * της (το συνεργείο τιμολόγησε αυτήν) — αλλιώς, όπως πριν, κάθε γραμμή υπηρεσίας χωρίς συνεργείο.
 */
export function awardableLines<L extends { kind: string; taskId?: string | null; partyId?: string | null }>(lines: L[], taskId: string | null): L[] {
  if (taskId) {
    const mine = lines.filter((l) => l.taskId === taskId);
    const svc = mine.filter((l) => l.kind === 'SERVICE');
    return svc.length ? svc : mine;
  }
  return lines.filter((l) => l.kind === 'SERVICE' && !l.partyId);
}
