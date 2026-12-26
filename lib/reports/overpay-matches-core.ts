/**
 * «Μήπως είναι ο ίδιος;» — ψάχνει αν τα λεφτά ενός πελάτη με περίσσευμα εξηγούνται από
 * παραστατικό που κόπηκε σε ΑΛΛΟ όνομα. Καθαρό module, χωρίς βάση, ώστε να ελέγχεται.
 *
 * Τρεις ενδείξεις, από την πιο σίγουρη στην πιο αδύναμη:
 *  1. ίδιο ποσό πληρωμής και παραστατικού, κοντινές ημερομηνίες·
 *  2. το περίσσευμα του ενός είναι ίσο με το έλλειμμα του άλλου·
 *  3. τα ονόματα μοιράζονται λέξη (π.χ. ΛΑΖΑΡΟΣ / ΛΑΖΑΡΟΥ).
 *
 * Είναι ΥΠΟΘΕΣΗ προς έλεγχο, ποτέ συμπέρασμα: ίδια ποσά τυχαίνουν.
 */

export type MatchPayment = { findoc: number; fincode: string; date: string | null; value: number };
export type MatchDoc = {
  fincode: string;
  date: string | null;
  total: number;
  trdr: number;
  /** Απόδειξη λιανικής — εκεί γίνεται συνήθως το μπέρδεμα ονόματος. */
  retail: boolean;
};
export type MatchParty = { trdr: number; name: string; charged: number; paid: number };

export type SuspectEvidence =
  | { kind: 'amount'; payment: string; doc: string; value: number; days: number; retail: boolean }
  | { kind: 'balance'; value: number }
  | { kind: 'name'; word: string };

export type SuspectPair = {
  /** Ο πελάτης με το περίσσευμα. */
  payer: { trdr: number; name: string; surplus: number };
  /** Ο κάτοχος του παραστατικού. */
  holder: { trdr: number; name: string; owed: number };
  evidence: SuspectEvidence[];
  /** 0–100· όσο πιο ψηλά, τόσο πιο άξιο ελέγχου. */
  score: number;
};

/** Πόσες ημέρες μακριά μπορεί να πέφτει το παραστατικό από την πληρωμή. */
export const DAY_WINDOW = 45;
/** Ανοχή ποσού: λεπτά, για στρογγυλοποιήσεις. */
const CENTS = 0.02;

const LEGAL = new Set([
  'ΜΟΝΟΠΡΟΣΩΠΗ', 'ΑΝΩΝΥΜΗ', 'ΕΤΑΙΡΕΙΑ', 'ΕΤΑΙΡΙΑ', 'ΙΔΙΩΤΙΚΗ', 'ΚΕΦΑΛΑΙΟΥΧΙΚΗ', 'ΠΕΡΙΟΡΙΣΜΕΝΗΣ',
  'ΕΥΘΥΝΗΣ', 'ΥΠΗΡΕΣΙΩΝ', 'ΥΠΗΡΕΣΙΕΣ', 'ΕΜΠΟΡΙΚΗ', 'ΚΑΤΑΣΚΕΥΑΣΤΙΚΗ', 'ΤΟΥΡΙΣΤΙΚΩΝ', 'ΕΠΙΧΕΙΡΗΣΕΩΝ',
  'ΣΥΜΜΕΤΟΧΩΝ', 'ΑΚΙΝΗΤΩΝ', 'ΚΑΤΑΣΚΕΥΩΝ', 'ΜΕΛΕΤΩΝ', 'ΔΙΑΚΟΣΜΗΣΕΩΝ', 'ΔΙΑΧΕΙΡΙΣΗ', 'ΕΚΜΕΤΑΛΛΕΥΣΗ',
  'ΥΠΟΚΑΤΑΣΤΗΜΑ', 'ΑΛΛΟΔΑΠΗΣ', 'ΠΑΡΟΧΕΣ', 'ΠΑΡΟΧΗΣ', 'ΕΣΤΙΑΣΗΣ', 'ΧΩΡΩΝ', 'ΟΜΙΛΟΣ', 'ΠΕΛΑΤΗΣ', 'ΙΔΙΩΤΗΣ',
  'GROUP', 'COMPANY', 'LIMITED', 'HOLDING', 'HOLDINGS', 'MANAGEMENT', 'SERVICES', 'INVESTMENTS',
]);

/*
 * Βαφτιστικά: κοινά σε άσχετους μεταξύ τους πελάτες. Αν τα μετρήσουμε, κάθε «ΕΛΕΝΗ» ζευγαρώνει με
 * κάθε άλλη «ΕΛΕΝΗ» και η λίστα γεμίζει θόρυβο. Κρατάμε μόνο επώνυμα. Σε ρίζα, χωρίς κατάληξη.
 */
const FIRST_NAMES = new Set([
  'ΓΕΩΡΓΙ', 'ΙΩΑΝΝ', 'ΓΙΑΝΝ', 'ΚΩΝΣΤΑΝΤΙΝ', 'ΚΩΣΤ', 'ΔΗΜΗΤΡ', 'ΝΙΚΟΛΑ', 'ΝΙΚ', 'ΠΑΝΑΓΙΩΤ', 'ΒΑΣΙΛΕΙ',
  'ΒΑΣΙΛ', 'ΑΘΑΝΑΣΙ', 'ΘΑΝ', 'ΧΡΗΣΤ', 'ΧΡΙΣΤΙΝ', 'ΧΡΙΣΤ', 'ΕΛΕΝ', 'ΜΑΡΙ', 'ΑΙΚΑΤΕΡΙΝ', 'ΚΑΤΕΡΙΝ',
  'ΣΟΦΙ', 'ΑΝΝ', 'ΑΓΓΕΛΙΚ', 'ΑΓΓΕΛ', 'ΕΥΑΓΓΕΛ', 'ΣΤΑΥΡ', 'ΑΝΑΣΤΑΣΙ', 'ΑΝΤΩΝΙ', 'ΑΛΕΞΑΝΔΡ', 'ΑΛΕΞ',
  'ΣΠΥΡΙΔΩΝ', 'ΣΠΥΡ', 'ΜΙΧΑΗΛ', 'ΜΙΧΑΛ', 'ΠΕΤΡ', 'ΠΑΥΛ', 'ΣΤΕΦΑΝ', 'ΘΕΟΔΩΡ', 'ΘΕΟΔΟΣΙ', 'ΧΑΡΑΛΑΜΠ',
  'ΧΑΡΙΛΑ', 'ΛΕΩΝΙΔ', 'ΕΜΜΑΝΟΥΗΛ', 'ΜΑΝΩΛ', 'ΕΙΡΗΝ', 'ΔΕΣΠΟΙΝ', 'ΠΑΡΑΣΚΕΥ', 'ΒΙΟΛΕΤΤ', 'ΝΑΤΑΛΙ',
  'ΖΩ', 'ΙΡΙΔ', 'ΙΡΙ', 'ΕΥΘΥΜΙ', 'ΓΡΗΓΟΡΙ', 'ΦΩΤΕΙΝ', 'ΦΩΤΙ', 'ΟΛΓ', 'ΜΑΡΘ', 'ΕΥΑ', 'ΙΣΜΗΝ', 'ΘΩΜ',
  'ΚΡΙΤΩΝ', 'ΝΙΚΗΦΟΡ', 'ΣΩΤΗΡΙ', 'ΣΩΤΗΡ', 'ΑΡΙΣΤΕΙΔ', 'ΜΑΡΚ', 'ΛΟΥΚ', 'ΦΙΛΙΠΠ', 'ΑΝΔΡΕ', 'ΑΡΓΥΡ',
]);

/** Χωρίς τόνους, κεφαλαία, χωρίς νομικές μορφές και βαφτιστικά — μένουν τα επώνυμα. */
export function nameWords(name: string): string[] {
  const clean = name
    .toLocaleUpperCase('el')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^Α-ΩA-Z ]/g, ' ');
  return [...new Set(
    clean.split(/\s+/).filter((w) => w.length >= 4 && !LEGAL.has(w) && !FIRST_NAMES.has(stem(w))),
  )];
}

/** Κόβει την κατάληξη, ώστε ΛΑΖΑΡΟΣ και ΛΑΖΑΡΟΥ να είναι το ίδιο όνομα. */
export function stem(word: string): string {
  return word.replace(/(ΟΠΟΥΛΟΣ|ΟΠΟΥΛΟΥ)$/, 'ΟΠΟΥΛ').replace(/(ΟΥΣ|ΟΣ|ΟΥ|ΗΣ|ΑΣ|ΕΣ|Η|Α|Ο)$/, '');
}

const sharedWord = (a: string, b: string): string | null => {
  const bs = new Map(nameWords(b).map((w) => [stem(w), w]));
  for (const w of nameWords(a)) {
    const s = stem(w);
    if (s.length >= 4 && bs.has(s)) return w;
  }
  return null;
};

const days = (a: string | null, b: string | null): number => {
  if (!a || !b) return Number.POSITIVE_INFINITY;
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
};

/**
 * Ζευγάρια προς έλεγχο. `payments` και `docs` είναι ΟΛΑ όσα ξέρουμε· η συνάρτηση κρατά μόνο τους
 * πελάτες με περίσσευμα και τα παραστατικά ΑΛΛΩΝ ονομάτων.
 */
export function findSuspectPairs(input: {
  parties: MatchParty[];
  /** Πληρωμές ανά πελάτη. */
  payments: Map<number, MatchPayment[]>;
  docs: MatchDoc[];
}): SuspectPair[] {
  const { parties, payments, docs } = input;
  const byTrdr = new Map(parties.map((p) => [p.trdr, p]));
  const surplus = parties.filter((p) => p.paid - p.charged > 1);
  const deficit = new Map(parties.filter((p) => p.charged - p.paid > 1).map((p) => [p.trdr, p.charged - p.paid]));

  const pairs = new Map<string, SuspectPair>();
  const add = (payer: MatchParty, holderTrdr: number, ev: SuspectEvidence) => {
    if (holderTrdr === payer.trdr) return;
    const holder = byTrdr.get(holderTrdr);
    if (!holder) return;
    const key = `${payer.trdr}:${holderTrdr}`;
    const cur = pairs.get(key) ?? {
      payer: { trdr: payer.trdr, name: payer.name, surplus: Math.round((payer.paid - payer.charged) * 100) / 100 },
      holder: { trdr: holder.trdr, name: holder.name, owed: Math.round(Math.max(0, holder.charged - holder.paid) * 100) / 100 },
      evidence: [],
      score: 0,
    };
    cur.evidence.push(ev);
    pairs.set(key, cur);
  };

  for (const payer of surplus) {
    for (const p of payments.get(payer.trdr) ?? []) {
      for (const d of docs) {
        if (d.trdr === payer.trdr || Math.abs(d.total - p.value) > CENTS) continue;
        const dd = days(d.date, p.date);
        if (dd > DAY_WINDOW) continue;
        add(payer, d.trdr, {
          kind: 'amount', payment: p.fincode, doc: d.fincode, value: Math.round(p.value * 100) / 100,
          days: Math.round(dd), retail: d.retail,
        });
      }
    }
    const mine = Math.round((payer.paid - payer.charged) * 100) / 100;
    for (const [trdr, owed] of deficit) {
      // Το περίσσευμα του ενός ίσο με το έλλειμμα του άλλου: σπάνιο να είναι σύμπτωση.
      if (Math.abs(owed - mine) > Math.max(1, mine * 0.005)) continue;
      add(payer, trdr, { kind: 'balance', value: mine });
    }
    for (const other of parties) {
      if (other.trdr === payer.trdr) continue;
      const word = sharedWord(payer.name, other.name);
      if (word) add(payer, other.trdr, { kind: 'name', word });
    }
  }

  const out = [...pairs.values()];
  for (const pair of out) {
    let score = 0;
    for (const e of pair.evidence) {
      if (e.kind === 'amount') score += 40 + (e.days <= 7 ? 15 : e.days <= 21 ? 8 : 0) + (e.retail ? 10 : 0);
      if (e.kind === 'balance') score += 35;
      if (e.kind === 'name') score += 25;
    }
    // Αν ο άλλος χρωστά κιόλας, η υπόθεση δένει.
    if (pair.holder.owed > 1) score += 15;
    pair.score = Math.min(100, score);
  }
  // Μόνο ζευγάρια με πραγματική ένδειξη: ένα κοινό όνομα και τίποτε άλλο είναι θόρυβος.
  return out
    .filter((p) => p.score >= 35 && (p.evidence.length > 1 || p.evidence[0].kind !== 'name' || p.holder.owed > 1))
    .sort((a, b) => b.score - a.score || b.payer.surplus - a.payer.surplus);
}
