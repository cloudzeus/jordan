// lib/contracts/service.ts — SERVER. Συμβάσεις & Προσφορές: αποθήκευση, συνεργεία, μεταβάσεις και
// milestones → εργασίες έργου (ProjectTask, στο ημερολόγιο). ΚΑΜΙΑ εγγραφή στο SoftOne εδώ — η
// δημιουργία PRJC ζει στο lib/contracts/softone.ts και θέλει ρητή επιβεβαίωση.
import 'server-only';
import { attachFloorPlanToProject, getFloorPlan } from '@/lib/floorplan/plans';
import { schedule } from '@/lib/project-tasks-core';
import { planData, planPins, planRooms, withRoomMaterials } from '@/lib/floorplan/saved';
import { uploadEntityFile } from '@/lib/entity-files/service';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { createTask, deleteTask, updateTask, TaskError } from '@/lib/project-tasks';
import { getProjectSite, saveProjectSite } from '@/lib/project-site';
import { siteLine as projectSiteLine } from '@/lib/project-site-core';
import { syncProjectBudget } from './budget-sync';
import { logContractEvent } from './history';
import { spreadCrewFee } from './crew-fee-core';
import { normalizeOptions, optionChoices as optionChoicesSchema, type OptionChoices } from './options-core';

/** Οι επιλογές της προσφοράς όπως είναι αποθηκευμένες (άκυρο JSON ⇒ καμία). */
export const optionChoicesOf = (v: unknown): OptionChoices => optionChoicesSchema.parse(v ?? {});
import {
  canTransition, contractRef, needsRegistration, OFFER_SITE_REQUIRED, siteText, stageAfter, totals, transitionTo, type ContractAction, type ContractInput,
} from './core';

export class ContractError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const d = (v: string | null) => (v ? new Date(`${v}T00:00:00Z`) : null);
const ds = (v: Date | null) => (v ? v.toISOString().slice(0, 10) : null);

// ── Προβολή ────────────────────────────────────────────────────────────────────────────────────
export async function getContract(id: string) {
  const c = await prisma.contract.findUnique({
    where: { id },
    include: {
      lines: { orderBy: { sortOrder: 'asc' } },
      parties: { orderBy: { sortOrder: 'asc' } },
      members: true,
      milestones: { orderBy: { sortOrder: 'asc' } },
      documents: { orderBy: { createdAt: 'desc' } },
      tasks: { orderBy: { sortOrder: 'asc' } },
      areas: { orderBy: { sortOrder: 'asc' } },
    },
  });
  if (!c) return null;
  const [trader, project, users, files, plan, projectSite, prospect] = await Promise.all([
    c.trdr ? prisma.softoneTrader.findUnique({ where: { trdr: c.trdr }, select: { code: true, name: true, email: true, phone: true, afm: true } }) : null,
    c.prjc ? prisma.softoneProject.findUnique({ where: { prjc: c.prjc }, select: { code: true, name: true } }) : null,
    c.members.length ? prisma.user.findMany({ where: { id: { in: c.members.map((m) => m.userId) } }, select: { id: true, name: true, email: true } }) : [],
    prisma.entityFile.findMany({ where: { id: { in: c.documents.map((x) => x.fileId).filter((x): x is string => !!x) } }, select: { id: true, size: true } }),
    c.floorPlanId ? getFloorPlan(c.floorPlanId).catch(() => null) : null,
    c.prjc ? getProjectSite(c.prjc).catch(() => null) : null,
    c.prospectId ? prisma.prospect.findUnique({ where: { id: c.prospectId }, select: { id: true, name: true, email: true, phone: true, afm: true, city: true, trdr: true } }) : null,
  ]);
  const fileSize = new Map(files.map((f) => [f.id, f.size]));
  // Σύνολα μόνο από την επιλεγμένη επιλογή κάθε ομάδας εναλλακτικών.
  const t = totals(c.lines.filter((l) => !l.inactive), c.vatRate);
  return {
    id: c.id, number: c.number, ref: contractRef(c.number), title: c.title, summary: c.summary, kind: c.kind, stage: c.stage, status: c.status,
    floorPlanId: c.floorPlanId, revision: c.revision,
    floorPlan: plan ? { id: plan.id, title: plan.title, source: plan.source, hasImage: !!plan.annotatedFileId, rooms: planRooms(plan.data), pins: planPins(plan.data) } : null,
    customerText: c.customerText,
    trdr: c.trdr, customer: trader ? { code: trader.code, name: trader.name, email: trader.email, phone: trader.phone, afm: trader.afm } : null,
    customerName: c.customerName, customerEmail: c.customerEmail, customerPhone: c.customerPhone,
    /** Δυνητικός πελάτης (μόνο στην εφαρμογή) — `trdr` κενό μέχρι τη μετατροπή του με την αποδοχή. */
    prospectId: c.prospectId, prospect,
    /** Αποδεκτή αλλά λείπει πελάτης ή έργο στο SoftOne → «Ολοκλήρωση εγγραφών SoftOne». */
    needsRegistration: needsRegistration(c),
    prjc: c.prjc, project: project ? { code: project.code, name: project.name } : null,
    site: c.siteLat != null && c.siteLng != null ? {
      address: c.siteAddress, zip: c.siteZip, district: c.siteDistrict, city: c.siteCity, formatted: c.siteFormatted,
      lat: c.siteLat, lng: c.siteLng, source: (c.siteSource ?? 'geocode') as 'geocode' | 'marker' | 'manual', precision: (c.sitePrecision ?? null) as 'exact' | 'street' | 'area' | null,
    } : null,
    /** Η τοποθεσία ως κείμενο: του χάρτη, ό,τι έγραψε ο πελάτης (π.χ. «Θάσος») ή του συνδεδεμένου έργου. */
    siteLabel: siteText(c) ?? (projectSite ? projectSiteLine(projectSite) : null),
    startDate: ds(c.startDate), endDate: ds(c.endDate), validUntil: ds(c.validUntil), vatRate: c.vatRate, offerScope: c.offerScope, terms: c.terms,
    acceptedAt: c.acceptedAt?.toISOString() ?? null, activatedAt: c.activatedAt?.toISOString() ?? null, completedAt: c.completedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString(),
    totals: t,
    lines: c.lines.map((l) => ({
      id: l.id, kind: l.kind as 'MATERIAL' | 'SERVICE', mtrl: l.mtrl, code: l.code, name: l.name, unit: l.unit, qty: l.qty, unitPrice: l.unitPrice,
      discount: l.discount, notes: l.notes, partyKey: l.partyId, crewFee: l.crewFee, roomId: l.roomId, taskKey: l.taskId,
      optionGroup: l.optionGroup, option: (l.option === 'A' || l.option === 'B' ? l.option : null) as 'A' | 'B' | null, inactive: l.inactive,
    })),
    optionChoices: optionChoicesOf(c.optionChoices),
    parties: c.parties.map((p) => ({
      key: p.id, kind: p.kind as 'SUPPLIER' | 'PARTNER', trdr: p.trdr, partnerId: p.partnerId, name: p.name, email: p.email, phone: p.phone,
      afm: p.afm, specialty: p.specialty, scope: p.scope,
    })),
    members: users.map((u) => ({ id: u.id, label: u.name || u.email, email: u.email })),
    milestones: c.milestones.map((m) => ({
      id: m.id, partyKey: m.partyId, title: m.title, deliverables: m.deliverables, dueDate: ds(m.dueDate), amount: m.amount,
      status: m.status as 'PENDING' | 'DONE' | 'PAID', taskId: m.taskId,
      doneAt: m.doneAt?.toISOString() ?? null, paidAt: m.paidAt?.toISOString() ?? null, deliveryNote: m.deliveryNote, proofFileIds: m.proofFileIds,
    })),
    areas: c.areas.map((a) => ({
      key: a.id, name: a.name, kind: a.kind as 'OUTDOOR' | 'INDOOR' | 'WET', floorM2: a.floorM2, wallsM2: a.wallsM2, roomId: a.roomId,
    })),
    tasks: c.tasks.map((t) => ({
      key: t.id, name: t.name, description: t.description, durationValue: t.durationValue, durationUnit: t.durationUnit as 'DAYS' | 'HOURS',
      startDate: ds(t.startDate), dependsOn: t.dependsOn, roomId: t.roomId, customerVisible: t.customerVisible, photoFileIds: t.photoFileIds,
      projectTaskId: t.projectTaskId,
      areaKey: t.areaId, partyKey: t.partyId, crewFee: t.crewFee,
      material: t.recipeId
        ? { type: 'recipe' as const, recipeId: t.recipeId, label: t.mtrlName ?? '' }
        : t.mtrl ? { type: 'item' as const, mtrl: t.mtrl, code: t.mtrlCode ?? '', label: t.mtrlName ?? '' } : null,
      deliverables: t.deliverables, weatherDependent: t.weatherDependent,
      wantedFrom: ds(t.wantedFrom), wantedTo: ds(t.wantedTo),
    })),
    documents: c.documents.map((x) => ({
      id: x.id, audience: x.audience as 'CUSTOMER' | 'PARTY', partyId: x.partyId, taskId: x.taskId, stage: x.stage, version: x.version, revision: x.revision, model: x.model,
      fileId: x.fileId, fileName: x.fileName, size: x.fileId ? fileSize.get(x.fileId) ?? null : null,
      sends: (Array.isArray(x.sends) ? x.sends : []) as { to: string; at: string; by: string; result: string }[],
      createdAt: x.createdAt.toISOString(),
    })),
  };
}
export type ContractView = NonNullable<Awaited<ReturnType<typeof getContract>>>;

export async function listContracts() {
  const rows = await prisma.contract.findMany({
    orderBy: { updatedAt: 'desc' },
    include: { lines: { where: { inactive: false }, select: { qty: true, unitPrice: true, discount: true } }, _count: { select: { parties: true, milestones: true, documents: true } } },
    take: 1000,
  });
  const trdrs = [...new Set(rows.map((r) => r.trdr).filter((x): x is number => x != null))];
  const prjcs = [...new Set(rows.map((r) => r.prjc).filter((x): x is number => x != null))];
  const [traders, projects] = await Promise.all([
    prisma.softoneTrader.findMany({ where: { trdr: { in: trdrs } }, select: { trdr: true, name: true } }),
    prisma.softoneProject.findMany({ where: { prjc: { in: prjcs } }, select: { prjc: true, code: true } }),
  ]);
  const tn = new Map(traders.map((t) => [t.trdr, t.name]));
  const pc = new Map(projects.map((p) => [p.prjc, p.code]));
  return rows.map((r) => ({
    id: r.id, ref: contractRef(r.number), title: r.title, kind: r.kind, stage: r.stage, status: r.status,
    customer: (r.trdr ? tn.get(r.trdr) : null) ?? r.customerName ?? '—',
    /** Πελάτης μόνο στην εφαρμογή (δεν υπάρχει ακόμη στο SoftOne). */
    prospect: !r.trdr && r.prospectId != null,
    prjc: r.prjc, projectCode: r.prjc ? pc.get(r.prjc) ?? null : null,
    city: r.siteCity, startDate: ds(r.startDate), endDate: ds(r.endDate),
    gross: totals(r.lines, r.vatRate).gross,
    parties: r._count.parties, milestones: r._count.milestones, documents: r._count.documents,
    updatedAt: r.updatedAt.toISOString(),
  }));
}
export type ContractListRow = Awaited<ReturnType<typeof listContracts>>[number];

/** Συμβάσεις ενός έργου SoftOne (για τη σελίδα του έργου). */
export async function contractsOfProject(prjc: number) {
  return (await listContracts()).filter((c) => c.prjc === prjc);
}

// ── Αποθήκευση ─────────────────────────────────────────────────────────────────────────────────
function headerData(input: ContractInput, keepSiteText = false) {
  const s = input.site;
  // Χωρίς σημείο στον χάρτη, η διεύθυνση/πόλη που έγραψε ο πελάτης (πύλη) ΔΕΝ σβήνεται στην αποθήκευση.
  const text = s || !keepSiteText ? { siteAddress: s?.address ?? null, siteZip: s?.zip ?? null, siteDistrict: s?.district ?? null, siteCity: s?.city ?? null } : {};
  return {
    title: input.title, summary: input.summary, kind: input.kind, trdr: input.trdr, prospectId: input.trdr ? null : input.prospectId,
    customerName: input.customerName, customerEmail: input.customerEmail, customerPhone: input.customerPhone,
    ...text,
    siteFormatted: s?.formatted ?? null, siteLat: s?.lat ?? null, siteLng: s?.lng ?? null, siteSource: s?.source ?? null, sitePrecision: s?.precision ?? null,
    startDate: d(input.startDate), endDate: d(input.endDate), validUntil: d(input.validUntil), vatRate: input.vatRate, offerScope: input.offerScope, terms: input.terms,
    customerText: input.customerText,
    ...(input.floorPlanId !== undefined ? { floorPlanId: input.floorPlanId } : {}),
  };
}

/** Τα υλικά ανά χώρο της φόρμας γράφονται και στη χαρτογράφηση (ίδια εικόνα στο εργαλείο κάτοψης). */
async function saveRoomMaterials(floorPlanId: string | null | undefined, input: ContractInput) {
  if (!floorPlanId || !input.roomMaterials?.length) return;
  const row = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { data: true } });
  const parsed = row ? planData.safeParse(row.data) : null;
  if (!parsed?.success) return;
  await prisma.floorPlan.update({ where: { id: floorPlanId }, data: { data: withRoomMaterials(parsed.data, input.roomMaterials) as unknown as object } });
}

async function snapshotCustomer(input: ContractInput): Promise<ContractInput> {
  if (!input.trdr && input.prospectId) {
    const p = await prisma.prospect.findUnique({ where: { id: input.prospectId }, select: { name: true, email: true, phone: true, trdr: true } });
    if (!p) throw new ContractError('Ο δυνητικός πελάτης δεν βρέθηκε', 404);
    // Μετατράπηκε ήδη σε πελάτη SoftOne: η προσφορά πάει κατευθείαν σε εκείνον.
    if (p.trdr) return snapshotCustomer({ ...input, trdr: p.trdr, prospectId: null });
    return { ...input, customerName: p.name, customerEmail: input.customerEmail ?? p.email ?? null, customerPhone: input.customerPhone ?? p.phone ?? null };
  }
  if (!input.trdr) return input;
  const t = await prisma.softoneTrader.findUnique({ where: { trdr: input.trdr }, select: { name: true, email: true, phone: true, sodtype: true } });
  if (!t) throw new ContractError('Ο πελάτης δεν βρέθηκε στον καθρέφτη του SoftOne', 404);
  return { ...input, customerName: t.name, customerEmail: input.customerEmail ?? t.email ?? null, customerPhone: input.customerPhone ?? t.phone ?? null };
}

export async function createContract(raw: ContractInput, userId: string): Promise<string> {
  const input = await snapshotCustomer(raw);
  const c = await prisma.contract.create({ data: { ...headerData(input), createdById: userId } });
  await saveChildren(c.id, input);
  await saveRoomMaterials(c.floorPlanId, input);
  return c.id;
}

export async function updateContract(id: string, raw: ContractInput, userId: string): Promise<void> {
  const cur = await prisma.contract.findUnique({ where: { id }, select: { status: true, prjc: true, revision: true } });
  if (!cur) throw new ContractError('Η σύμβαση δεν βρέθηκε', 404);
  if (cur.status === 'COMPLETED' || cur.status === 'CANCELLED') throw new ContractError('Η σύμβαση είναι κλειστή — ανοίξτε τη ξανά για αλλαγές', 409);
  const input = await snapshotCustomer(raw);
  // Η τρέχουσα έκδοση έχει παγώσει (στάλθηκε / έγινε PDF / «Νέα έκδοση») ⇒ οι αλλαγές πάνε σε νέα έκδοση.
  const frozen = await prisma.contractRevision.findUnique({ where: { contractId_revision: { contractId: id, revision: cur.revision } }, select: { id: true } });
  const saved = await prisma.contract.update({ where: { id }, data: { ...headerData(input, true), ...(frozen ? { revision: cur.revision + 1 } : {}) }, select: { floorPlanId: true } });
  await saveChildren(id, input);
  await saveRoomMaterials(saved.floorPlanId, input);
  if (cur.prjc && input.site) await saveProjectSite(cur.prjc, input.site, userId).catch((e) => console.error('[contracts] site', e));
  if (cur.status === 'ACTIVE') { await syncMilestoneTasks(id, userId); await syncPlanTasks(id, userId); }
}

/** Συνεργεία/milestones κρατούν id (σε αυτά δείχνουν έγγραφα και tasks)· γραμμές & μέλη ξαναγράφονται. */
async function saveChildren(id: string, input: ContractInput) {
  const existingParties = await prisma.contractParty.findMany({ where: { contractId: id }, select: { id: true } });
  const existingIds = new Set(existingParties.map((p) => p.id));
  const keyToId = new Map<string, string>();
  for (const [i, p] of input.parties.entries()) {
    const data = {
      kind: p.kind, trdr: p.kind === 'SUPPLIER' ? p.trdr : null, partnerId: p.kind === 'PARTNER' ? p.partnerId : null,
      name: p.name, email: p.email, phone: p.phone, afm: p.afm, specialty: p.specialty, scope: p.scope, sortOrder: i,
    };
    if (existingIds.has(p.key)) {
      await prisma.contractParty.update({ where: { id: p.key }, data });
      keyToId.set(p.key, p.key);
    } else {
      keyToId.set(p.key, (await prisma.contractParty.create({ data: { ...data, contractId: id } })).id);
    }
  }
  const keep = new Set(keyToId.values());
  const removedParties = existingParties.filter((p) => !keep.has(p.id)).map((p) => p.id);

  // Milestones: διατήρηση id· όσα φεύγουν σβήνουν και το task τους.
  const existingMs = await prisma.contractMilestone.findMany({ where: { contractId: id }, select: { id: true, taskId: true, partyId: true } });
  const inputMsIds = new Set(input.milestones.map((m) => m.id).filter(Boolean));
  const dropped = existingMs.filter((m) => !inputMsIds.has(m.id) || (m.partyId && removedParties.includes(m.partyId)));
  await dropMilestoneTasks(id, dropped.map((m) => m.taskId).filter((x): x is string => !!x));

  await prisma.$transaction(async (tx) => {
    // Σειρά: χώροι → εργασίες → γραμμές. Η γραμμή κρέμεται από εργασία και η εργασία από χώρο, άρα
    // και τα δύο γράφονται πρώτα — ΜΕΣΑ στο transaction, ώστε μια αποτυχία στις γραμμές να μην
    // αφήνει πίσω της σβησμένες εργασίες και ακυρωμένα αιτήματα.
    const areaKeyToId = await saveAreas(tx, id, input.areas);
    const taskKeyToId = input.tasks
      ? await savePlanTasks(tx, id, input.tasks, areaKeyToId, keyToId)
      : new Map((await tx.contractTask.findMany({ where: { contractId: id }, select: { id: true } })).map((t) => [t.id, t.id]));
    // Το συνεργείο της εργασίας καθρεφτίζεται στις γραμμές της: το PDF συνεργείου φιλτράρει γραμμές.
    const taskParty = new Map(
      (await tx.contractTask.findMany({ where: { contractId: id }, select: { id: true, partyId: true } }))
        .filter((t) => t.partyId).map((t) => [t.id, t.partyId!]),
    );
    await tx.contractMilestone.deleteMany({ where: { id: { in: dropped.map((m) => m.id) } } });
    if (removedParties.length) await tx.contractParty.deleteMany({ where: { id: { in: removedParties } } });
    for (const [i, m] of input.milestones.entries()) {
      const data = {
        partyId: m.partyKey ? keyToId.get(m.partyKey) ?? null : null, title: m.title, deliverables: m.deliverables,
        dueDate: d(m.dueDate), amount: m.amount, status: m.status, sortOrder: i,
      };
      const prev = m.id ? existingMs.find((x) => x.id === m.id && !dropped.includes(x)) : null;
      if (prev) await tx.contractMilestone.update({ where: { id: prev.id }, data });
      else await tx.contractMilestone.create({ data: { ...data, contractId: id } });
    }
    // Εναλλακτικές: γραμμές + επιλογή ανά ομάδα· η μη επιλεγμένη επιλογή μένει `inactive` (εκτός συνόλων).
    const cur = input.optionChoices ?? optionChoicesOf((await tx.contract.findUnique({ where: { id }, select: { optionChoices: true } }))?.optionChoices);
    const opt = normalizeOptions(input.lines, cur);
    // Η αμοιβή γράφεται στην εργασία· εδώ μοιράζεται στις γραμμές της, γιατί σύνολα, PDF ανάθεσης,
    // πύλη συνεργείου και περιθώριο διαβάζουν γραμμή. Γραμμή με δικό της συνεργείο μένει ως έχει.
    const taskFees = spreadCrewFee(
      (input.tasks ?? []).map((t) => ({ id: t.key, crewFee: t.partyKey ? t.crewFee : null })),
      opt.lines.map((l, i) => ({ key: String(i), taskId: l.taskKey ?? null, kind: l.kind, qty: l.qty, unitPrice: l.unitPrice, partyKey: l.partyKey })),
    );
    await tx.contractLine.deleteMany({ where: { contractId: id } });
    if (opt.lines.length) {
      await tx.contractLine.createMany({
        data: opt.lines.map((l, i) => {
          const taskId = l.taskKey ? taskKeyToId.get(l.taskKey) ?? null : null;
          const ownParty = l.partyKey ? keyToId.get(l.partyKey) ?? null : null;
          return {
            contractId: id, kind: l.kind, mtrl: l.mtrl, code: l.code, name: l.name, unit: l.unit, qty: l.qty, unitPrice: l.unitPrice,
            discount: l.discount, notes: l.notes, taskId,
            partyId: ownParty ?? (taskId ? taskParty.get(taskId) ?? null : null),
            crewFee: l.partyKey ? l.crewFee : taskFees.get(String(i)) ?? null, roomId: l.roomId, optionGroup: l.optionGroup, option: l.option, inactive: l.inactive, sortOrder: i,
          };
        }),
      });
    }
    await tx.contract.update({ where: { id }, data: { optionChoices: opt.choices } });
    await tx.contractMember.deleteMany({ where: { contractId: id } });
    const members = [...new Set(input.members)];
    if (members.length) await tx.contractMember.createMany({ data: members.map((userId) => ({ contractId: id, userId })) });
    await tx.contract.update({ where: { id }, data: { updatedAt: new Date() } });
  }, { timeout: 30_000 });
}

/** Χώροι εφαρμογής: κρατούν id (σε αυτά δείχνουν οι εργασίες)· `undefined` = καμία αλλαγή. */
async function saveAreas(tx: Prisma.TransactionClient, id: string, areas: ContractInput['areas']): Promise<Map<string, string>> {
  const existing = await tx.contractArea.findMany({ where: { contractId: id }, select: { id: true } });
  if (!areas) return new Map(existing.map((a) => [a.id, a.id]));
  const ids = new Set(existing.map((a) => a.id));
  const keyToId = new Map<string, string>();
  for (const [i, a] of areas.entries()) {
    const data = { name: a.name, kind: a.kind, floorM2: a.floorM2, wallsM2: a.wallsM2, roomId: a.roomId, sortOrder: i };
    if (ids.has(a.key)) { await tx.contractArea.update({ where: { id: a.key }, data }); keyToId.set(a.key, a.key); }
    else keyToId.set(a.key, (await tx.contractArea.create({ data: { ...data, contractId: id } })).id);
  }
  const keep = [...keyToId.values()];
  await tx.contractArea.deleteMany({ where: { contractId: id, id: { notIn: keep } } });
  return keyToId;
}

/**
 * Χρονοδιάγραμμα: οι εργασίες κρατούν id (σε αυτά δείχνουν σημειώσεις και εργασίες έργου). Πρώτα
 * εγγραφές, μετά οι εξαρτήσεις με τα πραγματικά id (οι νέες έχουν προσωρινά keys στη φόρμα).
 */
async function savePlanTasks(
  tx: Prisma.TransactionClient,
  id: string,
  tasks: NonNullable<ContractInput['tasks']>,
  areaKeyToId: Map<string, string>,
  partyKeyToId: Map<string, string>,
): Promise<Map<string, string>> {
  const existing = await tx.contractTask.findMany({ where: { contractId: id }, select: { id: true } });
  const ids = new Set(existing.map((t) => t.id));
  const keyToId = new Map<string, string>();
  for (const [i, t] of tasks.entries()) {
    const m = t.material;
    const data = {
      name: t.name, description: t.description, durationValue: t.durationValue, durationUnit: t.durationUnit, startDate: d(t.startDate),
      roomId: t.roomId, customerVisible: t.customerVisible, photoFileIds: t.photoFileIds, sortOrder: i,
      areaId: t.areaKey ? areaKeyToId.get(t.areaKey) ?? null : null,
      partyId: t.partyKey ? partyKeyToId.get(t.partyKey) ?? null : null,
      crewFee: t.partyKey ? t.crewFee : null,
      mtrl: m?.type === 'item' ? m.mtrl : null,
      mtrlCode: m?.type === 'item' ? m.code : null,
      mtrlName: m ? m.label : null,
      recipeId: m?.type === 'recipe' ? m.recipeId : null,
      deliverables: t.deliverables,
      weatherDependent: t.weatherDependent,
      wantedFrom: d(t.wantedFrom), wantedTo: d(t.wantedTo),
    };
    if (ids.has(t.key)) { await tx.contractTask.update({ where: { id: t.key }, data }); keyToId.set(t.key, t.key); }
    else {
      // Νέα εργασία: κρατά το key της φόρμας ως id (uuid) — ώστε σημειώσεις που δείχνουν σε αυτή να μένουν σωστές.
      const free = /^[\w-]{16,64}$/.test(t.key) && !(await tx.contractTask.findUnique({ where: { id: t.key }, select: { id: true } }));
      keyToId.set(t.key, (await tx.contractTask.create({ data: { ...data, contractId: id, ...(free ? { id: t.key } : {}) } })).id);
    }
  }
  const keep = new Set(keyToId.values());
  // Σβήνει η εργασία → το αίτημα που ζητούσε τιμή γι' αυτήν δεν έχει αντικείμενο. Δεν σβήνεται
  // (είναι ιστορικό με αποδείξεις), ακυρώνεται — αλλιώς θα περίμενε απαντήσεις για δουλειά που δεν υπάρχει.
  const gone = [...ids].filter((x) => !keep.has(x));
  if (gone.length) {
    await tx.rfp.updateMany({ where: { taskId: { in: gone }, status: { in: ['OPEN', 'CLOSED'] } }, data: { status: 'CANCELLED' } });
  }
  await tx.contractTask.deleteMany({ where: { contractId: id, id: { notIn: [...keep] } } });
  for (const t of tasks) {
    const deps = [...new Set(t.dependsOn.map((k) => keyToId.get(k)).filter((x): x is string => !!x && x !== keyToId.get(t.key)))];
    await tx.contractTask.update({ where: { id: keyToId.get(t.key)! }, data: { dependsOn: deps } });
  }
  return keyToId;
}

export async function deleteContract(id: string) {
  const c = await prisma.contract.findUnique({ where: { id }, include: { milestones: { select: { taskId: true } } } });
  if (!c) throw new ContractError('Η σύμβαση δεν βρέθηκε', 404);
  if (c.status === 'ACTIVE') throw new ContractError('Η σύμβαση είναι σε εξέλιξη — ακυρώστε τη πρώτα', 409);
  await dropMilestoneTasks(id, c.milestones.map((m) => m.taskId).filter((x): x is string => !!x));
  await prisma.contract.delete({ where: { id } });
}

// ── Τοποθεσία πριν την αποστολή ─────────────────────────────────────────────────────────────────
/** Ρίχνει σφάλμα αν η προσφορά δεν έχει τοποθεσία (δική της ή του συνδεδεμένου έργου). */
export async function assertOfferSite(c: { prjc: number | null; siteFormatted: string | null; siteAddress: string | null; siteZip: string | null; siteCity: string | null }) {
  if (siteText(c)) return;
  if (c.prjc && (await getProjectSite(c.prjc).catch(() => null))) return;
  throw new ContractError(OFFER_SITE_REQUIRED, 409);
}
export async function assertOfferSiteFor(id: string) {
  const c = await prisma.contract.findUnique({ where: { id }, select: { prjc: true, siteFormatted: true, siteAddress: true, siteZip: true, siteCity: true } });
  if (!c) throw new ContractError('Η σύμβαση δεν βρέθηκε', 404);
  await assertOfferSite(c);
}

// ── Μεταβάσεις ─────────────────────────────────────────────────────────────────────────────────
export async function transition(id: string, action: ContractAction, userId: string, by?: { kind: 'STAFF' | 'CUSTOMER'; name: string | null }) {
  const c = await prisma.contract.findUnique({ where: { id }, include: { milestones: true, lines: { where: { inactive: false }, select: { qty: true, unitPrice: true, discount: true } } } });
  if (!c) throw new ContractError('Η σύμβαση δεν βρέθηκε', 404);
  if (!canTransition(c.status, action)) throw new ContractError('Η ενέργεια δεν επιτρέπεται σε αυτή την κατάσταση', 409);
  if (action === 'send') await assertOfferSite(c);
  if (action === 'activate') {
    if (!c.prjc) throw new ContractError('Συνδέστε πρώτα τη σύμβαση με έργο SoftOne (υπάρχον ή νέο) — εκεί γράφονται οι εργασίες και τα αρχεία', 409);
    if (!c.milestones.length) throw new ContractError('Ορίστε τουλάχιστον ένα milestone πριν από την ενεργοποίηση', 409);
  }
  const now = new Date();
  await prisma.contract.update({
    where: { id },
    data: {
      status: transitionTo(action),
      stage: stageAfter(action, c.stage, !!c.activatedAt),
      ...(action === 'accept' ? { acceptedAt: now } : {}),
      ...(action === 'activate' ? { activatedAt: now } : {}),
      ...(action === 'complete' ? { completedAt: now } : {}),
      ...(action === 'reopen' ? { completedAt: null } : {}),
    },
  });
  // Ιστορικό: κάθε αλλαγή κατάστασης, με το ποιος την έκανε· όσες αφορούν τον πελάτη τις βλέπει κι εκείνος.
  const name = by?.name ?? (await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }).then((u) => u?.name || u?.email || null).catch(() => null));
  const gross = totals(c.lines, c.vatRate).gross.toLocaleString('el-GR', { style: 'currency', currency: 'EUR' });
  const SUMMARY: Record<ContractAction, string> = {
    send: `Στάλθηκε η έκδοση ${c.revision} της προσφοράς · σύνολο ${gross}`,
    accept: by?.kind === 'CUSTOMER' ? `Αποδοχή της έκδοσης ${c.revision} από τον πελάτη · ${gross}` : `Καταγράφηκε αποδοχή της έκδοσης ${c.revision} · ${gross}`,
    activate: 'Ξεκίνησε το έργο', complete: 'Ολοκληρώθηκε', cancel: 'Ακυρώθηκε', reopen: 'Άνοιξε ξανά',
  };
  const TYPE: Record<ContractAction, string> = { send: 'SENT', accept: 'ACCEPTED', activate: 'ACTIVATED', complete: 'COMPLETED', cancel: 'CANCELLED', reopen: 'REOPENED' };
  await logContractEvent(id, { type: TYPE[action], actor: { kind: by?.kind ?? 'STAFF', id: userId, name }, summary: SUMMARY[action], customer: action !== 'reopen', revision: c.revision });
  if (action === 'activate') {
    await syncMilestoneTasks(id, userId);
    await syncPlanTasks(id, userId);
    await syncProjectBudget(id, userId).catch((e) => console.error('[contracts] budget', e));
  }
  if (action === 'cancel') await dropMilestoneTasks(id, c.milestones.map((m) => m.taskId).filter((x): x is string => !!x));
}

/** Αλλαγή κατάστασης ενός milestone (παραδόθηκε/εξοφλήθηκε) — ενημερώνει και το task. */
export async function setMilestoneStatus(id: string, milestoneId: string, status: 'PENDING' | 'DONE' | 'PAID') {
  const m = await prisma.contractMilestone.findFirst({ where: { id: milestoneId, contractId: id }, include: { contract: { select: { prjc: true } } } });
  if (!m) throw new ContractError('Το milestone δεν βρέθηκε', 404);
  const now = new Date();
  await prisma.contractMilestone.update({
    where: { id: m.id },
    data: { status, doneAt: status === 'PENDING' ? null : m.doneAt ?? now, paidAt: status === 'PAID' ? m.paidAt ?? now : null },
  });
  if (m.taskId && m.contract.prjc) {
    await updateTask(m.contract.prjc, m.taskId, { progress: status === 'PENDING' ? 0 : 100 }).catch((e) => {
      if (!(e instanceof TaskError)) throw e;
    });
  }
}

const MAX_PROOFS = 12;

/**
 * Απόδειξη παράδοσης milestone: περιγραφή του τι παραδόθηκε + φωτογραφίες (στα αρχεία του έργου, ή του
 * πελάτη αν δεν υπάρχει ακόμη έργο, φάκελος «Παραδόσεις»). Το milestone γίνεται «Παραδόθηκε» (αν δεν
 * είναι ήδη εξοφλημένο) και η εργασία του έργου 100%.
 */
export async function deliverMilestone(id: string, milestoneId: string, o: { note: string; files: File[]; user: { id: string; name: string | null; email: string } }) {
  const m = await prisma.contractMilestone.findFirst({
    where: { id: milestoneId, contractId: id },
    include: { contract: { select: { prjc: true, trdr: true, number: true, status: true } } },
  });
  if (!m) throw new ContractError('Το milestone δεν βρέθηκε', 404);
  if (!['ACCEPTED', 'ACTIVE', 'COMPLETED'].includes(m.contract.status)) throw new ContractError('Παράδοση καταγράφεται μετά την αποδοχή της προσφοράς', 409);
  const note = o.note.trim();
  if (!note) throw new ContractError('Γράψτε τι παραδόθηκε');
  if (m.proofFileIds.length + o.files.length > MAX_PROOFS) throw new ContractError(`Έως ${MAX_PROOFS} φωτογραφίες ανά παράδοση`);
  const owner = m.contract.prjc ? { type: 'PROJECT' as const, id: m.contract.prjc } : m.contract.trdr ? { type: 'TRADER' as const, id: m.contract.trdr } : null;
  if (o.files.length && !owner) throw new ContractError('Δεν υπάρχει έργο ή πελάτης SoftOne για να μπουν οι φωτογραφίες', 409);
  const ids: string[] = [];
  for (const f of o.files) {
    if (!f.type.startsWith('image/')) throw new ContractError(`Το «${f.name}» δεν είναι φωτογραφία`, 415);
    const file = await uploadEntityFile({
      ...owner!, buffer: Buffer.from(await f.arrayBuffer()), name: f.name, subfolder: 'Παραδόσεις',
      notes: `${contractRef(m.contract.number)} · ${m.title}`, user: o.user,
    });
    ids.push(file.id);
  }
  await setMilestoneStatus(id, m.id, m.status === 'PAID' ? 'PAID' : 'DONE');
  await prisma.contractMilestone.update({
    where: { id: m.id },
    data: { deliveryNote: note, deliveredById: o.user.id, proofFileIds: [...m.proofFileIds, ...ids] },
  });
  return { files: ids.length };
}

// ── Milestones → εργασίες έργου (ημερολόγιο + .ics στους επιλεγμένους υπαλλήλους) ─────────────────
const taskName = (ref: string, title: string, party: string | null) => `${party ? `${party} · ` : ''}${title} (${ref})`;

export async function syncMilestoneTasks(id: string, userId: string) {
  const c = await prisma.contract.findUnique({ where: { id }, include: { milestones: { include: { party: true } }, members: true } });
  if (!c?.prjc) return;
  const ref = contractRef(c.number);
  const employees = c.members.map((m) => ({ kind: 'EMPLOYEE' as const, ref: m.userId }));
  for (const m of c.milestones) {
    const parties = [
      ...employees,
      ...(m.party?.kind === 'SUPPLIER' && m.party.trdr ? [{ kind: 'SUPPLIER' as const, ref: String(m.party.trdr) }] : []),
      ...(m.party?.kind === 'PARTNER' && m.party.partnerId ? [{ kind: 'PARTNER' as const, ref: m.party.partnerId }] : []),
      ...(!m.party && c.trdr ? [{ kind: 'CUSTOMER' as const, ref: String(c.trdr) }] : []),
    ];
    const input = {
      name: taskName(ref, m.title, m.party?.name ?? null).slice(0, 200),
      description: [m.deliverables ? `Παραδοτέα: ${m.deliverables}` : null, m.amount ? `Πληρωμή ${m.party ? 'προς συνεργείο' : 'πελάτη'}: ${m.amount.toFixed(2)} €` : null, `Σύμβαση ${ref} · ${c.title}`].filter(Boolean).join('\n'),
      startDate: ds(m.dueDate),
      durationValue: 1, durationUnit: 'DAYS' as const,
      progress: (m.status === 'PENDING' ? 0 : 100) as 0 | 100,
      customerVisible: !m.party, inCalendar: !!m.dueDate,
      dependsOn: [], parties,
    };
    if (m.taskId) {
      try {
        // Η πρόοδος που έδωσε κάποιος στο Kanban μένει — εκτός αν το milestone παραδόθηκε.
        await updateTask(c.prjc, m.taskId, { ...input, progress: m.status === 'PENDING' ? undefined : 100 });
        continue;
      } catch (e) {
        if (!(e instanceof TaskError) || e.status !== 404) throw e; // σβήστηκε από το Kanban → νέο
      }
    }
    const t = await createTask(c.prjc, input, userId);
    await prisma.contractMilestone.update({ where: { id: m.id }, data: { taskId: t.id } });
  }
}

/**
 * Χρονοδιάγραμμα της προσφοράς → εργασίες του έργου (μία φορά ανά εργασία): οι ημερομηνίες βγαίνουν από
 * το Gantt (έναρξη σύμβασης + εξαρτήσεις), οι εξαρτήσεις μεταφέρονται, οι φωτογραφίες συνδέονται.
 */
export async function syncPlanTasks(id: string, userId: string) {
  const c = await prisma.contract.findUnique({ where: { id }, include: { tasks: { orderBy: { sortOrder: 'asc' } } } });
  if (!c?.prjc || !c.tasks.length) return;
  const start = ds(c.startDate) ?? new Date().toISOString().slice(0, 10);
  const sched = schedule(c.tasks.map((t) => ({ id: t.id, startDate: ds(t.startDate), durationValue: t.durationValue, durationUnit: t.durationUnit, dependsOn: t.dependsOn })), start);
  const projectId = new Map(c.tasks.filter((t) => t.projectTaskId).map((t) => [t.id, t.projectTaskId!]));
  const ref = contractRef(c.number);
  for (const tid of sched.order) {
    const t = c.tasks.find((x) => x.id === tid)!;
    if (t.projectTaskId) continue;
    const deps = t.dependsOn.map((d) => projectId.get(d)).filter((x): x is string => !!x);
    const row = sched.rows.get(t.id)!;
    const created = await createTask(c.prjc, {
      name: t.name.slice(0, 200), description: [t.description, `Σύμβαση ${ref} · ${c.title}`].filter(Boolean).join('\n'),
      // Με εξαρτήσεις χωρίς δική της ημερομηνία ακολουθεί τα προαπαιτούμενα (αν καθυστερήσουν, μετακινείται).
      startDate: t.startDate || !deps.length ? row.start : null,
      durationValue: t.durationValue, durationUnit: t.durationUnit === 'HOURS' ? 'HOURS' : 'DAYS', progress: 0,
      customerVisible: t.customerVisible, inCalendar: false, dependsOn: deps, parties: [],
    }, userId);
    projectId.set(t.id, created.id);
    await prisma.contractTask.update({ where: { id: t.id }, data: { projectTaskId: created.id } });
    if (t.photoFileIds.length) await prisma.projectTaskFile.createMany({ data: t.photoFileIds.map((fileId) => ({ taskId: created.id, fileId })), skipDuplicates: true });
  }
}

async function dropMilestoneTasks(id: string, taskIds: string[]) {
  if (!taskIds.length) return;
  const c = await prisma.contract.findUnique({ where: { id }, select: { prjc: true } });
  if (!c?.prjc) return;
  for (const t of taskIds) await deleteTask(c.prjc, t).catch(() => null);
  await prisma.contractMilestone.updateMany({ where: { taskId: { in: taskIds } }, data: { taskId: null } });
}

// ── Επιλογές ──────────────────────────────────────────────────────────────────────────────────
export type CrewOption = { kind: 'SUPPLIER' | 'PARTNER'; ref: string; name: string; sub: string | null; email: string | null; phone: string | null; afm: string | null; crew: boolean };

/**
 * Συνεργεία: προμηθευτές στην εμπορική κατηγορία «Οικοδομικών Εργασιών» (20.3: συνεργεία, τεχνίτες)
 * και οι Συνεργάτες της εφαρμογής. Με αναζήτηση ≥ 2 χαρακτήρων ψάχνει και σε όλους τους προμηθευτές.
 */
export async function crewOptions(q: string): Promise<CrewOption[]> {
  const s = q.trim();
  const classes = await prisma.traderClass.findMany({ where: { sohCode: { startsWith: '20.3' } }, select: { id: true, name: true } });
  const assigned = await prisma.traderClassAssignment.findMany({ where: { leafId: { in: classes.map((c) => c.id) } }, select: { trdr: true, leafId: true } });
  const className = new Map(classes.map((c) => [c.id, c.name]));
  const crewTrdr = new Map(assigned.map((a) => [a.trdr, className.get(a.leafId!) ?? null]));
  const textWhere = s.length >= 2 ? { OR: [{ name: { contains: s, mode: 'insensitive' as const } }, { code: { contains: s } }, { afm: { contains: s } }] } : {};
  const [crewSup, otherSup, partners] = await Promise.all([
    prisma.softoneTrader.findMany({ where: { trdr: { in: [...crewTrdr.keys()] }, isActive: true, ...textWhere }, select: { trdr: true, name: true, code: true, email: true, phone: true, afm: true, profession: true }, orderBy: { name: 'asc' }, take: 60 }),
    s.length >= 2
      ? prisma.softoneTrader.findMany({ where: { sodtype: 12, isActive: true, trdr: { notIn: [...crewTrdr.keys()] }, ...textWhere }, select: { trdr: true, name: true, code: true, email: true, phone: true, afm: true, profession: true }, orderBy: { name: 'asc' }, take: 15 })
      : [],
    prisma.partner.findMany({
      where: { isActive: true, ...(s.length >= 2 ? { OR: [{ name: { contains: s, mode: 'insensitive' } }, { specialty: { contains: s, mode: 'insensitive' } }] } : {}) },
      select: { id: true, name: true, specialty: true, email: true, mobile: true, phone: true, afm: true }, orderBy: { name: 'asc' }, take: 40,
    }),
  ]);
  return [
    ...crewSup.map((t) => ({ kind: 'SUPPLIER' as const, ref: String(t.trdr), name: t.name, sub: crewTrdr.get(t.trdr) ?? t.profession ?? t.code, email: t.email, phone: t.phone, afm: t.afm, crew: true })),
    ...partners.map((p) => ({ kind: 'PARTNER' as const, ref: p.id, name: p.name, sub: p.specialty, email: p.email, phone: p.mobile || p.phone, afm: p.afm, crew: true })),
    ...otherSup.map((t) => ({ kind: 'SUPPLIER' as const, ref: String(t.trdr), name: t.name, sub: t.profession ?? t.code, email: t.email, phone: t.phone, afm: t.afm, crew: false })),
  ];
}

export async function staffOptions() {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { OR: [{ key: null }, { key: { in: ['SUPER_ADMIN', 'ADMIN', 'EMPLOYEE'] } }] } },
    select: { id: true, name: true, email: true }, orderBy: { name: 'asc' },
  });
  return users.map((u) => ({ id: u.id, label: u.name || u.email, email: u.email }));
}

export async function searchCustomers(q: string) {
  const s = q.trim();
  if (s.length < 2) return [];
  const rows = await prisma.softoneTrader.findMany({
    where: { sodtype: 13, isActive: true, OR: [{ name: { contains: s, mode: 'insensitive' } }, { code: { contains: s } }, { afm: { contains: s } }] },
    select: { trdr: true, name: true, code: true, email: true, phone: true, city: true }, orderBy: { name: 'asc' }, take: 12,
  });
  return rows.map((t) => ({ trdr: t.trdr, name: t.name, code: t.code, email: t.email, phone: t.phone, city: t.city }));
}

/** Σύνδεση με υπάρχον έργο SoftOne (από τον καθρέφτη) — αντιγράφει και την τοποθεσία στο έργο. */
export async function linkProject(id: string, prjc: number, userId: string) {
  const [c, p] = await Promise.all([
    prisma.contract.findUnique({ where: { id } }),
    prisma.softoneProject.findUnique({ where: { prjc }, select: { prjc: true } }),
  ]);
  if (!c) throw new ContractError('Η σύμβαση δεν βρέθηκε', 404);
  if (!p) throw new ContractError('Το έργο δεν βρέθηκε στον καθρέφτη του SoftOne', 404);
  // Μέχρι την αποδοχή είμαστε σε σχεδιασμό: κανένα έργο SoftOne.
  if (c.stage === 'OFFER') throw new ContractError('Η προσφορά δεν έχει γίνει ακόμη αποδεκτή — το έργο SoftOne συνδέεται μετά την αποδοχή', 409);
  if (c.status === 'ACTIVE' && c.prjc && c.prjc !== prjc) throw new ContractError('Η σύμβαση είναι σε εξέλιξη σε άλλο έργο', 409);
  await prisma.contract.update({ where: { id }, data: { prjc } });
  // Προσφορά πελάτη από χαρτογράφηση: η κάτοψη αποκτά πλέον και έργο (εμφανίζεται και εκεί).
  await attachFloorPlanToProject(c.floorPlanId, prjc).catch((e) => console.error('[contracts] floor plan → project', e));
  if (c.siteLat != null && c.siteLng != null) {
    await saveProjectSite(prjc, {
      address: c.siteAddress, zip: c.siteZip, district: c.siteDistrict, city: c.siteCity, formatted: c.siteFormatted,
      lat: c.siteLat, lng: c.siteLng, source: (c.siteSource ?? 'geocode') as 'geocode', precision: (c.sitePrecision ?? null) as 'exact' | null,
    }, userId).catch((e) => console.error('[contracts] site copy', e));
  }
}

export async function projectChoices(q: string) {
  const s = q.trim();
  const rows = await prisma.softoneProject.findMany({
    where: { isActive: true, ...(s ? { OR: [{ name: { contains: s, mode: 'insensitive' } }, { code: { contains: s } }] } : {}) },
    select: { prjc: true, code: true, name: true }, orderBy: { code: 'desc' }, take: 20,
  });
  return rows;
}

/** Τιμή λιανικής και μονάδα (ετικέτα) ενός είδους/υπηρεσίας — για προσυμπλήρωση γραμμής. */
export async function itemDefaults(mtrl: number) {
  const it = await prisma.softoneItem.findUnique({ where: { mtrl }, select: { code: true, name: true, price: true, unit1: true, unitSell: true, isService: true } });
  if (!it) return null;
  const code = it.unitSell || it.unit1;
  const unit = code ? (await prisma.softoneLookup.findUnique({ where: { kind_code: { kind: 'MTRUNIT', code } }, select: { name: true } }))?.name ?? null : null;
  return { code: it.code, name: it.name, price: it.price ?? 0, unit, isService: it.isService };
}
