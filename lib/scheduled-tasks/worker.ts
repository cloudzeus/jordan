// lib/scheduled-tasks/worker.ts — SERVER. Ο χτύπος που τρέχει τις προγραμματισμένες εργασίες,
// από το instrumentation.ts. Χτυπά ανά λεπτό και μόνο ΚΟΙΤΑΖΕΙ τι οφείλεται· ποια τρέχει και
// πότε το λένε το μητρώο (registry.ts) και η βάση.
//
// Σιωπηλός στις ήσυχες ώρες: τυπώνει μόνο όταν κάτι έτρεξε ή απέτυχε. Δεν τρέχει με
// `JOBS_DISABLED=1` (σταθερό preview) ούτε σε tests/scripts, ίδια με τους άλλους δύο worker.
// Δύο instances δεν συγκρούονται: τη σειρά την κρατά η μίσθωση ανά εργασία.
import 'server-only';
import { runDueTasks } from './runner';

const INTERVAL_MS = 60_000;
const FIRST_DELAY_MS = 45_000;

const g = globalThis as unknown as { __scheduledTasksWorker?: ReturnType<typeof setInterval> };

export function scheduledTasksDisabled(): boolean {
  if (process.env.JOBS_DISABLED === '1' || process.env.SCHEDULED_TASKS_DISABLED === '1') return true;
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return true;
  return (process.env.NEXT_RUNTIME ?? '') !== 'nodejs';
}

async function tick(): Promise<void> {
  // Τυλιγμένο ολόκληρο: εξαίρεση που ξεφεύγει από setInterval ρίχνει τη διεργασία του server.
  try {
    const out = await runDueTasks();
    for (const r of out) {
      if (r.skipped) continue;
      console.log(`[scheduled-tasks] ${r.key}: ${r.ok ? 'ok' : 'ΣΦΑΛΜΑ'} — ${r.message} (${r.ms}ms)`);
    }
  } catch (e) {
    console.error('[scheduled-tasks] tick', (e as Error).message);
  }
}

export function startScheduledTasksWorker(): boolean {
  if (scheduledTasksDisabled() || g.__scheduledTasksWorker) return false;
  const first = setTimeout(() => { void tick(); }, FIRST_DELAY_MS);
  first.unref?.();
  g.__scheduledTasksWorker = setInterval(() => { void tick(); }, INTERVAL_MS);
  g.__scheduledTasksWorker.unref?.();
  console.log('[scheduled-tasks] worker started (έλεγχος κάθε 60″)');
  return true;
}
