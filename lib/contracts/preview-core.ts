// lib/contracts/preview-core.ts — καθαρή λογική για την ΠΡΟΕΠΙΣΚΟΠΗΣΗ των εγγράφων πριν αποθηκευτεί
// η προσφορά. Τίποτα δεν γράφεται: από το πρόχειρο της οθόνης βγαίνει ό,τι θα έβλεπε ο καθένας.
// Ο κανόνας που κρατά όλο το αρχείο: ΜΟΝΟ ο πελάτης βλέπει τιμές, και ΜΟΝΟ ο πελάτης βλέπει το
// όνομά του — στα άλλα τρία έγγραφα δεν περνά ούτε το ένα ούτε το άλλο.

import { normalizeOptions, type OptionChoices } from './options-core';

export type PreviewAudience = 'CUSTOMER' | 'SUPPLIER' | 'CREW' | 'TRANSPORT';

export const PREVIEW_AUDIENCES = [
  { key: 'CUSTOMER', label: 'Ο πελάτης', hint: 'Η προσφορά όπως θα τη λάβει: τιμές, σύνολα, κάτοψη' },
  { key: 'SUPPLIER', label: 'Οι προμηθευτές', hint: 'Μόνο τα υλικά με ποσότητες — χωρίς τιμές και χωρίς τον πελάτη' },
  { key: 'CREW', label: 'Τα συνεργεία', hint: 'Οι εργασίες μιας δουλειάς — χωρίς τιμές και χωρίς τον πελάτη' },
  { key: 'TRANSPORT', label: 'Η μεταφορική', hint: 'Τι μεταφέρεται, από πού και πού — για προσφορά μεταφοράς' },
] as const satisfies readonly { key: PreviewAudience; label: string; hint: string }[];

// ── Η ετικέτα μιας εργασίας στα PDF ───────────────────────────────────────────────────────────
/** Μια εργασία όπως τη βλέπει το PDF: ημερομηνίες ήδη γραμμένες ελληνικά. */
export type GroupTask = {
  key: string; name: string; areaName: string | null;
  deliverables: string[]; from: string | null; to: string | null; weatherDependent: boolean;
};

/** Η κεφαλίδα του πίνακα μιας εργασίας — ίδια στην προσφορά, στο έγγραφο συνεργείου και εδώ. */
export function lineGroup(t: GroupTask | null): { groupKey: string | null; group: string | null; groupNote: string | null } {
  if (!t) return { groupKey: null, group: null, groupNote: null };
  const when = [t.from, t.to].filter(Boolean).join(' – ');
  return {
    groupKey: t.key,
    group: t.areaName ? `${t.areaName} · ${t.name}` : t.name,
    groupNote: [
      t.deliverables.length ? `Παραδοτέα: ${t.deliverables.join(' · ')}` : null,
      when ? `Διάστημα: ${when}` : null,
      t.weatherDependent ? 'Θέλει καλό καιρό' : null,
    ].filter(Boolean).join(' · ') || null,
  };
}

// ── Το πρόχειρο, όσο χρειάζεται η προεπισκόπηση ───────────────────────────────────────────────
export type PreviewLine = {
  kind: 'MATERIAL' | 'SERVICE'; code: string | null; name: string; qty: number; unit: string | null;
  notes: string | null; taskKey: string | null; optionGroup: string | null; option: 'A' | 'B' | null;
};
export type PreviewTask = {
  key: string; name: string; areaKey: string | null; description: string | null;
  deliverables: string[]; wantedFrom: string | null; wantedTo: string | null; weatherDependent: boolean;
};
export type PreviewDraft = {
  title: string; summary: string; kind: string; customerName: string | null;
  site: { district?: string | null; city?: string | null } | null;
  areas: { key: string; name: string }[];
  tasks: PreviewTask[];
  lines: PreviewLine[];
  optionChoices: OptionChoices | null | undefined;
  validUntil: string | null;
};

/** Η περιοχή του έργου, χωρίς διεύθυνση — τόσο μαθαίνει όποιος δεν είναι ο πελάτης. */
export const previewArea = (d: PreviewDraft): string | null =>
  [d.site?.district, d.site?.city].filter(Boolean).join(', ') || null;

/** Οι γραμμές που μετράνε: χωρίς τις εναλλακτικές που δεν διαλέχτηκαν. */
export const activeLines = (d: PreviewDraft): PreviewLine[] =>
  normalizeOptions(d.lines, d.optionChoices).lines.filter((l) => !l.inactive);

// ── Τα τρία έγγραφα χωρίς τιμές ───────────────────────────────────────────────────────────────
export type RfpPreviewParts = {
  title: string;
  scope: string;
  /** Μόνο για τη μεταφορική: «από → προς». */
  route: string | null;
  lines: { kind: string; name: string; qty: number; unit: string | null; notes: string | null }[];
};

const SCOPE: Record<Exclude<PreviewAudience, 'CUSTOMER'>, (ctx: { area: string | null; from: string }) => string> = {
  SUPPLIER: ({ from }) => `Τιμή και χρόνο παράδοσης για τα παρακάτω υλικά, παραδοτέα στην αποθήκη μας (${from}).`,
  CREW: () => '',
  TRANSPORT: ({ area, from }) =>
    `Κόστος μεταφοράς των παρακάτω υλικών από ${from}${area ? ` προς ${area}` : ''}.\n\nΣυνθήκες παράδοσης (παλέτες, ανυψωτικό, όροφος, πρόσβαση): συμπληρώνονται πριν την αποστολή.`,
};

/**
 * Τι βλέπει ένας προμηθευτής, ένα συνεργείο ή μια μεταφορική. Το συνεργείο βλέπει ΜΙΑ δουλειά
 * (την `taskKey`, αλλιώς την πρώτη): δεν μαθαίνει τι άλλο έχει η προσφορά.
 */
export function rfpPreviewParts(
  d: PreviewDraft,
  audience: Exclude<PreviewAudience, 'CUSTOMER'>,
  opts: { fromPlace: string; taskKey?: string | null },
): RfpPreviewParts {
  const area = previewArea(d);
  const lines = activeLines(d);
  const pick = (l: PreviewLine) => ({ kind: l.kind, name: l.name, qty: l.qty, unit: l.unit, notes: l.notes });

  if (audience === 'CREW') {
    const task = (opts.taskKey ? d.tasks.find((t) => t.key === opts.taskKey) : null) ?? d.tasks[0] ?? null;
    const areaName = task?.areaKey ? d.areas.find((a) => a.key === task.areaKey)?.name ?? null : null;
    const where = [areaName, area].filter(Boolean).join(', ');
    const mine = task ? lines.filter((l) => l.taskKey === task.key) : lines;
    return {
      title: task ? (where ? `${task.name} — ${where}` : task.name) : area ? `Εργασίες τοποθέτησης — ${area}` : 'Εργασίες τοποθέτησης',
      scope: [task?.description?.trim(), task?.deliverables.length ? `Παραδοτέα: ${task.deliverables.join(' · ')}` : null].filter(Boolean).join('\n\n'),
      route: null,
      lines: mine.filter((l) => l.kind === 'SERVICE').map(pick),
    };
  }

  const materials = lines.filter((l) => l.kind === 'MATERIAL').map(pick);
  const what = audience === 'SUPPLIER' ? 'Υλικά τοποθέτησης' : 'Μεταφορά υλικών';
  return {
    title: area ? `${what} — ${area}` : what,
    scope: SCOPE[audience]({ area, from: opts.fromPlace }),
    route: audience === 'TRANSPORT' ? `${opts.fromPlace}${area ? ` → ${area}` : ''}` : null,
    lines: materials,
  };
}
