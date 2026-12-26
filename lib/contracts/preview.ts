// lib/contracts/preview.ts — SERVER. Τα τέσσερα έγγραφα της προσφοράς ΠΡΙΝ αποθηκευτεί, μόνο για να
// τα δει ο χρήστης: τίποτα δεν γράφεται στη βάση, κανένα αρχείο δεν ανεβαίνει, καμία κλήση στο AI.
// Το κείμενο του πελάτη είναι αυτό που ήδη βλέπει στη φόρμα· το τελικό συντάσσεται στη «Δημιουργία».
import 'server-only';
import { prisma } from '@/lib/db';
import { emailBrand } from '@/lib/email/brand';
import { floorPlanForDocument } from '@/lib/floorplan/plans';
import { anonymousPlan } from '@/lib/rfp/service';
import { renderRfpPdf } from '@/lib/rfp/pdf';
import { optionsView } from './options';
import { renderContractPdf, type ContractPdfData } from './pdf';
import { KIND_LABEL, contractInput, lineNet, totals, type ContractInput, type ContractKind } from './core';
import { normalizeOptions } from './options-core';
import { lineGroup, previewArea, rfpPreviewParts, type PreviewAudience, type PreviewDraft } from './preview-core';

const REF = 'ΠΡΟΣΧΕΔΙΟ';
const elDay = (s: string | null | undefined) => (s ? s.split('-').reverse().join('/') : null);

/** Το πρόχειρο όπως το στέλνει η φόρμα, στη μορφή που θέλει η καθαρή λογική. */
const toDraft = (c: ContractInput): PreviewDraft => ({
  title: c.title, summary: c.summary, kind: c.kind, customerName: c.customerName,
  site: c.site, areas: (c.areas ?? []).map((a) => ({ key: a.key, name: a.name })),
  tasks: (c.tasks ?? []).map((t) => ({
    key: t.key, name: t.name, areaKey: t.areaKey, description: t.description,
    deliverables: t.deliverables, wantedFrom: t.wantedFrom, wantedTo: t.wantedTo, weatherDependent: t.weatherDependent,
  })),
  lines: c.lines.map((l) => ({
    kind: l.kind, code: l.code, name: l.name, qty: l.qty, unit: l.unit, notes: l.notes,
    taskKey: l.taskKey, optionGroup: l.optionGroup, option: l.option,
  })),
  optionChoices: c.optionChoices, validUntil: c.validUntil,
});

/** Η προσφορά όπως θα τη λάβει ο πελάτης: με τιμές, σύνολα, εναλλακτικές και κάτοψη. */
async function customerPdf(c: ContractInput): Promise<Buffer> {
  const d = toDraft(c);
  const [brand, trader, floorPlan] = await Promise.all([
    emailBrand(),
    c.trdr ? prisma.softoneTrader.findUnique({ where: { trdr: c.trdr }, select: { name: true, afm: true, address: true, zip: true, city: true, email: true, phone: true } })
      : c.prospectId ? prisma.prospect.findUnique({ where: { id: c.prospectId }, select: { name: true, afm: true, address: true, zip: true, city: true, email: true, phone: true } }) : null,
    floorPlanForDocument(c.floorPlanId ?? null),
  ]);
  // Οι τιμές ζουν στις γραμμές του πρόχειρου, όχι στην καθαρή όψη: φιλτράρουμε εδώ τις εναλλακτικές
  // που δεν διαλέχτηκαν, ώστε τα σύνολα να βγουν από τις ίδιες γραμμές που τυπώνονται.
  const lines = normalizeOptions(c.lines, c.optionChoices).lines.filter((l) => !l.inactive);
  const areaName = new Map(d.areas.map((a) => [a.key, a.name]));
  const groupOf = (taskKey: string | null) => {
    const t = taskKey ? d.tasks.find((x) => x.key === taskKey) : null;
    return lineGroup(t ? {
      key: t.key, name: t.name, areaName: t.areaKey ? areaName.get(t.areaKey) ?? null : null,
      deliverables: t.deliverables, from: elDay(t.wantedFrom), to: elDay(t.wantedTo), weatherDependent: t.weatherDependent,
    } : null);
  };
  const sums = totals(lines, c.vatRate);
  const addr = (a?: { address: string | null; zip: string | null; city: string | null } | null) =>
    (a ? [a.address, [a.zip, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null : null);
  const data: ContractPdfData = {
    ref: REF, docKind: 'OFFER', version: 0,
    projectTitle: c.title, kindLabel: KIND_LABEL[c.kind as ContractKind] ?? c.kind, issuedOn: new Date(),
    validUntil: c.validUntil, startDate: c.startDate, endDate: c.endDate,
    site: c.site?.formatted ?? ([c.site?.address, c.site?.zip, c.site?.city].filter(Boolean).join(', ') || null),
    company: brand,
    counterparty: {
      name: trader?.name ?? c.customerName ?? '—', afm: trader?.afm,
      email: c.customerEmail ?? trader?.email, phone: c.customerPhone ?? trader?.phone, address: addr(trader),
    },
    lines: lines.map((l) => ({
      kind: l.kind, code: l.code, name: l.name, notes: l.notes, qty: l.qty, unit: l.unit,
      unitPrice: l.unitPrice, discount: l.discount, amount: lineNet(l), ...groupOf(l.taskKey),
    })),
    totals: { ...sums, vatRate: c.vatRate },
    milestones: c.milestones.filter((m) => !m.partyKey).map((m) => ({ title: m.title, deliverables: m.deliverables, dueDate: m.dueDate, amount: m.amount })),
    doc: {
      title: 'Προσφορά',
      // Ο πρόλογος είναι το «Κείμενο για τον πελάτη» αυτούσιο: ό,τι βλέπεις στο κουτί θα δει κι εκείνος.
      // Κενό κουτί ⇒ το λέμε καθαρά, για να μη νομίζεις ότι η προσφορά θα φύγει έτσι.
      preamble: (c.customerText ?? '').trim() || (c.summary ?? '').trim()
        || 'Δεν έχει γραφτεί ακόμη κείμενο για τον πελάτη. Πάτησε «Σύνταξη με AI» στην καρτέλα «Έγγραφα & πορεία».',
      scopeSummary: '',
      articles: c.terms?.trim() ? [{ heading: 'Όροι', paragraphs: c.terms.trim().split(/\n{2,}/), bullets: [] }] : [],
      installation: [], closing: '',
    },
    itemGuides: [], // όπως και στο πραγματικό PDF πελάτη: οι οδηγοί εγκατάστασης πάνε στο συνεργείο
    floorPlan,
    options: (await optionsView(
      { floorPlanId: c.floorPlanId ?? null, optionChoices: c.optionChoices },
      c.lines.map((l, i) => ({ id: String(i), kind: l.kind, name: l.name, qty: l.qty, unit: l.unit, unitPrice: l.unitPrice, discount: l.discount, optionGroup: l.optionGroup, option: l.option })),
    )).map((o) => ({ label: o.label, a: o.a.title, b: o.b.title, grossA: o.a.net * (1 + c.vatRate / 100), grossB: o.b.net * (1 + c.vatRate / 100), chosen: o.chosen })),
  };
  return renderContractPdf(data);
}

/** Προμηθευτής, συνεργείο ή μεταφορική: χωρίς τις τιμές μας και χωρίς το όνομα του πελάτη. */
async function rfpPdf(c: ContractInput, audience: Exclude<PreviewAudience, 'CUSTOMER'>, taskKey: string | null): Promise<Buffer> {
  const d = toDraft(c);
  const [brand, floorPlan] = await Promise.all([emailBrand(), floorPlanForDocument(c.floorPlanId ?? null).then(anonymousPlan)]);
  const parts = rfpPreviewParts(d, audience, { fromPlace: brand.address ?? 'την αποθήκη μας', taskKey });
  return renderRfpPdf({
    ref: REF, title: parts.title, audience, route: parts.route, issuedOn: new Date(),
    dueDate: null, area: previewArea(d), kindLabel: KIND_LABEL[c.kind as ContractKind] ?? c.kind,
    scope: parts.scope, company: brand, lines: parts.lines,
    floorPlan: audience === 'CREW' ? floorPlan : null,
  });
}

/** Ένα από τα τέσσερα έγγραφα, από το πρόχειρο. Δεν γράφει τίποτα. */
export async function previewDocument(raw: unknown, audience: PreviewAudience, taskKey: string | null = null): Promise<Buffer> {
  const c = contractInput.parse(raw);
  return audience === 'CUSTOMER' ? customerPdf(c) : rfpPdf(c, audience, taskKey);
}
