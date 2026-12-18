// lib/scheduled-tasks/core.ts — ΚΑΘΑΡΟ (χωρίς βάση / SoftOne): πότε «οφείλεται» μια εργασία.
//
// Δύο μόνο τρόποι προγραμματισμού, σκόπιμα — καλύπτουν ό,τι τρέχουμε και διαβάζονται χωρίς
// εγχειρίδιο:
//   • `dailyAt: "03:30"` — μία φορά τη μέρα, σε ώρα Αθήνας·
//   • `everyMin: 60`     — κάθε Χ λεπτά.
// Το `dailyAt` υπερισχύει όταν υπάρχουν και τα δύο.
//
// shortcut: δεν δέχεται cron expressions (π.χ. «κάθε Δευτέρα»), ώστε να μην μπει βιβλιοθήκη
// ανάλυσης για πέντε εργασίες. Αν ποτέ χρειαστεί μέρα της εβδομάδας, εδώ μπαίνει.

export type TaskSchedule = { dailyAt?: string | null; everyMin?: number | null };

/** «HH:MM» 24ωρο, 00:00–23:59. */
export const VALID_DAILY_AT = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const ATHENS = 'Europe/Athens';

/** Ημερομηνία και ώρα σε ώρα Αθήνας, ως «2026-12-18» και «03:30». */
export function athensParts(d: Date, timeZone = ATHENS): { date: string; time: string } {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  // Τα μεσάνυχτα το en-CA δίνει «24» για την ώρα· το γυρίζουμε σε «00» της ίδιας μέρας.
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${hour}:${get('minute')}` };
}

/**
 * Οφείλεται τώρα;
 *
 * Ημερήσια: πέρασε η ώρα της ΣΗΜΕΡΑ (ώρα Αθήνας) και δεν έχει ήδη τρέξει σήμερα. Η σύγκριση
 * γίνεται με ημερομηνία+ώρα Αθήνας, χωρίς μετατροπές ζώνης — η αλλαγή θερινής/χειμερινής ώρας
 * μπορεί να μετακινήσει μία εκτέλεση κατά μία ώρα, ποτέ να τη χάσει ή να τη διπλασιάσει.
 */
export function isDue(s: TaskSchedule, lastRunAt: Date | null, now: Date, timeZone = ATHENS): boolean {
  if (s.dailyAt && VALID_DAILY_AT.test(s.dailyAt)) {
    const nowP = athensParts(now, timeZone);
    if (nowP.time < s.dailyAt) return false;
    if (!lastRunAt) return true;
    return athensParts(lastRunAt, timeZone).date < nowP.date;
  }
  const every = s.everyMin;
  if (!every || every <= 0) return false;
  if (!lastRunAt) return true;
  return now.getTime() - lastRunAt.getTime() >= every * 60_000;
}

/** Η συχνότητα με λόγια, για την οθόνη. */
export function scheduleLabel(s: TaskSchedule): string {
  if (s.dailyAt && VALID_DAILY_AT.test(s.dailyAt)) return `Καθημερινά ${s.dailyAt}`;
  const m = s.everyMin ?? 0;
  if (m <= 0) return 'Χωρίς πρόγραμμα';
  if (m % 1440 === 0) return `Κάθε ${m / 1440} ημέρες`;
  if (m % 60 === 0) return m === 60 ? 'Κάθε ώρα' : `Κάθε ${m / 60} ώρες`;
  return `Κάθε ${m} λεπτά`;
}
