// lib/scheduled-tasks/runner.ts — SERVER. Εκτέλεση και κατάσταση των προγραμματισμένων εργασιών.
//
// Μία τη φορά, ΑΝΑ ΕΡΓΑΣΙΑ, σε όλα τα instances που βλέπουν την ίδια βάση: χρησιμοποιούμε τη
// μίσθωση του καθρέφτη (lib/softone-mirror/lock.ts) — ίδιο πρόβλημα, ίδια λύση, καμία δεύτερη
// υλοποίηση. Η μίσθωση λήγει μόνη της, ώστε ένα deploy στη μέση μιας εργασίας να μην την
// κλειδώνει για πάντα.
import 'server-only';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/db';
import { acquireLease, leaseHolder, releaseLease, renewLease } from '@/lib/softone-mirror/lock';
import { isDue, scheduleLabel, VALID_DAILY_AT, type TaskSchedule } from './core';
import { TASK_BY_KEY, TASKS, type TaskDef } from './registry';

const DEFAULT_MAX_MS = 10 * 60_000;
const RENEW_EVERY_MS = 30_000;
const RUNS_KEPT = 20;

const leaseName = (key: string) => `scheduled-task:${key}`;

/** Το πρόγραμμα που ισχύει: ό,τι όρισε ο χρήστης, αλλιώς η προεπιλογή του μητρώου. */
function effective(def: TaskDef, row: { everyMin: number | null; dailyAt: string | null } | undefined): TaskSchedule {
  if (row?.dailyAt && VALID_DAILY_AT.test(row.dailyAt)) return { dailyAt: row.dailyAt };
  if (row?.everyMin && row.everyMin > 0) return { everyMin: row.everyMin };
  return def.dailyAt ? { dailyAt: def.dailyAt } : { everyMin: def.everyMin ?? 0 };
}

export type TaskView = {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  schedule: TaskSchedule;
  scheduleText: string;
  isDefaultSchedule: boolean;
  lastRunAt: string | null;
  lastOkAt: string | null;
  lastMs: number | null;
  lastError: string | null;
  running: boolean;
  runs: { id: string; startedAt: string; ms: number; ok: boolean; message: string | null; trigger: string }[];
};

/** Το μητρώο όπως το βλέπει η οθόνη: ορισμοί + κατάσταση + οι τελευταίες εκτελέσεις. */
export async function listTasks(): Promise<TaskView[]> {
  const keys = TASKS.map((t) => t.key);
  const [rows, runs] = await Promise.all([
    prisma.scheduledTask.findMany({ where: { key: { in: keys } } }),
    prisma.scheduledTaskRun.findMany({ where: { key: { in: keys } }, orderBy: { startedAt: 'desc' }, take: RUNS_KEPT * keys.length }),
  ]);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const holders = await Promise.all(keys.map((k) => leaseHolder(leaseName(k))));
  return TASKS.map((def, i) => {
    const row = byKey.get(def.key);
    const schedule = effective(def, row);
    return {
      key: def.key,
      label: def.label,
      description: def.description,
      enabled: row?.enabled ?? true,
      schedule,
      scheduleText: scheduleLabel(schedule),
      isDefaultSchedule: !row?.dailyAt && !row?.everyMin,
      lastRunAt: row?.lastRunAt?.toISOString() ?? null,
      lastOkAt: row?.lastOkAt?.toISOString() ?? null,
      lastMs: row?.lastMs ?? null,
      lastError: row?.lastError ?? null,
      running: holders[i] != null,
      runs: runs
        .filter((r) => r.key === def.key)
        .slice(0, 5)
        .map((r) => ({ id: r.id, startedAt: r.startedAt.toISOString(), ms: r.ms, ok: r.ok, message: r.message, trigger: r.trigger })),
    };
  });
}

/** Αλλαγή προγράμματος ή διακόπτη. `dailyAt` και `everyMin` αλληλοαναιρούνται. */
export async function updateTask(key: string, patch: { enabled?: boolean; dailyAt?: string | null; everyMin?: number | null }) {
  if (!TASK_BY_KEY.has(key)) throw new Error(`Άγνωστη εργασία: ${key}`);
  const data: { enabled?: boolean; dailyAt?: string | null; everyMin?: number | null } = {};
  if (patch.enabled !== undefined) data.enabled = patch.enabled;
  if (patch.dailyAt !== undefined) {
    if (patch.dailyAt && !VALID_DAILY_AT.test(patch.dailyAt)) throw new Error('Η ώρα θέλει μορφή ΩΩ:ΛΛ (π.χ. 03:30).');
    data.dailyAt = patch.dailyAt || null;
    if (patch.dailyAt) data.everyMin = null;
  }
  if (patch.everyMin !== undefined) {
    if (patch.everyMin != null && (!Number.isInteger(patch.everyMin) || patch.everyMin < 5)) throw new Error('Το διάστημα θέλει ακέραια λεπτά, τουλάχιστον 5.');
    data.everyMin = patch.everyMin ?? null;
    if (patch.everyMin) data.dailyAt = null;
  }
  await prisma.scheduledTask.upsert({ where: { key }, create: { key, ...data }, update: data });
}

export type RunOutcome = { key: string; ok: boolean; ms: number; message: string; skipped?: 'busy' };

/**
 * Τρέχει ΜΙΑ εργασία, αν δεν την τρέχει ήδη κάποιος άλλος. Το σφάλμα δεν ξαναπετιέται: γράφεται
 * στο ιστορικό και επιστρέφεται — ο worker δεν πρέπει να πέσει επειδή μια εργασία απέτυχε.
 */
export async function runTask(key: string, trigger: 'worker' | 'manual'): Promise<RunOutcome> {
  const def = TASK_BY_KEY.get(key);
  if (!def) throw new Error(`Άγνωστη εργασία: ${key}`);
  const name = leaseName(key);
  const owner = randomUUID();
  const ttl = def.maxMs ?? DEFAULT_MAX_MS;
  if (!(await acquireLease(name, owner, ttl))) return { key, ok: false, ms: 0, message: 'Τρέχει ήδη', skipped: 'busy' };

  const startedAt = new Date();
  const t0 = Date.now();
  // Σφραγίζουμε ΤΗΝ ΑΡΧΗ: αν ο server πέσει στη μέση, η εργασία δεν ξαναρχίζει αμέσως σε βρόχο.
  await prisma.scheduledTask.upsert({ where: { key }, create: { key, lastRunAt: startedAt }, update: { lastRunAt: startedAt } });

  const renew = setInterval(() => { void renewLease(name, owner, ttl); }, RENEW_EVERY_MS);
  renew.unref?.();
  let ok = false;
  let message: string;
  try {
    message = (await def.run()) || 'Ολοκληρώθηκε';
    ok = true;
  } catch (e) {
    message = (e as Error).message || 'Άγνωστο σφάλμα';
  } finally {
    clearInterval(renew);
    await releaseLease(name, owner).catch(() => {});
  }

  const ms = Date.now() - t0;
  await prisma.scheduledTask.update({
    where: { key },
    data: { lastMs: ms, lastError: ok ? null : message.slice(0, 2000), ...(ok ? { lastOkAt: new Date() } : {}) },
  });
  await prisma.scheduledTaskRun.create({ data: { key, startedAt, ms, ok, message: message.slice(0, 2000), trigger } });
  // Κρατάμε τις τελευταίες — το ιστορικό είναι για να βλέπεις τι έγινε, όχι αρχείο.
  const old = await prisma.scheduledTaskRun.findMany({ where: { key }, orderBy: { startedAt: 'desc' }, skip: RUNS_KEPT, select: { id: true } });
  if (old.length) await prisma.scheduledTaskRun.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });

  return { key, ok, ms, message };
}

/**
 * Ένας χτύπος: τρέχει ό,τι οφείλεται, σειριακά (δύο βαριές αναγνώσεις SoftOne μαζί δεν βοηθούν).
 *
 * Η κατάσταση διαβάζεται ΠΡΙΝ ΑΠΟ ΚΑΘΕ εργασία, όχι μία φορά στην αρχή: μια βαριά εργασία κρατά
 * λεπτά, και στο μεταξύ ένας άλλος χτύπος (ή άλλο instance) μπορεί να έχει ήδη τρέξει την επόμενη.
 * Με μία ανάγνωση στην αρχή η εργασία έτρεχε δεύτερη φορά.
 */
export async function runDueTasks(now = new Date()): Promise<RunOutcome[]> {
  const out: RunOutcome[] = [];
  for (const def of TASKS) {
    const row = (await prisma.scheduledTask.findUnique({ where: { key: def.key } })) ?? undefined;
    if (row && !row.enabled) continue;
    if (!isDue(effective(def, row), row?.lastRunAt ?? null, now)) continue;
    out.push(await runTask(def.key, 'worker'));
  }
  return out;
}
