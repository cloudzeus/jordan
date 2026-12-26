// lib/project-ledger-core.ts — ΚΑΘΑΡΟ (χωρίς βάση / SoftOne), ώστε να το τρέχει και ο client
// (app/admin/projects/project-activity-panel.tsx) πάνω στα ίδια δεδομένα που ήδη κατέβασε.
//
// Δύο αναγνώσεις των ίδιων κινήσεων:
//  1. ΚΑΡΤΕΛΑ — τιμολόγια και χρήματα σε μία γραμμή του χρόνου, με τρέχον υπόλοιπο. Τη χτίζει η
//     ίδια `buildStatement` που βγάζει την κατάσταση λογαριασμού πελάτη (τρέχον υπόλοιπο, ανοιχτά
//     ανά τιμολόγιο με FIFO, ενηλικίωση) — εδώ μόνο φιλτράρονται οι κινήσεις του έργου. Το πρόσημο
//     λέει ΠΟΙΟΣ χρωστάει: θετικό = μας οφείλει ο πελάτης (ή οφείλουμε στον προμηθευτή),
//     αρνητικό = προκαταβολή. Μικτά ποσά, όπως πληρώνονται.
//  2. ΑΝΤΙΣΤΟΙΧΙΣΗ — τι αγοράστηκε και τι πουλήθηκε ανά είδος. Το SoftOne ΔΕΝ συνδέει γραμμή
//     αγοράς με γραμμή πώλησης, οπότε η αντιστοίχιση γίνεται ανά είδος και το κόστος των
//     πουλημένων βγαίνει με τη ΜΕΣΗ τιμή αγοράς — αλλιώς ό,τι μένει στο ράφι θα φαινόταν ζημιά.
import { buildStatement, type Statement, type StatementEntry } from '@/lib/statement/core';
import type { ProjectDoc, ProjectMaterial } from '@/lib/project-activity';

export const SALES = 1351;
export const PURCHASES = 1251;
export const CUSTOMER_REMITTANCES = 1413;
export const SUPPLIER_REMITTANCES = 1412;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Χρονολογικά· τα αχρονολόγητα στο τέλος, με σταθερή σειρά. */
const byDate = (a: { date: string | null; findoc: number }, b: { date: string | null; findoc: number }) =>
  (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.findoc - b.findoc;

export type LedgerSide = 'customer' | 'supplier';

export const LEDGER_SIDE: Record<LedgerSide, {
  label: string;
  /** Παραστατικό που ΓΕΝΝΑ την υποχρέωση (τιμολόγιο) και παραστατικό που τη ΣΒΗΝΕΙ (χρήματα). */
  charge: number;
  settle: number;
  chargeLabel: string;
  settleLabel: string;
  /** Τι σημαίνει θετικό / αρνητικό υπόλοιπο, σε λέξεις. */
  owes: string;
  prepaid: string;
}> = {
  customer: {
    label: 'Πελάτης',
    charge: SALES, settle: CUSTOMER_REMITTANCES,
    chargeLabel: 'Τιμολόγιο', settleLabel: 'Είσπραξη',
    owes: 'Ο πελάτης οφείλει',
    prepaid: 'Προκαταβολή πελάτη — εισπράχθηκαν περισσότερα απ\u2019 όσα τιμολογήθηκαν',
  },
  supplier: {
    label: 'Προμηθευτής',
    charge: PURCHASES, settle: SUPPLIER_REMITTANCES,
    chargeLabel: 'Τιμολόγιο αγοράς', settleLabel: 'Πληρωμή',
    owes: 'Οφείλουμε στους προμηθευτές',
    prepaid: 'Προκαταβολή σε προμηθευτές — πληρώθηκαν περισσότερα απ\u2019 όσα τιμολογήθηκαν',
  },
};

/** Σήμερα στην Αθήνα — η καρτέλα κλείνει σήμερα, όχι σε ώρα UTC. */
const todayAthens = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(new Date());

/**
 * Η καρτέλα της μιας πλευράς του έργου. Μετρούν μόνο τιμολόγια και πιστωτικά — παραγγελίες,
 * προσφορές, δελτία και ακυρωμένα μένουν έξω, όπως και στα σύνολα της κάρτας. Παραστατικό με
 * μελλοντική ημερομηνία ΔΕΝ κόβεται: το «έως» πάει ως την τελευταία κίνηση.
 */
export function projectStatement(docs: ProjectDoc[], side: LedgerSide): Statement {
  const cfg = LEDGER_SIDE[side];
  const mine = docs.filter((d) => !d.cancelled && d.counts && (d.sosource === cfg.charge || d.sosource === cfg.settle));
  const entries: StatementEntry[] = mine.map((d) => {
    const isCharge = d.sosource === cfg.charge;
    // Πιστωτικό τιμολογίου μειώνει την οφειλή· επιστροφή χρημάτων την αυξάνει ξανά.
    const debit = d.kind === 'credit' ? !isCharge : isCharge;
    return {
      findoc: d.findoc,
      fincode: d.fincode,
      date: d.date,
      kindLabel: isCharge
        ? (d.kind === 'credit' ? 'Πιστωτικό' : cfg.chargeLabel)
        : (d.kind === 'credit' ? 'Επιστροφή' : cfg.settleLabel),
      seriesName: d.seriesName,
      project: d.trader,
      amount: d.total,
      side: debit ? 'D' : 'C',
    };
  });
  const last = mine.reduce((m, d) => (d.date && d.date.slice(0, 10) > m ? d.date.slice(0, 10) : m), todayAthens());
  return buildStatement(entries, { to: last });
}

export type MatchDoc = { findoc: number; fincode: string; date: string | null; qty: number; value: number };
/** Γραμμή αγοράς με το πόσο της έχει ήδη πουληθεί σε αυτό το έργο — το υπόλοιπο είναι διαθέσιμο αλλού. */
export type MatchPurchase = MatchDoc & { matched: number; remaining: number };

export type MatchRow = {
  mtrl: number;
  code: string | null;
  name: string;
  isService: boolean;
  unit: string | null;
  boughtQty: number;
  boughtValue: number;
  soldQty: number;
  soldValue: number;
  /** Θετικό = μένει στο έργο· αρνητικό = πουλήθηκε χωρίς αντίστοιχη αγορά εδώ. */
  remainingQty: number;
  /** Κόστος των ΠΟΥΛΗΜΕΝΩΝ με μέση τιμή αγοράς — null όταν δεν υπάρχει καμία αγορά στο έργο. */
  soldCost: number | null;
  profit: number | null;
  /** Μικτό περιθώριο επί του εσόδου — null όταν δεν υπάρχει έσοδο ή κόστος. */
  marginPct: number | null;
  purchases: MatchPurchase[];
  sales: MatchDoc[];
};

/** Οι γραμμές ενός είδους σε μία ενότητα, ενωμένες ανά παραστατικό και χρονολογικά. */
function perDoc(m: ProjectMaterial | undefined, docById: Map<number, ProjectDoc>): MatchDoc[] {
  const byDoc = new Map<number, MatchDoc>();
  for (const l of m?.lines ?? []) {
    const d = docById.get(l.findoc);
    const e = byDoc.get(l.findoc) ?? { findoc: l.findoc, fincode: d?.fincode ?? `#${l.findoc}`, date: d?.date ?? null, qty: 0, value: 0 };
    e.qty = round2(e.qty + l.qty);
    e.value = round2(e.value + l.value);
    byDoc.set(l.findoc, e);
  }
  return [...byDoc.values()].sort(byDate);
}

export function matchPurchasesToSales(materials: ProjectMaterial[], docs: ProjectDoc[]): MatchRow[] {
  const docById = new Map(docs.map((d) => [d.findoc, d]));
  const byItem = new Map<number, { bought?: ProjectMaterial; sold?: ProjectMaterial }>();
  for (const m of materials) {
    if (m.sosource !== PURCHASES && m.sosource !== SALES) continue;
    const e = byItem.get(m.mtrl) ?? {};
    if (m.sosource === PURCHASES) e.bought = m; else e.sold = m;
    byItem.set(m.mtrl, e);
  }

  return [...byItem.entries()].map(([mtrl, { bought, sold }]) => {
    const ref = bought ?? sold!;
    const boughtQty = round2(bought?.qty ?? 0);
    const boughtValue = round2(bought?.value ?? 0);
    const soldQty = round2(sold?.qty ?? 0);
    const soldValue = round2(sold?.value ?? 0);
    const avgCost = boughtQty > 0 ? boughtValue / boughtQty : null;
    const soldCost = avgCost == null ? null : round2(soldQty * avgCost);
    const profit = soldCost == null ? null : round2(soldValue - soldCost);

    // Τα πουλημένα «καταναλώνουν» τα τιμολόγια αγοράς από το παλιότερο προς το νεότερο, ώστε
    // το υπόλοιπο κάθε τιμολογίου να δείχνει τι μένει να χρεωθεί αλλού.
    let left = soldQty;
    const purchases: MatchPurchase[] = perDoc(bought, docById).map((p) => {
      const matched = p.qty > 0 ? round2(Math.min(p.qty, Math.max(left, 0))) : 0;
      left = round2(left - matched);
      return { ...p, matched, remaining: round2(p.qty - matched) };
    });

    return {
      mtrl,
      code: ref.code,
      name: ref.name,
      isService: ref.isService,
      unit: ref.unit,
      boughtQty, boughtValue, soldQty, soldValue,
      remainingQty: round2(boughtQty - soldQty),
      soldCost,
      profit,
      marginPct: profit != null && soldValue > 0 ? round2((profit / soldValue) * 100) : null,
      purchases,
      sales: perDoc(sold, docById),
    };
  }).sort((a, b) => (b.boughtValue + b.soldValue) - (a.boughtValue + a.soldValue) || a.name.localeCompare(b.name, 'el'));
}
