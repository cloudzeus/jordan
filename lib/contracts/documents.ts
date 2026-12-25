// lib/contracts/documents.ts — SERVER. Σύνταξη εγγράφου (AI) → PDF → αρχεία έργου (ή πελάτη, πριν
// συνδεθεί PRJC) → αποστολή με email. Κάθε νέα σύνταξη είναι νέα έκδοση· οι παλιές μένουν.
import 'server-only';
import { prisma } from '@/lib/db';
import { emailBrand } from '@/lib/email/brand';
import { callout, facts, paragraph, renderEmail, none } from '@/lib/email/layout';
import { sendLeadMail } from '@/lib/lead-mail';
import { bunnyDownload } from '@/lib/bunny';
import { uploadEntityFile } from '@/lib/entity-files/service';
import { optionsView } from './options';
import { InstallGuideSchema, type InstallGuide } from '@/lib/install-guide/guide';
import { scopeExcluded } from '@/lib/install-recipes-core';
import { composeContractDoc } from './ai';
import { renderContractPdf, type ContractPdfData } from './pdf';
import {
  KIND_LABEL, contractRef, crewTotal, dayEl, docTitle, eur, lineNet, pdfFileName, siteText, totals,
  type ContractDoc, type ContractKind, type PromptGuide,
} from './core';
import { assertOfferSite, ContractError } from './service';
import { freezeRevision } from './revisions';
import { instructionsFor } from './notes';
import { floorPlanForDocument } from '@/lib/floorplan/plans';

const SUBFOLDER = 'Συμβάσεις';

type User = { id: string; name: string | null; email: string };

/** Οι πιο πρόσφατοι οδηγοί εγκατάστασης των ειδών (μόνο όσα έχουν). */
async function itemGuides(mtrls: number[]): Promise<{ mtrl: number; item: string; guide: InstallGuide }[]> {
  if (!mtrls.length) return [];
  const rows = await prisma.itemInstallGuide.findMany({ where: { mtrl: { in: mtrls } }, orderBy: { createdAt: 'desc' } });
  const items = await prisma.softoneItem.findMany({ where: { mtrl: { in: mtrls } }, select: { mtrl: true, code: true, name: true } });
  const name = new Map(items.map((i) => [i.mtrl, `${i.code} · ${i.name}`]));
  const seen = new Set<number>();
  const out: { mtrl: number; item: string; guide: InstallGuide }[] = [];
  for (const r of rows) {
    if (seen.has(r.mtrl)) continue;
    const g = InstallGuideSchema.safeParse(r.content);
    if (!g.success) continue;
    seen.add(r.mtrl);
    out.push({ mtrl: r.mtrl, item: name.get(r.mtrl) ?? String(r.mtrl), guide: g.data });
  }
  return out;
}
const toPromptGuide = (g: { item: string; guide: InstallGuide }): PromptGuide => ({
  item: g.item, summary: g.guide.summary,
  steps: g.guide.steps.map((s) => [s.title, s.detail, s.warning ? `ΠΡΟΣΟΧΗ: ${s.warning}` : ''].filter(Boolean).join(' — ')),
  safety: g.guide.safety, checks: g.guide.qualityChecks,
});

/** Οι χώροι της χαρτογράφησης στην περίληψη προς το AI (αν δεν τους έχει ήδη) — για οδηγίες ανά χώρο. */
function withRooms(summary: string, fp: Awaited<ReturnType<typeof floorPlanForDocument>>): string {
  if (!fp?.rows.length || /Χώροι \(\d+\):/.test(summary)) return summary;
  const n = (x: number) => x.toLocaleString('el-GR', { maximumFractionDigits: 2 });
  const rows = fp.rows.map((r) => `• ${r.name}: δάπεδο ${n(r.floorM2)} m²${r.walls ? ` · τοίχοι ${n(r.walls.netM2)} m² (ύψος ${n(r.walls.heightM)} m${r.walls.openings ? `, ανοίγματα ${r.walls.openings}` : ''})` : ''}${r.material ? ` · ${r.material}` : ''}`);
  return [summary, '', `Χώροι κάτοψης «${fp.title}»:`, ...rows].join('\n').trim();
}

const elDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10).split('-').reverse().join('/') : null);

/**
 * Νέα έκδοση εγγράφου για τον πελάτη (partyId = null) ή για ένα συνεργείο.
 * Με `taskId` το έγγραφο του συνεργείου αφορά ΜΙΑ εργασία — αυτήν που του αναθέτουμε.
 */
export async function generateDocument(contractId: string, partyId: string | null, user: User, taskId: string | null = null) {
  const c = await prisma.contract.findUnique({
    where: { id: contractId },
    // Μόνο η επιλεγμένη επιλογή κάθε ομάδας εναλλακτικών (οι υπόλοιπες μπαίνουν χωριστά στο PDF πελάτη).
    include: {
      lines: { where: { inactive: false }, orderBy: { sortOrder: 'asc' } }, parties: true, milestones: { orderBy: { sortOrder: 'asc' } },
      areas: { orderBy: { sortOrder: 'asc' } }, tasks: { orderBy: { sortOrder: 'asc' } },
    },
  });
  if (!c) throw new ContractError('Η σύμβαση δεν βρέθηκε', 404);
  const party = partyId ? c.parties.find((p) => p.id === partyId) : null;
  if (partyId && !party) throw new ContractError('Το συνεργείο δεν βρέθηκε', 404);
  if (!c.lines.length) throw new ContractError('Προσθέστε υλικά/υπηρεσίες πριν από τη σύνταξη', 409);
  if (!c.prjc && !c.trdr && !c.prospectId) throw new ContractError('Χωρίς πελάτη (SoftOne ή δυνητικό) ή έργο δεν υπάρχει φάκελος αρχείων για το PDF', 409);

  const audience = party ? 'PARTY' : 'CUSTOMER';
  const work = taskId ? c.tasks.find((t) => t.id === taskId) : null;
  if (taskId && !work) throw new ContractError('Η εργασία δεν βρέθηκε', 404);
  // Οι γραμμές μπαίνουν με τη σειρά των εργασιών (χώρος → εργασία → γραμμή)· όσες δεν ανήκουν
  // σε εργασία πάνε στο τέλος, σε δική τους ομάδα.
  const areaName = new Map(c.areas.map((a) => [a.id, a.name]));
  const taskOrder = new Map(c.tasks.map((t, i) => [t.id, i]));
  const groupOf = (l: { taskId: string | null }) => {
    const t = l.taskId ? c.tasks.find((x) => x.id === l.taskId) : null;
    if (!t) return { groupKey: null as string | null, group: null as string | null, groupNote: null as string | null };
    const where = t.areaId ? areaName.get(t.areaId) ?? null : null;
    const when = [elDay(t.wantedFrom), elDay(t.wantedTo)].filter(Boolean).join(' – ');
    return {
      groupKey: t.id,
      group: where ? `${where} · ${t.name}` : t.name,
      groupNote: [t.deliverables.length ? `Παραδοτέα: ${t.deliverables.join(' · ')}` : null, when ? `Διάστημα: ${when}` : null, t.weatherDependent ? 'Θέλει καλό καιρό' : null]
        .filter(Boolean).join(' · ') || null,
    };
  };
  const sorted = [...c.lines].sort((a, b) =>
    (taskOrder.get(a.taskId ?? '') ?? 1e9) - (taskOrder.get(b.taskId ?? '') ?? 1e9) || a.sortOrder - b.sortOrder);
  const lines = party
    ? sorted.filter((l) => l.partyId === party.id && (!work || l.taskId === work.id))
    : sorted;
  if (party && !lines.length) throw new ContractError(work ? `Δεν έχουν ανατεθεί γραμμές στο «${party.name}» για «${work.name}»` : `Δεν έχουν ανατεθεί γραμμές στο «${party.name}»`, 409);
  const milestones = c.milestones.filter((m) => (party ? m.partyId === party.id : !m.partyId));

  const [brand, trader, guides, partyTrader, floorPlan] = await Promise.all([
    emailBrand(),
    // Δυνητικός πελάτης: τα στοιχεία του από την εφαρμογή (ίδιο σχήμα με τον καθρέφτη).
    c.trdr ? prisma.softoneTrader.findUnique({ where: { trdr: c.trdr }, select: { name: true, afm: true, address: true, zip: true, city: true, email: true, phone: true } })
      : c.prospectId ? prisma.prospect.findUnique({ where: { id: c.prospectId }, select: { name: true, afm: true, address: true, zip: true, city: true, email: true, phone: true } }) : null,
    itemGuides([...new Set(lines.map((l) => l.mtrl).filter((x): x is number => x != null))]),
    party?.trdr ? prisma.softoneTrader.findUnique({ where: { trdr: party.trdr }, select: { address: true, zip: true, city: true } }) : null,
    floorPlanForDocument(c.floorPlanId),
  ]);
  const t = totals(c.lines, c.vatRate);
  const fee = party ? crewTotal(c.lines, party.id) : 0;
  const site = siteText(c);
  const customerName = trader?.name ?? c.customerName ?? '—';

  const { doc, model } = await composeContractDoc({
    audience, stage: c.stage, kind: c.kind as ContractKind,
    company: { name: brand.name, legalName: brand.legalName, vat: brand.vat, address: brand.address },
    customer: { name: customerName, afm: trader?.afm },
    party: party ? { name: party.name, afm: party.afm, specialty: party.specialty, scope: party.scope } : null,
    title: work ? `${c.title} — ${work.name}` : c.title, summary: work ? [work.name, work.description].filter(Boolean).join('\n') : withRooms(c.summary, floorPlan), site,
    startDate: c.startDate?.toISOString().slice(0, 10) ?? null, endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
    validUntil: c.validUntil?.toISOString().slice(0, 10) ?? null,
    lines: lines.map((l) => ({ kind: l.kind, name: l.name, code: l.code, qty: l.qty, unit: l.unit, notes: l.notes })),
    milestones: milestones.map((m) => ({ title: m.title, deliverables: m.deliverables, dueDate: m.dueDate?.toISOString().slice(0, 10) ?? null, amount: m.amount })),
    total: party ? fee : t.gross, terms: c.terms, customerText: party ? null : c.customerText,
    instructions: await instructionsFor(c.id, party ? { kind: 'PARTY', partyId: party.id } : { kind: 'CUSTOMER' }),
    // Στο συνεργείο δεν λέμε «δεν περιλαμβάνεται»: εκείνο εκτελεί ό,τι του αναθέτουμε στις γραμμές του.
    excluded: party ? [] : scopeExcluded(c.offerScope),
    guides: guides.map(toPromptGuide),
  }, { userId: user.id, contractId: c.id });

  const prev = await prisma.contractDocument.findFirst({ where: { contractId: c.id, audience, partyId: party?.id ?? null, taskId: work?.id ?? null }, orderBy: { version: 'desc' }, select: { version: true } });
  const version = (prev?.version ?? 0) + 1;
  const ref = contractRef(c.number);
  const addr = (a?: { address: string | null; zip: string | null; city: string | null } | null) => (a ? [a.address, [a.zip, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null : null);
  const pdfData: ContractPdfData = {
    ref: c.revision > 1 ? `${ref} · έκδ. ${c.revision}` : ref, docKind: party ? 'PARTY' : c.stage === 'CONTRACT' ? 'CONTRACT' : 'OFFER', version,
    projectTitle: c.title, kindLabel: KIND_LABEL[c.kind as ContractKind] ?? c.kind, issuedOn: new Date(),
    validUntil: c.validUntil?.toISOString().slice(0, 10), startDate: c.startDate?.toISOString().slice(0, 10), endDate: c.endDate?.toISOString().slice(0, 10), site,
    company: brand,
    counterparty: party
      ? { name: party.name, afm: party.afm, email: party.email, phone: party.phone, specialty: party.specialty, address: addr(partyTrader) }
      : { name: customerName, afm: trader?.afm, email: c.customerEmail ?? trader?.email, phone: c.customerPhone ?? trader?.phone, address: addr(trader) },
    lines: lines.map((l) => ({
      kind: l.kind, code: l.code, name: l.name, notes: l.notes, qty: l.qty, unit: l.unit,
      unitPrice: party ? null : l.unitPrice, discount: party ? 0 : l.discount, amount: party ? l.crewFee ?? 0 : lineNet(l),
      ...groupOf(l),
    })),
    totals: party ? { fee } : { ...t, vatRate: c.vatRate },
    milestones: milestones.map((m) => ({ title: m.title, deliverables: m.deliverables, dueDate: m.dueDate?.toISOString().slice(0, 10) ?? null, amount: m.amount })),
    doc, itemGuides: party ? guides : [],
    floorPlan,
    options: party || c.stage !== 'OFFER' ? [] : (await optionsView(c, await prisma.contractLine.findMany({ where: { contractId: c.id, optionGroup: { not: null } } })))
      .map((o) => ({ label: o.label, a: o.a.title, b: o.b.title, grossA: o.a.net * (1 + c.vatRate / 100), grossB: o.b.net * (1 + c.vatRate / 100), chosen: o.chosen })),
  };
  const pdf = await renderContractPdf(pdfData);
  const fileName = pdfFileName(c.number, c.stage, audience, version, [party?.name, work?.name].filter(Boolean).join(' ') || null);
  const file = await uploadEntityFile({
    type: c.prjc ? 'PROJECT' : c.trdr ? 'TRADER' : 'PROSPECT', id: (c.prjc ?? c.trdr ?? c.prospectId)!, buffer: pdf, name: fileName, subfolder: SUBFOLDER,
    notes: `${docTitle(c.stage, audience)} ${ref} · έκδοση ${version}${party ? ` · ${party.name}` : ''}${work ? ` · ${work.name}` : ''}`, user,
  });
  const created = await prisma.contractDocument.create({
    data: {
      contractId: c.id, audience, partyId: party?.id ?? null, taskId: work?.id ?? null, stage: c.stage, version, revision: c.revision, content: doc as unknown as object, model,
      fileId: file.id, fileName, createdById: user.id,
    },
  });
  // Το PDF αντιστοιχεί πάντα σε παγωμένη έκδοση: οι επόμενες αλλαγές της φόρμας πάνε σε νέα.
  await freezeRevision(c.id, 'DOCUMENT', user.id, `${docTitle(c.stage, audience)} v${version}${party ? ` · ${party.name}` : ''}${work ? ` · ${work.name}` : ''}`)
    .catch((e) => console.error('[contracts] freeze revision', e));
  return created;
}

// ── Αποστολή ──────────────────────────────────────────────────────────────────────────────────
export async function sendDocument(contractId: string, docId: string, opts: { to: string; message: string | null }, user: User) {
  const d = await prisma.contractDocument.findFirst({ where: { id: docId, contractId }, include: { contract: true, party: true } });
  if (!d) throw new ContractError('Το έγγραφο δεν βρέθηκε', 404);
  if (!d.fileId) throw new ContractError('Το έγγραφο δεν έχει PDF', 409);
  if (d.audience === 'CUSTOMER' && d.stage === 'OFFER') await assertOfferSite(d.contract);
  const file = await prisma.entityFile.findUnique({ where: { id: d.fileId }, select: { storageKey: true } });
  if (!file) throw new ContractError('Το PDF δεν βρέθηκε στα αρχεία', 404);
  const [pdf, brand] = await Promise.all([bunnyDownload(file.storageKey), emailBrand()]);
  const c = d.contract;
  const ref = contractRef(c.number);
  const what = docTitle(d.stage, d.audience);
  const doc = d.content as unknown as ContractDoc;
  const t = totals(await prisma.contractLine.findMany({ where: { contractId, inactive: false } }), c.vatRate);
  const m = renderEmail({
    brand,
    subject: `${what} ${ref} · ${c.title}`,
    preheader: `${what} για «${c.title}» — στο συνημμένο PDF.`,
    label: what, eyebrow: `${ref}${d.version > 1 ? ` · έκδοση ${d.version}` : ''}`, title: c.title,
    greeting: `${d.party?.name ?? c.customerName ?? 'Αγαπητέ συνεργάτη'},`,
    intro: d.audience === 'PARTY'
      ? `Σας αποστέλλουμε τη σύμβαση ανάθεσης εργασιών για το έργο «${c.title}», μαζί με τις αναλυτικές οδηγίες εγκατάστασης. Παρακαλούμε διαβάστε τη και επιστρέψτε τη υπογεγραμμένη.`
      : d.stage === 'OFFER'
        ? `Σας ευχαριστούμε για το ενδιαφέρον. Στο συνημμένο PDF θα βρείτε την προσφορά μας για το έργο «${c.title}».`
        : `Σας αποστέλλουμε τη σύμβαση για το έργο «${c.title}». Παρακαλούμε διαβάστε τη και επιστρέψτε τη υπογεγραμμένη.`,
    blocks: [
      opts.message ? callout('accent', opts.message) : none,
      doc?.scopeSummary ? paragraph(doc.scopeSummary) : none,
      facts([
        ['Αριθμός', ref],
        ['Τοποθεσία', siteText(c)],
        d.audience === 'CUSTOMER' ? ['Σύνολο με ΦΠΑ', eur(t.gross)] : ['Έναρξη', c.startDate ? dayEl(c.startDate) : null],
        d.stage === 'OFFER' && d.audience === 'CUSTOMER' ? ['Ισχύς έως', c.validUntil ? dayEl(c.validUntil) : null] : ['Λήξη', c.endDate ? dayEl(c.endDate) : null],
      ], { title: 'Στοιχεία' }),
    ],
    signoff: true,
  });
  const result = await sendLeadMail(opts.to, m.subject, m.html, {
    text: m.text, replyTo: user.email,
    attachments: [{ filename: d.fileName ?? 'symvasi.pdf', content: new Uint8Array(pdf), contentType: 'application/pdf' }],
  });
  const sends = [...(Array.isArray(d.sends) ? d.sends : []), { to: opts.to, at: new Date().toISOString(), by: user.name || user.email, result }];
  await prisma.contractDocument.update({ where: { id: d.id }, data: { sends } });
  // Η πρώτη αποστολή προσφοράς στον πελάτη τη σημειώνει «Στάλθηκε».
  if (result === 'sent' && d.audience === 'CUSTOMER' && c.status === 'DRAFT') await prisma.contract.update({ where: { id: c.id }, data: { status: 'SENT' } });
  return result;
}

/** Μετά τη σύνδεση με PRJC: τα PDF που είχαν μπει στον φάκελο του πελάτη αντιγράφονται στο έργο. */
export async function copyDocsToProject(contractId: string, user: User) {
  const c = await prisma.contract.findUnique({ where: { id: contractId }, include: { documents: true } });
  if (!c?.prjc) return 0;
  let n = 0;
  for (const d of c.documents) {
    if (!d.fileId) continue;
    const f = await prisma.entityFile.findUnique({ where: { id: d.fileId }, include: { folder: true } });
    if (!f || f.folder.entityType === 'PROJECT') continue;
    const buf = await bunnyDownload(f.storageKey);
    const nf = await uploadEntityFile({ type: 'PROJECT', id: c.prjc, buffer: buf, name: f.name, subfolder: SUBFOLDER, notes: f.notes, user });
    await prisma.contractDocument.update({ where: { id: d.id }, data: { fileId: nf.id } });
    n++;
  }
  return n;
}
