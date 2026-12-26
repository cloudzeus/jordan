/** Τύποι και κρίση για το «γιατί εκκρεμεί αυτό;» — καθαροί, χωρίς βάση, ώστε να ελέγχονται. */

export type AnalysisDoc = {
  kind: 'purchase' | 'sale' | 'delivery' | 'credit' | 'payment' | 'order';
  fincode: string;
  series: string;
  seriesName: string | null;
  date: string | null;
  party: string | null;
  project: string | null;
  qty: number | null;
  value: number;
  /** Το παραστατικό δεν έχει έργο πάνω του — η συνηθέστερη αιτία ψεύτικης εκκρεμότητας. */
  noProject?: boolean;
  /** Μόνο στις εισπράξεις: το findoc, για να μπορεί ο χρήστης να τις δέσει με έργο από εδώ. */
  findoc?: number;
  /** Έργο που του δώσαμε ΕΜΕΙΣ (δεν το έχει το SoftOne). */
  assignedProject?: string | null;
};

export type Verdict =
  | 'invoiced-off-project'
  | 'sibling-invoiced'
  | 'delivered-not-invoiced'
  | 'prepaid-undelivered'
  | 'awaiting-goods'
  | 'in-stock'
  | 'service'
  | 'prepaid'
  | 'open';

export const VERDICT_LABEL: Record<Verdict, string> = {
  'invoiced-off-project': 'Τιμολογήθηκε χωρίς έργο — δεν εκκρεμεί',
  'sibling-invoiced': 'Τιμολογήθηκε σε άλλον κωδικό του ίδιου προϊόντος',
  'delivered-not-invoiced': 'Παραδόθηκε με δελτίο και δεν τιμολογήθηκε',
  'prepaid-undelivered': 'Ο πελάτης πλήρωσε και δεν το έχει πάρει',
  'awaiting-goods': 'Πληρωμένο — το εμπόρευμα δεν έχει έρθει ακόμη',
  'in-stock': 'Δεν παραδόθηκε — κάθεται στην αποθήκη',
  service: 'Υπηρεσία ή κόστος — συνήθως μπαίνει μέσα στο τιμολόγιο του έργου',
  prepaid: 'Ο πελάτης έχει δώσει προκαταβολή — τιμολόγησέ το',
  open: 'Εκκρεμεί τιμολόγηση',
};

export const VERDICT_TONE: Record<Verdict, 'good' | 'warn' | 'bad' | 'info'> = {
  'invoiced-off-project': 'good',
  'sibling-invoiced': 'good',
  'delivered-not-invoiced': 'bad',
  'prepaid-undelivered': 'warn',
  'awaiting-goods': 'info',
  'in-stock': 'info',
  service: 'info',
  prepaid: 'warn',
  open: 'bad',
};

/** Μια απόκλιση που δεν θα έπρεπε να υπάρχει, με νούμερα. */
export type Discrepancy = { kind: 'qty' | 'money' | 'link'; text: string; tone: 'bad' | 'warn' | 'info' };

/** Η κίνηση του είδους: τι μπήκε, τι βγήκε, τι τιμολογήθηκε, τι κάθεται. */
export type Movement = {
  /** Τιμολόγια αγοράς για το έργο. */
  purchasedQty: number;
  /** Δελτία παραλαβής (κινούν ποσότητα, δεν τιμολογούν). */
  receivedQty: number;
  /** Δελτία αποστολής προς τον πελάτη. */
  deliveredQty: number;
  /** Τιμολόγια πώλησης με το έργο πάνω τους. */
  invoicedQty: number;
  /** Τιμολόγια πώλησης στον ίδιο πελάτη ΧΩΡΙΣ έργο. */
  offProjectQty: number;
  /** Τιμολογημένα σε αδελφό κωδικό του ίδιου προϊόντος. */
  siblingQty: number;
  /** Απόθεμα ανά αποθήκη. */
  stock: { whouse: string; qty: number }[];
};

/** Χρεοπιστώσεις του πελάτη: τι του χρεώσαμε, τι πλήρωσε, τι μένει. */
export type Ledger = {
  /** Αξία τιμολογίων προς τον πελάτη — ΟΛΟΣ ο πελάτης, όλα τα είδη. */
  charged: number;
  /** Εισπράξεις/εμβάσματα του πελάτη. */
  paid: number;
  /** Εισπράξεις χωρίς έργο πάνω τους. */
  unassignedPayments: number;
};

export type PendingAnalysis = {
  code: string;
  name: string;
  unit: string | null;
  project: string | null;
  customer: string | null;
  boughtQty: number;
  invoicedQty: number;
  offProjectQty: number;
  siblingQty: number;
  stockQty: number;
  openQty: number;
  openValue: number;
  /** Προκαταβολές/εμβάσματα του πελάτη που δεν έχουν δεθεί με έργο. */
  unassignedPayments: number;
  movement: Movement;
  ledger: Ledger;
  discrepancies: Discrepancy[];
  docs: AnalysisDoc[];
  verdict: Verdict;
  reason: string;
  /** Τι προτείνουμε να γίνει, σε μια πρόταση. */
  resolution: string;
};

/**
 * Οι αποκλίσεις που δεν θα έπρεπε να υπάρχουν: ποσότητες που δεν δένουν, τιμολόγια χωρίς έργο,
 * χρήματα που δεν συμφωνούν με ό,τι παραδόθηκε.
 */
export function findDiscrepancies(a: {
  unit: string | null;
  customer: string | null;
  movement: Movement;
  ledger: Ledger;
}): Discrepancy[] {
  const q = (n: number) => `${new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 }).format(n)}${a.unit ? ' ' + a.unit : ''}`;
  const money = (n: number) => new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' }).format(n);
  const m = a.movement;
  const out: Discrepancy[] = [];
  const EPS = 0.001;

  if (m.deliveredQty > m.invoicedQty + EPS) {
    out.push({ kind: 'qty', tone: 'bad', text: `Παραδόθηκαν ${q(m.deliveredQty)} και τιμολογήθηκαν ${q(m.invoicedQty)} — λείπει τιμολόγιο για ${q(m.deliveredQty - m.invoicedQty)}.` });
  }
  if (m.invoicedQty > m.deliveredQty + m.purchasedQty + EPS) {
    out.push({ kind: 'qty', tone: 'bad', text: `Τιμολογήθηκαν ${q(m.invoicedQty)} ενώ κινήθηκαν ${q(m.deliveredQty)} — τιμολόγιο χωρίς παράδοση.` });
  }
  if (m.offProjectQty > EPS) {
    out.push({ kind: 'link', tone: 'warn', text: `${q(m.offProjectQty)} τιμολογήθηκαν στον ${a.customer ?? 'πελάτη'} χωρίς έργο πάνω στο παραστατικό.` });
  }
  if (m.receivedQty > m.purchasedQty + EPS) {
    out.push({ kind: 'qty', tone: 'warn', text: `Παραλήφθηκαν ${q(m.receivedQty)} με δελτίο και τιμολογήθηκαν από τον προμηθευτή ${q(m.purchasedQty)}.` });
  }
  const negative = m.stock.filter((s) => s.qty < -EPS);
  if (negative.length) {
    out.push({ kind: 'qty', tone: 'bad', text: `Αρνητικό απόθεμα: ${negative.map((s) => `${s.whouse} ${q(s.qty)}`).join(' · ')}.` });
  }
  const notReceived = m.receivedQty < EPS && m.purchasedQty < EPS;
  if (a.ledger.paid > a.ledger.charged + 1 && !notReceived) {
    out.push({ kind: 'money', tone: 'warn', text: `Ο πελάτης έχει πληρώσει ${money(a.ledger.paid)} και έχει χρεωθεί ${money(a.ledger.charged)} — προκαταβολή ${money(a.ledger.paid - a.ledger.charged)}.` });
  }
  if (a.ledger.unassignedPayments > 0) {
    out.push({ kind: 'link', tone: 'info', text: `${money(a.ledger.unassignedPayments)} σε εισπράξεις δεν έχουν δεθεί με έργο.` });
  }
  return out;
}

/** Η κρίση: τι εξηγεί αυτή την εκκρεμότητα και τι να κάνει ο χρήστης. */
export function judge(a: Omit<PendingAnalysis, 'verdict' | 'reason' | 'resolution' | 'discrepancies'>): Pick<PendingAnalysis, 'verdict' | 'reason' | 'resolution'> {
  const q = (n: number) => `${new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 }).format(n)}${a.unit ? ' ' + a.unit : ''}`;
  const money = (n: number) => new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' }).format(n);

  if (a.offProjectQty > 0) {
    return {
      verdict: 'invoiced-off-project',
      reason: `Τιμολογήθηκαν ${q(a.offProjectQty)} στον ${a.customer ?? 'πελάτη'} χωρίς έργο πάνω στο παραστατικό.`,
      resolution: 'Βάλε το έργο στο τιμολόγιο μέσα στο SoftOne, για να κλείσει και εκεί η εκκρεμότητα.',
    };
  }
  if (a.siblingQty > 0) {
    return {
      verdict: 'sibling-invoiced',
      reason: `Τιμολογήθηκαν ${q(a.siblingQty)} σε άλλον κωδικό του ίδιου προϊόντος.`,
      resolution: 'Επιβεβαίωσε την ομάδα κωδικών στην αναφορά και απόσυρε τους διπλούς.',
    };
  }
  if (a.movement.deliveredQty > a.movement.invoicedQty + 0.001) {
    return {
      verdict: 'delivered-not-invoiced',
      reason: `Παραδόθηκαν ${q(a.movement.deliveredQty)} με δελτίο και τιμολογήθηκαν ${q(a.movement.invoicedQty)}.`,
      resolution: `Μετασχημάτισε το δελτίο σε τιμολόγιο για ${q(a.movement.deliveredQty - a.movement.invoicedQty)}.`,
    };
  }
  if (a.ledger.paid > a.ledger.charged + 1 && a.movement.deliveredQty + a.movement.invoicedQty < 0.001 && a.openQty > 0) {
    /*
     * Αν το υλικό δεν έχει καν παραληφθεί (ούτε δελτίο, ούτε απόθεμα), δεν φταίει κανείς: το
     * εμπόρευμα ταξιδεύει. Είναι κατάσταση, όχι λάθος.
     */
    if (a.movement.receivedQty < 0.001 && a.stockQty < 0.001) {
      return {
        verdict: 'awaiting-goods',
        reason: `Ο ${a.customer ?? 'πελάτης'} έχει πληρώσει ${money(a.ledger.paid)} και το εμπόρευμα δεν έχει παραληφθεί ακόμη.`,
        resolution: 'Τιμολόγησε μόλις έρθει και παραδοθεί.',
      };
    }
    return {
      verdict: 'prepaid-undelivered',
      reason: `Ο ${a.customer ?? 'πελάτης'} έχει πληρώσει ${money(a.ledger.paid)} και δεν έχει πάρει ακόμη το είδος.`,
      resolution: 'Παράδωσε και τιμολόγησε, ή επίστρεψε την προκαταβολή.',
    };
  }
  if (a.stockQty >= a.openQty && a.openQty > 0) {
    return {
      verdict: 'in-stock',
      reason: `Υπάρχουν ${q(a.stockQty)} στην αποθήκη — δεν έχουν παραδοθεί.`,
      resolution: 'Τιμολόγησέ το όταν παραδοθεί.',
    };
  }
  if (/υπηρεσ|μεταφορ|επιβλεψ|εργασι/i.test(a.name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) {
    return {
      verdict: 'service',
      reason: 'Το είδος είναι υπηρεσία ή κόστος, όχι εμπόρευμα.',
      resolution: 'Έλεγξε αν χρεώθηκε μέσα στο τιμολόγιο του έργου· αλλιώς τιμολόγησέ το ξεχωριστά.',
    };
  }
  if (a.unassignedPayments > 0) {
    return {
      verdict: 'prepaid',
      reason: `Ο ${a.customer ?? 'πελάτης'} έχει δώσει εμβάσματα χωρίς έργο.`,
      resolution: 'Αντιστοίχισε την προκαταβολή στο έργο και τιμολόγησε το υπόλοιπο.',
    };
  }
  return {
    verdict: 'open',
    reason: `Αγοράστηκαν ${q(a.boughtQty)} για το έργο και τιμολογήθηκαν ${q(a.invoicedQty)}.`,
    resolution: `Τιμολόγησε ${q(a.openQty)} στον ${a.customer ?? 'πελάτη του έργου'}.`,
  };
}
