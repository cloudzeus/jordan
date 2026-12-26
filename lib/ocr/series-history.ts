// lib/ocr/series-history.ts — SERVER (+ μία καθαρή συνάρτηση κατάταξης).
//
// «Πώς καταχωρίστηκαν τα ΠΡΟΗΓΟΥΜΕΝΑ παραστατικά αυτής της σειράς;»
//
// ΓΙΑΤΙ ΥΠΑΡΧΕΙ. Οι προτάσεις γραμμής στηρίζονταν σε δύο πηγές: τη μνήμη αντιστοιχίσεων (κλειδί
// εκδότης + κείμενο — δεν πιάνει ποτέ στον καινούργιο εκδότη) και το λεξικό οικογενειών δαπάνης
// (πιάνει μόνο όταν το κείμενο είναι σαφές). Για ένα παραστατικό αγορών έψαχναν στο μητρώο
// `SoftoneExpense`, δηλαδή σε ΚΕΠΥΟ/παρακρατήσεις — και η SoftOne απορρίπτει ούτως ή άλλως τις
// γραμμές EXPANAL από τη σύνδεση. Αποτέλεσμα: καμία πρόταση, κάθε γραμμή με το χέρι.
//
// Το ίδιο το ERP όμως κρατά την απάντηση. Στα 50 «Τιμολόγια Λήψης Υπηρεσιών» της εγκατάστασης οι
// 43 γραμμές πήγαν στο ΙΔΙΟ είδος. Αυτό δεν είναι εικασία — είναι η πρακτική του λογιστή,
// γραμμένη στον καθρέφτη. Εδώ τη διαβάζουμε και την προτείνουμε.
import 'server-only';
import { prisma } from '@/lib/db';
import { normalizeGreek } from './doc-type-classify';

export interface HistoryItem {
  mtrl: number;
  code: string;
  name: string;
  isService: boolean;
  /** Σε πόσες γραμμές της σειράς χρησιμοποιήθηκε. */
  lines: number;
  /** Το χρησιμοποίησε ο ΙΔΙΟΣ συναλλασσόμενος που εκδίδει και το τωρινό παραστατικό. */
  fromTrader: boolean;
}

/**
 * Πόσα παραστατικά της σειράς κοιτάμε πίσω. Αρκετά για να είναι αντιπροσωπευτικό, αρκετά λίγα
 * ώστε το `IN (…)` να μένει λογικό — και τα πιο πρόσφατα είναι ούτως ή άλλως τα πιο σχετικά.
 */
const MAX_DOCS = 500;
const MAX_ITEMS = 8;

/**
 * Τα είδη που χρησιμοποιεί ΟΝΤΩΣ η εγκατάσταση σε αυτή τη σειρά, συχνότερα πρώτα — και πρώτα
 * απ' όλα όσα χρέωσε ο ίδιος συναλλασσόμενος.
 *
 * Ακυρωμένα παραστατικά μένουν έξω: δεν είναι πρακτική, είναι λάθη που διορθώθηκαν.
 */
export async function historyItemsForSeries(input: {
  sosource: number;
  series: string;
  trdr?: number | null;
  limit?: number;
}): Promise<HistoryItem[]> {
  const heads = await prisma.softoneFindoc.findMany({
    where: { sosource: input.sosource, series: input.series, isCancel: 0 },
    select: { findoc: true, trdr: true },
    orderBy: { trnDate: 'desc' },
    take: MAX_DOCS,
  });
  if (!heads.length) return [];

  const ids = heads.map((h) => h.findoc);
  const mineIds = input.trdr != null ? heads.filter((h) => h.trdr === input.trdr).map((h) => h.findoc) : [];
  const [all, mine] = await Promise.all([
    prisma.softoneMtrLine.groupBy({ by: ['mtrl'], where: { findoc: { in: ids }, mtrl: { not: null } }, _count: { _all: true } }),
    mineIds.length
      ? prisma.softoneMtrLine.groupBy({ by: ['mtrl'], where: { findoc: { in: mineIds }, mtrl: { not: null } }, _count: { _all: true } })
      : Promise.resolve([] as { mtrl: number | null; _count: { _all: number } }[]),
  ]);

  const mineSet = new Set(mine.map((g) => g.mtrl).filter((m): m is number => m != null));
  const ranked = all
    .filter((g): g is { mtrl: number; _count: { _all: number } } => g.mtrl != null)
    .sort((a, b) => Number(mineSet.has(b.mtrl)) - Number(mineSet.has(a.mtrl)) || b._count._all - a._count._all)
    .slice(0, input.limit ?? MAX_ITEMS);
  if (!ranked.length) return [];

  // Το μητρώο είναι η αλήθεια: είδος που διαγράφηκε ή απενεργοποιήθηκε δεν προτείνεται, όσο κι
  // αν το ιστορικό το δείχνει.
  const rows = await prisma.softoneItem.findMany({
    where: { mtrl: { in: ranked.map((r) => r.mtrl) }, isActive: true },
    select: { mtrl: true, code: true, name: true, isService: true },
  });
  const byMtrl = new Map(rows.map((r) => [r.mtrl, r]));
  return ranked
    .map((r) => {
      const item = byMtrl.get(r.mtrl);
      return item ? { ...item, lines: r._count._all, fromTrader: mineSet.has(r.mtrl) } : null;
    })
    .filter((x): x is HistoryItem => x !== null);
}

/**
 * ΚΑΘΑΡΗ κατάταξη ανά γραμμή. Το κείμενο της γραμμής προηγείται της συχνότητας: ένα «Μεταφορικά»
 * πρέπει να δείχνει στη «ΜΕΤΑΦΟΡΑ ΕΜΠΟΡΕΥΜΑΤΩΝ», όσο κι αν το γενικό «ΥΠΗΡΕΣΙΕΣ» είναι
 * δεκαπλάσια συχνό. Μετά έρχεται ο ίδιος προμηθευτής, και τελευταία η συχνότητα.
 */
export function rankHistoryForLine(lineName: string | null | undefined, items: readonly HistoryItem[]): HistoryItem[] {
  const text = normalizeGreek(lineName ?? '');
  const score = (i: HistoryItem) => (text && sharesWord(text, normalizeGreek(i.name)) ? 1 : 0);
  return [...items].sort(
    (a, b) => score(b) - score(a) || Number(b.fromTrader) - Number(a.fromTrader) || b.lines - a.lines,
  );
}

/**
 * Κοινή ρίζα λέξης τουλάχιστον 5 γραμμάτων — «ΜΕΤΑΦΟΡΙΚΑ» ↔ «ΜΕΤΑΦΟΡΑ». Σκέτο substring θα
 * έπιανε καταλήξεις και θα έδινε ψεύτικα ταιριάσματα· ολόκληρη λέξη θα έχανε κάθε κλίση.
 */
const STEM = 5;
function sharesWord(a: string, b: string): boolean {
  const stems = (s: string) => s.split(' ').filter((w) => w.length >= STEM).map((w) => w.slice(0, STEM));
  const mine = new Set(stems(a));
  return stems(b).some((s) => mine.has(s));
}
