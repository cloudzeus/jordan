import 'server-only';
import { prisma } from '@/lib/db';
import { softoneGetTable } from '@/lib/softone';
import { runMirrorCycle } from '@/lib/softone-mirror/sync';
import { syncClassifications } from '@/lib/item-classifications';
import { syncSupplierProducts } from '@/lib/softone-sync/supplier-products';
import { resyncAllSoftone } from '@/lib/softone-sync/resync';
import { pruneOldBackups, runBackup } from '@/lib/backup';
import { getSetting } from '@/lib/settings';

/**
 * ΤΙ τρέχει προγραμματισμένα. Το μητρώο ζει στον ΚΩΔΙΚΑ — στη βάση μένει μόνο πότε τρέχει η
 * καθεμιά και τι έγινε (lib/scheduled-tasks/runner.ts).
 *
 * Κάθε εργασία είναι μια ΥΠΑΡΧΟΥΣΑ συνάρτηση που μέχρι τώρα την καλούσε κάποιος με το χέρι — από
 * οθόνη, από script ή από εξωτερικό cron. Καμία δεύτερη υλοποίηση: ο προγραμματιστής εδώ μόνο
 * αποφασίζει ΠΟΤΕ, και επιστρέφει μια γραμμή περίληψης για το ιστορικό.
 *
 * Ο καθρέφτης SoftOne ΔΕΝ είναι εδώ: έχει δικό του worker με ρυθμό ανά πίνακα
 * (lib/softone-mirror/worker.ts). Εδώ μπαίνει μόνο η νυχτερινή του ΠΛΗΡΗΣ συμφωνία.
 */

export type TaskDef = {
  key: string;
  label: string;
  description: string;
  /** Προεπιλεγμένο πρόγραμμα· ο χρήστης το αλλάζει από την οθόνη. */
  dailyAt?: string;
  everyMin?: number;
  /** Πόσο το πολύ κρατά — μετά από τόσο η μίσθωση θεωρείται ορφανή. */
  maxMs?: number;
  /** Τρέχει και επιστρέφει μία γραμμή για το ιστορικό. */
  run: () => Promise<string>;
};

const n = (x: number) => x.toLocaleString('el-GR');

export const TASKS: TaskDef[] = [
  {
    key: 'mirror-reconcile',
    label: 'Πλήρης συμφωνία καθρέφτη SoftOne',
    description: 'Ξαναδιαβάζει ΟΛΑ τα παραστατικά και τις γραμμές τους και διορθώνει ό,τι απέκλινε — αυτό που ο αυξητικός κύκλος δεν βλέπει (αλλαγή σε γραμμή χωρίς αλλαγή κεφαλής, διαγραφές).',
    dailyAt: '03:30',
    maxMs: 30 * 60_000,
    run: async () => {
      const r = await runMirrorCycle({ mode: 'reconcile', trigger: 'scheduled' });
      if (r.skipped) return `Παράλειψη: ${r.skipped}`;
      const failed = r.steps.filter((s) => !s.ok);
      const changed = r.steps.reduce((s, x) => s + x.changed, 0);
      if (failed.length) throw new Error(failed.map((f) => `${f.table}: ${f.error}`).join(' · '));
      return `${n(changed)} αλλαγές σε ${n(r.steps.length)} πίνακες`;
    },
  },
  {
    key: 'findoc-users',
    label: 'Καταχωρητές παραστατικών',
    description: 'Συμπληρώνει «ποιος καταχώρησε» (FINDOC.INSUSER/UPDUSER) σε όσα παραστατικά του καθρέφτη δεν το έχουν — παλιές κεφαλές που δεν ξαναπερνούν από τον αυξητικό κύκλο.',
    dailyAt: '04:15',
    run: async () => {
      const missing = await prisma.softoneFindoc.findMany({ where: { insUser: null }, select: { findoc: true } });
      if (!missing.length) return 'Κανένα κενό';
      const want = new Set(missing.map((m) => m.findoc));
      const rows = await softoneGetTable('FINDOC', ['FINDOC', 'INSUSER', 'UPDUSER'], 'FINDOC>0');
      const id = (v: string | undefined) => { const x = Number(v); return Number.isInteger(x) && x > 0 ? x : null; };
      let done = 0;
      for (const r of rows) {
        const findoc = id(r.FINDOC);
        if (findoc == null || !want.has(findoc)) continue;
        const { count } = await prisma.softoneFindoc.updateMany({ where: { findoc }, data: { insUser: id(r.INSUSER), updUser: id(r.UPDUSER) } });
        done += count;
      }
      return `${n(done)} από ${n(missing.length)} παραστατικά`;
    },
  },
  {
    key: 'softone-metadata',
    label: 'Μητρώα SoftOne',
    description: 'Ο «Συγχρονισμός όλων» των βοηθητικών πινάκων: σειρές, είδη, συναλλασσόμενοι, λογαριασμοί, έργα, αποθήκη και τα υπόλοιπα — ό,τι τρέχει και το κουμπί στα Μητρώα αναφοράς.',
    dailyAt: '02:30',
    maxMs: 60 * 60_000,
    run: async () => {
      const r = await resyncAllSoftone({ id: 'scheduled', email: 'scheduler@local' });
      const failed = r.results.filter((x) => !x.ok);
      // Αποτυχία ΜΟΝΟ όταν δεν πέτυχε κανένα βήμα — τότε φταίει η σύνδεση. Μεμονωμένα βήματα
      // βγάζουν «δεν επιστράφηκαν γραμμές» σε εγκαταστάσεις που όντως δεν έχουν πάγια ή κέντρα
      // κόστους· αν τα λέγαμε σφάλμα, η εργασία θα ήταν κόκκινη κάθε μέρα χωρίς λόγο.
      if (r.okCount === 0) throw new Error(failed.map((f) => `${f.table}: ${f.error ?? 'σφάλμα'}`).join(' · '));
      return `${n(r.okCount)} πίνακες σε ${n(Math.round(r.ms / 1000))}″${failed.length ? ` · χωρίς δεδομένα: ${failed.map((f) => f.table).join(', ')}` : ''}`;
    },
  },
  {
    key: 'classifications',
    label: 'Κατηγορίες & ομάδες ειδών',
    description: 'Ξαναδιαβάζει εμπορικές κατηγορίες και ομάδες (MTRCATEGORY / MTRGROUP). Όσες λείπουν από το SoftOne σημειώνονται ανενεργές — έτσι βγαίνει η προειδοποίηση για ομάδα που χάθηκε ενώ είδη δείχνουν σε αυτήν.',
    dailyAt: '02:00',
    run: async () => {
      const r = await syncClassifications();
      return `${n(r.created)} νέες, ${n(r.updated)} ενημερώσεις, ${n(r.deactivated)} ανενεργές`;
    },
  },
  {
    key: 'supplier-products',
    label: 'Προϊόντα ανά προμηθευτή',
    description: 'Ξαναχτίζει τον καθρέφτη «ποιος προμηθευτής δίνει ποιο είδος» από τα παραστατικά αγορών.',
    dailyAt: '04:45',
    maxMs: 30 * 60_000,
    run: async () => {
      const r = await syncSupplierProducts();
      return `${n(r.rows)} ζεύγη από ${n(r.suppliers)} προμηθευτές, ${n(r.docs)} παραστατικά`;
    },
  },
  {
    key: 'backup',
    label: 'Backup βάσης',
    description: 'Ημερήσιο pg_dump στο Bunny storage και καθάρισμα των παλαιότερων, κατά τη ρύθμιση διατήρησης. Σέβεται τον διακόπτη «Ενεργό αυτόματο backup» στις Ρυθμίσεις.',
    dailyAt: '01:00',
    maxMs: 30 * 60_000,
    run: async () => {
      if (((await getSetting<boolean>('backups.enabled')) ?? true) === false) return 'Απενεργοποιημένο στις Ρυθμίσεις';
      const rec = await runBackup({ trigger: 'cron' });
      // Το καθάρισμα δεν πρέπει να χαλάσει ένα backup που πέτυχε: κρατάμε μόνο το μήνυμα.
      const retention = (await getSetting<number>('backups.retentionDays')) ?? 30;
      const pruneError = await pruneOldBackups(retention).then(() => null, (e: Error) => e.message);
      return `Backup ${rec.id}${pruneError ? ` · το καθάρισμα απέτυχε: ${pruneError}` : ''}`;
    },
  },
];

export const TASK_BY_KEY = new Map(TASKS.map((t) => [t.key, t]));
