'use client';

// Φόρμα «Νέο έργο» / προσφορά / σύμβαση. Αριστερά τα βήματα (πελάτης → κάτοψη & χώροι → υλικά →
// περιγραφή → πληρωμές → συνεργεία), δεξιά μια σταθερή στήλη με πρόοδο, σύνολο, απόθεμα και αποθήκευση.
// Οι χώροι της κάτοψης παράγουν δικές τους γραμμές (`roomId`) που ξαναϋπολογίζονται όταν αλλάξει υλικό.
import { isNetworkKey, type NetworkLine } from '@/lib/floorplan/network';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  FiArrowDown, FiArrowUp, FiCheck, FiChevronDown, FiFileText, FiLayers, FiLoader, FiMapPin, FiMessageSquare, FiMoreVertical,
  FiAlertTriangle, FiCheckCircle, FiCopy, FiScissors, FiShuffle, FiPackage, FiPlus, FiSave, FiSquare, FiTool, FiTrash2, FiUsers, FiX, FiZap,
} from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { RegistrySearch, type RegistryPick } from '@/components/admin/registry-search';
import type { RoomMaterial } from '@/components/admin/floorplan/offer-panel';
import type { FloorPlanOwner } from '@/components/admin/floorplan/floor-plan-dialog';
import { cn } from '@/lib/utils';
import { dayEl,
  CONTRACT_KINDS, KIND_HINT, KIND_LABEL, allowsCrews, crewTotal, eur, lineNet, milestoneCoverage, round2, totals, type ContractKind,
} from '@/lib/contracts/core';
import { roomLines, roomNet } from '@/lib/contracts/room-lines';
import { activeLines, isActive, lineGroup, lineGroupLabel, optionGroups, roomGroup, type OptionChoices, type OptionKey } from '@/lib/contracts/options-core';
import type { FloorPlanItem } from '@/lib/floorplan/offer-core';
import type { PlanPin, PlanRoom } from '@/lib/floorplan/saved';
import { siteLine } from '@/lib/project-site-core';
import type { ContractView } from '@/lib/contracts/service';
import { isOfferScope, OFFER_SCOPES, scopeInclude, type OfferLine, type OfferLineMode, type OfferScope } from '@/lib/install-recipes-core';
import type { RecipeView } from '@/lib/install-recipes';
import { ProjectSiteDialog, type ProjectSiteValue } from '../project-site-dialog';
import { listRecipesAction } from '../../recipes/actions';
import { RecipeLinesDialog } from './recipe-lines-dialog';
import { ScopeSelector } from './editor/scope-selector';
import { customerTextAction, itemDefaultsAction, saveContractAction } from './actions';
import { CrewPicker, CustomerPicker, MicButton, type CrewOpt } from './editor/pickers';
import { RoomsSection } from './editor/rooms-section';
import { AreasSection, type EditorArea } from './editor/areas-section';
import { WorkPanel } from './editor/work-panel';
import { guessAreaKind } from '@/lib/contracts/areas-core';
import { PaymentsSection, type EditorMilestone, type PlanPreset } from './editor/payments-section';
import { StockBadge, StockCard, useStock } from './editor/stock';
import { BomSection } from './editor/bom';
import { ScheduleSection, newWork, type EditorTask, type TemplateOption } from './editor/schedule-section';
import { NoteButton, NotesProvider, NoteThread, RequestsPanel } from './editor/notes';
import { AiReviseDialog } from './editor/ai-revise';
import { applyRevision } from '@/lib/contracts/revise-core';
import type { NoteView } from '@/lib/contracts/notes';

// ── Τύποι κατάστασης φόρμας (ίδιο σχήμα με το contractInput του server) ─────────────────────────
type Line = { uid: string; kind: 'MATERIAL' | 'SERVICE'; mtrl: number | null; code: string | null; name: string; unit: string | null; qty: number; unitPrice: number; discount: number; notes: string | null; partyKey: string | null; crewFee: number | null; roomId: string | null;
  /** Η εργασία στην οποία ανήκει η γραμμή (`EditorTask.key`). */
  taskKey?: string | null;
  /** Εναλλακτικές (options-core): ομάδα «room:…»/«line:…» και επιλογή A/B. */
  optionGroup?: string | null; option?: OptionKey | null };
type Party = { key: string; kind: 'SUPPLIER' | 'PARTNER'; trdr: number | null; partnerId: string | null; name: string; email: string | null; phone: string | null; afm: string | null; specialty: string | null; scope: string | null };
type Staff = { id: string; label: string; email: string };
type State = {
  title: string; summary: string; customerText: string | null; kind: ContractKind; trdr: number | null; prospectId: number | null; customerName: string | null; customerEmail: string | null; customerPhone: string | null;
  site: ProjectSiteValue | null; startDate: string | null; endDate: string | null; validUntil: string | null; vatRate: number; terms: string | null;
  /** Τι περιλαμβάνει η προσφορά (σενάρια 1–4) — κόβει βοηθητικά υλικά ή/και εργασία από τις συνταγές. */
  offerScope: OfferScope;
  lines: Line[]; parties: Party[]; members: string[]; milestones: EditorMilestone[];
  /** Χώροι εφαρμογής — υπο-έργα με δικά τους υλικά και συνεργεία. */
  areas: EditorArea[];
  floorPlanId: string | null; floorPlanTitle: string | null; rooms: PlanRoom[]; pins: PlanPin[];
  tasks: EditorTask[];
  /** Επιλογή ανά ομάδα εναλλακτικών (λείπει = A). */
  optionChoices: OptionChoices;
};

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const blank = (): State => ({
  title: '', summary: '', customerText: null, kind: 'PRODUCT_INSTALL', trdr: null, prospectId: null, customerName: null, customerEmail: null, customerPhone: null,
  site: null, startDate: null, endDate: null, validUntil: null, vatRate: 24, terms: null, offerScope: 'FULL', lines: [], parties: [], members: [], milestones: [],
  floorPlanId: null, floorPlanTitle: null, rooms: [], pins: [], tasks: [], optionChoices: {}, areas: [],
});
function fromView(c: ContractView): State {
  return {
    title: c.title, summary: c.summary, customerText: c.customerText, kind: c.kind as ContractKind, trdr: c.trdr, prospectId: c.trdr ? null : c.prospectId, customerName: c.customerName, customerEmail: c.customerEmail, customerPhone: c.customerPhone,
    site: c.site, startDate: c.startDate, endDate: c.endDate, validUntil: c.validUntil, vatRate: c.vatRate, terms: c.terms,
    offerScope: isOfferScope(c.offerScope) ? c.offerScope : 'FULL',
    lines: c.lines.map(({ inactive: _i, ...l }) => ({ ...l, uid: l.id })), parties: c.parties, members: c.members.map((m) => m.id),
    milestones: c.milestones.map((m) => ({ ...m, uid: m.id })),
    floorPlanId: c.floorPlanId, floorPlanTitle: c.floorPlan?.title ?? null, rooms: c.floorPlan?.rooms ?? [], pins: c.floorPlan?.pins ?? [],
    tasks: c.tasks, optionChoices: c.optionChoices, areas: c.areas,
  };
}
const toPayload = ({ floorPlanTitle: _t, pins: _pins, rooms, ...s }: State) => ({
  ...s,
  roomMaterials: s.floorPlanId ? rooms.map((r) => ({ roomId: r.id, material: r.material, materialB: r.material ? r.materialB ?? null : null })) : undefined,
  lines: s.lines.map(({ uid: _u, ...l }) => l),
  areas: s.areas,
  milestones: s.milestones.map(({ uid: _u, ...m }) => m),
  tasks: s.tasks.map(({ projectTaskId: _p, ...t }) => t),
});

const ITEM = 'cursor-pointer gap-2 text-(length:--fs-12)';
const field = 'h-8 text-(length:--fs-12)';
const lbl = 'text-(length:--fs-12) font-medium text-foreground';
const numVal = (v: string) => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const m2 = (n: number) => `${n.toLocaleString('el-GR', { maximumFractionDigits: 1 })} m²`;
const textarea = 'w-full field-sizing-content min-h-[4.5rem] max-h-56 resize-y rounded-md border border-input bg-transparent px-2.5 py-1.5 text-(length:--fs-12) leading-relaxed outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70';

/** Αριθμητικό πεδίο που κρατά το κείμενο όσο γράφεις («1,», «0.5») — δέχεται κόμμα ή τελεία. */
function NumInput({ value, onValue, nullable = false, ...rest }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange'> & { value: number | null; onValue: (n: number | null) => void; nullable?: boolean }) {
  const show = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));
  const [text, setText] = React.useState(() => show(value));
  // Νέα τιμή απ' έξω → ενημέρωση κειμένου (adjust-state-while-rendering)
  const [prevValue, setPrevValue] = React.useState(value);
  if (!Object.is(value, prevValue)) {
    setPrevValue(value);
    const cur = text.trim() === '' ? null : numVal(text);
    if (cur !== value && !(cur == null && value === 0 && !nullable)) setText(show(value));
  }
  return (
    <Input {...rest} inputMode="decimal" value={text}
      onChange={(e) => { const t = e.target.value; setText(t); onValue(t.trim() === '' ? (nullable ? null : 0) : numVal(t)); }}
      onBlur={() => setText(show(value))} />
  );
}

/** Ενότητα-βήμα: ήρεμη κάρτα με αριθμό (✓ όταν ολοκληρωθεί), τίτλο, μία γραμμή βοήθειας και ενέργειες. */
function Section({ id, n, done, title, hint, actions, children, optional, collapsible, badge, open }: {
  id: string; n: number | null; done?: boolean; title: string; hint?: string; actions?: React.ReactNode; children: React.ReactNode; optional?: boolean;
  /** Accordion: κλειστή ενότητα με κεφαλίδα (τίτλος + σήμα) που ανοίγει με κλικ. */
  collapsible?: boolean; badge?: React.ReactNode;
  /** Ανοίγει μόνη της όταν γίνει το ενεργό βήμα (ο χρήστης μπορεί να την ξανακλείσει). */
  open?: boolean;
}) {
  // Σύνδεσμος προς την ενότητα (#c-requests από τα εισερχόμενα, βήματα αριστερά): ανοίγει μόνη της.
  const det = React.useRef<HTMLDetailsElement>(null);
  React.useEffect(() => {
    if (!collapsible) return;
    const sync = () => { if (window.location.hash === `#${id}` && det.current) det.current.open = true; };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [collapsible, id]);
  React.useEffect(() => { if (collapsible && open && det.current) det.current.open = true; }, [collapsible, open]);
  if (collapsible) return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-20 rounded-xl border border-border bg-card shadow-xs">
      <details ref={det} className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
          <FiChevronDown className="size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-open:rotate-0" aria-hidden />
          {n != null && (
            <span className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full text-(length:--fs-11) font-semibold tabular-nums',
              done ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground')} aria-label={done ? 'Ολοκληρώθηκε' : `Βήμα ${n}`}>
              {done ? <FiCheck className="size-3.5" aria-hidden /> : n}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span id={`${id}-h`} role="heading" aria-level={2} className="flex flex-wrap items-center gap-x-2 text-(length:--fs-14) font-semibold">
              {title}{optional && <span className="text-(length:--fs-11) font-normal text-muted-foreground">προαιρετικό</span>}{badge}
            </span>
            {hint && <span className="block truncate text-(length:--fs-12) text-muted-foreground group-open:hidden">{hint}</span>}
          </span>
        </summary>
        <div className="border-t border-border px-4 pb-3 pt-2.5">
          {hint && <p className="mb-2 text-(length:--fs-12) text-muted-foreground">{hint}</p>}
          {actions && <div className="mb-2 flex justify-end">{actions}</div>}
          {children}
        </div>
      </details>
    </section>
  );
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-20 rounded-xl border border-border bg-card shadow-xs">
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 px-4 pb-2 pt-3">
        <div className="flex min-w-0 items-start gap-3">
          {n != null && (
            <span className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full text-(length:--fs-11) font-semibold tabular-nums',
              done ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground')} aria-label={done ? 'Ολοκληρώθηκε' : `Βήμα ${n}`}>
              {done ? <FiCheck className="size-3.5" aria-hidden /> : n}
            </span>
          )}
          <div className="min-w-0">
            <h2 id={`${id}-h`} className="text-(length:--fs-14) font-semibold leading-6 text-foreground">
              {title}{optional && <span className="ml-2 align-middle text-(length:--fs-11) font-normal text-muted-foreground">προαιρετικό</span>}
            </h2>
            {hint && <p className="text-(length:--fs-12) leading-snug text-muted-foreground">{hint}</p>}
          </div>
        </div>
        {actions}
      </header>
      <div className="px-4 pb-3">{children}</div>
    </section>
  );
}

function RowMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted" aria-label={label}>
        <FiMoreVertical className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Editor ───────────────────────────────────────────────────────────────────────────────────────
export function ContractEditor({ initial, staff, readOnly = false, customer = null, templates = [], today, notes = [], rfpPanel = null }: {
  initial: ContractView | null; staff: Staff[]; readOnly?: boolean;
  /** Templates εργασιών για το χρονοδιάγραμμα. */
  templates?: TemplateOption[];
  /** Σημερινή ημερομηνία (Αθήνα) από τον server. */
  today: string;
  /** Σημειώσεις / ειδικές οδηγίες της προσφοράς (όλες — βλέπουμε πάντα όλες). */
  notes?: NoteView[];
  /** Νέα προσφορά από το μενού του πελάτη ή του δυνητικού πελάτη: ο πελάτης ήδη επιλεγμένος. */
  customer?: { trdr: number | null; prospectId: number | null; name: string; email: string | null; phone: string | null } | null;
  /** Τα αιτήματα προσφοράς συνεργείων (server component) — μπαίνουν στο βήμα του χρονοδιαγράμματος. */
  rfpPanel?: React.ReactNode;
}) {
  const router = useRouter();
  const [s, setS] = React.useState<State>(() => (initial ? fromView(initial)
    : customer ? { ...blank(), trdr: customer.trdr, prospectId: customer.prospectId, customerName: customer.name, customerEmail: customer.email, customerPhone: customer.phone }
    : blank()));
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [siteOpen, setSiteOpen] = React.useState(false);
  const [adding, setAdding] = React.useState<'product' | 'service' | null>(null);
  /** Γραμμή για την οποία αναζητείται εναλλακτικό είδος (Β) στον κατάλογο. */
  const [altFor, setAltFor] = React.useState<string | null>(null);
  const [fromRecipe, setFromRecipe] = React.useState(false);
  const [openNotes, setOpenNotes] = React.useState<Set<string>>(new Set());
  const [writing, setWriting] = React.useState(false);
  // Τιμολόγηση χώρων (συνταγές): περιθώριο % και μορφή γραμμών — ισχύουν στον επόμενο υπολογισμό.
  const [markupPct, setMarkupPct] = React.useState(0);
  const [lineMode, setLineMode] = React.useState<OfferLineMode>('detailed');
  const [recalcing, setRecalcing] = React.useState(false);

  // Μετά από ενέργεια (π.χ. σύνδεση με έργο) ο server στέλνει νέα δεδομένα· τα παίρνουμε μόνο αν δεν
  // υπάρχουν μη αποθηκευμένες αλλαγές του χρήστη. (adjust-state-while-rendering)
  const [applied, setApplied] = React.useState(initial);
  if (initial && initial !== applied) {
    setApplied(initial);
    if (!dirty) setS(fromView(initial));
  }
  React.useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const up = (patch: Partial<State> | ((p: State) => Partial<State>)) => { setS((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) })); setDirty(true); };
  const setLine = (u: string, patch: Partial<Line>) => up((p) => ({ lines: p.lines.map((l) => (l.uid === u ? { ...l, ...patch } : l)) }));
  const setParty = (k: string, patch: Partial<Party>) => up((p) => ({ parties: p.parties.map((x) => (x.key === k ? { ...x, ...patch } : x)) }));
  const setMs = (u: string, patch: Partial<EditorMilestone>) => up((p) => ({ milestones: p.milestones.map((m) => (m.uid === u ? { ...m, ...patch } : m)) }));
  const move = <T,>(arr: T[], i: number, d: number) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };

  const crews = allowsCrews(s.kind);
  // Μόνο η επιλεγμένη επιλογή κάθε ομάδας εναλλακτικών μετράει σε σύνολα, αμοιβές, απόθεμα, BOM.
  const active = React.useMemo(() => activeLines(s.lines, s.optionChoices), [s.lines, s.optionChoices]);
  const optGroups = optionGroups(s.lines, s.optionChoices);
  const t = totals(active, s.vatRate);
  const feeOf = (key: string) => crewTotal(active.map((l) => ({ ...l, partyId: l.partyKey })), key);
  const customerMs = milestoneCoverage(s.milestones.filter((m) => !m.partyKey).map((m) => m.amount), t.gross);
  const stock = useStock(active);
  const [matTab, setMatTab] = React.useState<'bom' | 'stock'>('bom');
  const toOrder = stock.needs.filter((n) => n.status === 'short' || n.status === 'none').length;
  const [reviseOpen, setReviseOpen] = React.useState(false);
  const bomLines = React.useMemo(() => active.map((l) => ({ ...l, partyId: l.partyKey ?? null })), [active]);

  // ── Συνταγές & τιμές ειδών για τις γραμμές των χώρων (φορτώνονται μία φορά, όταν χρειαστούν) ──
  const [recipes, setRecipes] = React.useState<RecipeView[] | null>(null);
  const [recipesError, setRecipesError] = React.useState<string | null>(null);
  const recipesP = React.useRef<Promise<RecipeView[]> | null>(null);
  const loadRecipes = React.useCallback(() => {
    recipesP.current ??= listRecipesAction().then((r) => {
      if (!r.ok) { setRecipesError(r.message); return []; }
      setRecipes(r.data);
      return r.data;
    }).catch(() => { setRecipesError('Οι συνταγές δεν φορτώθηκαν — μόνο είδη από το μητρώο.'); return []; });
    return recipesP.current;
  }, []);
  React.useEffect(() => { if (s.rooms.length && !readOnly) void loadRecipes(); }, [s.rooms.length, readOnly, loadRecipes]);
  const items = React.useRef(new Map<number, FloorPlanItem>());

  /** Γραμμές για τους χώρους `ids` (ή όλους) — οι υπόλοιπες γραμμές μένουν ως έχουν. Σειρά: χώροι, μετά τα άλλα. */
  const recalcRooms = async (rooms: PlanRoom[], ids: Set<string> | null, opts: { markupPct: number; mode: OfferLineMode; scope: OfferScope } = { markupPct, mode: lineMode, scope: s.offerScope }) => {
    setRecalcing(true);
    try {
    const target = rooms.filter((r) => r.material && (!ids || ids.has(r.id)));
    const mats = target.flatMap((r) => [r.material, r.materialB].filter((m): m is RoomMaterial => !!m));
    const list = mats.some((m) => m.type === 'recipe') ? await loadRecipes() : [];
    for (const m of mats) {
      if (m.type !== 'item' || items.current.has(m.mtrl)) continue;
      const it = await itemDefaultsAction(m.mtrl).catch(() => null);
      if (it) items.current.set(m.mtrl, { mtrl: m.mtrl, code: it.code, name: it.name, price: it.price });
    }
    const recipeMap = new Map(list.map((x) => [x.id, x]));
    const fresh = new Map<string, Line[]>();
    const missing: string[] = [];
    for (const r of rooms) {
      if (ids && !ids.has(r.id)) continue;
      const base = { room: r, recipes: recipeMap, items: items.current, markupPct: opts.markupPct, mode: opts.mode, scope: opts.scope };
      const out = roomLines({ ...base, material: r.material });
      // Εναλλακτικό υλικό (Β): δεύτερο σετ γραμμών του χώρου — ο πελάτης διαλέγει A ή Β.
      const outB = r.material && r.materialB ? roomLines({ ...base, material: r.materialB }) : null;
      // Αν δεν βρέθηκε η συνταγή/είδος (π.χ. προσωρινή αποτυχία φόρτωσης συνταγών), ΜΗΝ αντικαθιστάς
      // τις υπάρχουσες γραμμές του χώρου με κενό — κράτα τες και προειδοποίησε. Αλλιώς ο (αυτόματος)
      // επανυπολογισμός θα μηδένιζε ολόκληρη την προσφορά σε κάθε παροδικό σφάλμα.
      if (out.missing || outB?.missing) { missing.push(r.name); continue; }
      const g = outB ? roomGroup(r.id) : null;
      const mk = (ls: typeof out.lines, option: OptionKey | null): Line[] => ls.map((l) => ({ ...l, uid: uid(), discount: 0, partyKey: null, crewFee: null, optionGroup: option ? g : null, option }));
      fresh.set(r.id, [...mk(out.lines, outB ? 'A' : null), ...(outB ? mk(outB.lines, 'B') : [])]);
    }
    up((p) => {
      const keep = new Set(rooms.map((r) => r.id));
      const byRoom = (id: string) => fresh.get(id) ?? p.lines.filter((l) => l.roomId === id);
      return { lines: [...rooms.flatMap((r) => byRoom(r.id)), ...p.lines.filter((l) => !l.roomId || !keep.has(l.roomId))] };
    });
    if (missing.length) toast.error(`Δεν βρέθηκε υλικό/συνταγή για: ${missing.join(', ')} — οι γραμμές τους διατηρήθηκαν ως είχαν.`);
    } finally { setRecalcing(false); }
  };
  // Αυτόματος (debounced) επανυπολογισμός όλων των χώρων όταν αλλάζει περιθώριο ή μορφή γραμμών —
  // αντικαθιστά το χειροκίνητο κουμπί «Επανυπολογισμός». Τα υλικά ανά χώρο ξαναϋπολογίζονται ήδη αμέσως.
  const recalcT = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (recalcT.current) clearTimeout(recalcT.current); }, []);
  const scheduleRecalc = (next: { markupPct: number; mode: OfferLineMode; scope: OfferScope }) => {
    if (readOnly) return;
    if (recalcT.current) clearTimeout(recalcT.current);
    const rooms = s.rooms;
    recalcT.current = setTimeout(() => { void recalcRooms(rooms, null, next); }, 500);
  };
  const setRoomMaterial = (roomId: string, m: RoomMaterial | null) => {
    // Χωρίς κύριο υλικό δεν υπάρχει ούτε εναλλακτικό.
    const rooms = s.rooms.map((r) => (r.id === roomId ? { ...r, material: m, materialB: m ? r.materialB : null } : r));
    up({ rooms });
    void recalcRooms(rooms, new Set([roomId]));
  };
  const setRoomMaterialB = (roomId: string, m: RoomMaterial | null) => {
    const rooms = s.rooms.map((r) => (r.id === roomId ? { ...r, materialB: m } : r));
    up({ rooms });
    void recalcRooms(rooms, new Set([roomId]));
  };
  /** Αλλαγή σεναρίου: οι γραμμές των χώρων ξαναβγαίνουν αμέσως και ο τύπος ακολουθεί (με/χωρίς τοποθέτηση). */
  const setScope = (scope: OfferScope) => {
    const labor = scopeInclude(scope).labor;
    // Ο τύπος δεν αλλάζει όσο υπάρχουν συνεργεία: θα έσπαγε τον έλεγχο «Μόνο προϊόν δεν έχει συνεργεία».
    const kind: ContractKind = s.parties.length ? s.kind : labor ? (s.kind === 'PRODUCT' ? 'PRODUCT_INSTALL' : s.kind) : 'PRODUCT';
    up({ offerScope: scope, kind });
    void recalcRooms(s.rooms, null, { markupPct, mode: lineMode, scope });
  };
  /** Σύγκριση: σε τι βγαίνουν οι χώροι με καθένα από τα 4 σενάρια (μόνο υπολογισμός — τίποτα δεν αλλάζει). */
  const scopeTotals = React.useMemo(() => {
    // Μόνο οι χώροι με συνταγή αλλάζουν με το σενάριο. Όσοι έχουν σκέτο είδος μετρούν παντού το ίδιο,
    // οπότε μπαίνουν από τις τρέχουσες γραμμές τους — έτσι δεν χρειάζονται οι τιμές ειδών εδώ.
    const withRecipe = s.rooms.flatMap((r) => (r.material?.type === 'recipe' ? [{ room: r, material: r.material }] : []));
    if (!recipes || !withRecipe.length) return null;
    const recipeMap = new Map(recipes.map((x) => [x.id, x]));
    const shown = s.lines.filter((l) => l.option !== 'B');
    const fixed = s.rooms.reduce((t, r) => t + (r.material?.type === 'item' ? roomNet(shown, r.id) : 0), 0);
    const noItems = new Map<number, FloorPlanItem>();
    const out = {} as Record<OfferScope, number>;
    for (const scope of OFFER_SCOPES) {
      const net = withRecipe.reduce((t, { room, material }) => {
        const { lines } = roomLines({ room, material, recipes: recipeMap, items: noItems, markupPct, mode: lineMode, scope });
        return t + lines.reduce((x, l) => x + l.qty * l.unitPrice, 0);
      }, fixed);
      out[scope] = Math.round(net * 100) / 100;
    }
    return out;
  }, [recipes, s.rooms, s.lines, markupPct, lineMode]);

  const choose = (group: string, o: OptionKey) => up((p) => ({ optionChoices: { ...p.optionChoices, [group]: o } }));
  /** Εναλλακτική (Β) μιας γραμμής: από τον κατάλογο (`pick`) ή αντίγραφο για να αλλαχτεί. */
  const addAlternative = async (u: string, pick: RegistryPick | null) => {
    const src = s.lines.find((l) => l.uid === u);
    if (!src) return;
    const g = lineGroup(src.uid);
    const b: Line = { ...src, uid: uid(), optionGroup: g, option: 'B', ...(pick ? { mtrl: pick.id, code: pick.code, name: pick.name } : { name: `${src.name} (εναλλακτική)` }) };
    up((p) => {
      const i = p.lines.findIndex((l) => l.uid === u);
      const lines = p.lines.map((l) => (l.uid === u ? { ...l, optionGroup: g, option: 'A' as const } : l));
      lines.splice(i + 1, 0, b);
      return { lines };
    });
    setAltFor(null);
    if (pick) {
      const item = await itemDefaultsAction(pick.id).catch(() => null);
      if (item) setLine(b.uid, { unit: item.unit ?? src.unit, unitPrice: item.price ?? 0 });
    }
  };
  /** Κρατά μόνο τη μία επιλογή μιας ομάδας γραμμής (οι γραμμές του χώρου αλλάζουν από τον χώρο). */
  const keepOnly = (l: Line) => up((p) => ({
    lines: p.lines.filter((x) => x.optionGroup !== l.optionGroup || x.option === l.option).map((x) => (x.optionGroup === l.optionGroup ? { ...x, optionGroup: null, option: null } : x)),
  }));
  const applyToEmpty = (m: RoomMaterial) => {
    const ids = new Set(s.rooms.filter((r) => !r.material).map((r) => r.id));
    const rooms = s.rooms.map((r) => (ids.has(r.id) ? { ...r, material: m } : r));
    up({ rooms });
    void recalcRooms(rooms, ids);
    toast.success(`Το ίδιο υλικό σε ${ids.size} χώρ${ids.size === 1 ? 'ο' : 'ους'}`);
  };
  const applyPlan = (r: { floorPlanId: string; title: string; rooms: PlanRoom[]; pins: PlanPin[]; network: NetworkLine[] }) => {
    up((p) => {
      // Ηλεκτρολογικά & δίκτυο: οι γραμμές «net:…» αντικαθίστανται, αλλά κρατούν τιμή/έκπτωση/συνεργείο που είχε βάλει ο χρήστης.
      const prev = new Map(p.lines.filter((l) => isNetworkKey(l.roomId)).map((l) => [l.roomId, l]));
      const net: Line[] = r.network.map((n) => {
        const o = prev.get(n.key);
        return { uid: o?.uid ?? uid(), kind: n.kind, mtrl: o?.mtrl ?? null, code: o?.code ?? null, name: o?.name || n.name, unit: n.unit, qty: n.qty, unitPrice: o?.unitPrice ?? 0, discount: o?.discount ?? 0, notes: n.notes, partyKey: o?.partyKey ?? null, crewFee: o?.crewFee ?? null, roomId: n.key };
      });
      const kept = p.lines.filter((l) => !isNetworkKey(l.roomId) && (!l.roomId || r.rooms.some((x) => x.id === l.roomId)));
      // Κάθε χώρος της κάτοψης γίνεται χώρος εφαρμογής, με τα τετραγωνικά της — όσοι λείπουν.
      const fresh = r.rooms
        .filter((room) => !p.areas.some((a) => a.roomId === room.id))
        .map((room) => ({ key: `new-${uid()}`, name: room.name, kind: guessAreaKind(room.name), floorM2: room.floorM2, wallsM2: room.wallsM2, roomId: room.id }));
      const areas = [...p.areas.map((a) => {
        const room = a.roomId ? r.rooms.find((x) => x.id === a.roomId) : null;
        // Χώρος που ήρθε από παλιά προσφορά είναι ανώνυμος: παίρνει τώρα όνομα ΚΑΙ είδος από την κάτοψη.
        if (!room) return a;
        return { ...a, name: a.name || room.name, kind: a.name ? a.kind : guessAreaKind(room.name), floorM2: room.floorM2, wallsM2: room.wallsM2 };
      }), ...fresh];
      return { floorPlanId: r.floorPlanId, floorPlanTitle: r.title, rooms: r.rooms, pins: r.pins, lines: [...kept, ...net], areas };
    });
    if (r.network.some((n) => n.kind === 'MATERIAL')) toast.message('Οι γραμμές ηλεκτρολογικών/δικτύου μπήκαν χωρίς τιμή — συμπλήρωσε τιμές ή διάλεξε είδος από το μητρώο.');
    void recalcRooms(r.rooms, null);
  };
  const unlinkPlan = () => {
    // Και οι χώροι ξεχνούν την κάτοψη: αλλιώς μια νέα κάτοψη θα έφτιαχνε δεύτερο χώρο για το ίδιο δωμάτιο.
    up((p) => ({
      floorPlanId: null, floorPlanTitle: null, rooms: [], pins: [],
      lines: p.lines.map((l) => ({ ...l, roomId: null })),
      areas: p.areas.map((a) => ({ ...a, roomId: null })),
    }));
    toast.message('Η κάτοψη αποσυνδέθηκε — οι γραμμές των χώρων έμειναν ως απλές γραμμές.');
  };

  // ── Χώροι εφαρμογής και εργασίες ────────────────────────────────────────────────────────────
  // Ο χώρος είναι υπο-έργο, η εργασία η απομονωμένη δουλειά μέσα του. Όταν μια εργασία είναι
  // ανοιχτή, το βήμα 2 δείχνει ΜΟΝΟ αυτήν (βήμα 3) — ένα πράγμα τη φορά, χωρίς δεύτερο scroller.
  const [openWork, setOpenWork] = React.useState<string | null>(null);
  /** Η ενότητα της κάτοψης φαίνεται μόνο όταν υπάρχει κάτοψη ή όταν ο χρήστης τη ζητήσει. */
  const [showPlan, setShowPlan] = React.useState(false);
  const addArea = () => {
    const key = `new-${uid()}`;
    up((p) => ({ areas: [...p.areas, { key, name: '', kind: 'INDOOR' as const, floorM2: 0, wallsM2: 0, roomId: null }] }));
  };
  const patchArea = (key: string, patch: Partial<EditorArea>) => up((p) => ({ areas: p.areas.map((a) => (a.key === key ? { ...a, ...patch } : a)) }));
  const removeArea = (key: string) => up((p) => ({
    areas: p.areas.filter((a) => a.key !== key),
    // Οι εργασίες του δεν σβήνουν: μένουν «χωρίς χώρο» ώστε να μη χαθούν γραμμές και αναθέσεις.
    tasks: p.tasks.map((t) => (t.areaKey === key ? { ...t, areaKey: null } : t)),
  }));
  const addWork = (areaKey: string) => {
    const key = `new-${uid()}`;
    up((p) => ({ tasks: [...p.tasks, newWork(key, { areaKey, weatherDependent: p.areas.find((a) => a.key === areaKey)?.kind !== 'INDOOR' })] }));
    setOpenWork(key);
  };
  const removeWork = (key: string) => {
    const w = s.tasks.find((t) => t.key === key);
    // Εργασία που υπάρχει ήδη στη βάση μπορεί να έχει σταλμένο αίτημα σε συνεργείο.
    const saved = !key.startsWith('new-') && !key.startsWith('pin-');
    if (saved && !window.confirm(`Να αφαιρεθεί η εργασία «${w?.name || 'χωρίς όνομα'}»; Τυχόν αίτημα προς συνεργείο για αυτήν ακυρώνεται. Οι γραμμές της μένουν στον χώρο.`)) return;
    up((p) => ({
      tasks: p.tasks.filter((t) => t.key !== key).map((t) => ({ ...t, dependsOn: t.dependsOn.filter((d) => d !== key) })),
      lines: p.lines.map((l) => (l.taskKey === key ? { ...l, taskKey: null } : l)),
    }));
    if (openWork === key) setOpenWork(null);
  };
  const patchWork = (key: string, patch: Partial<EditorTask>) => up((p) => ({ tasks: p.tasks.map((t) => (t.key === key ? { ...t, ...patch } : t)) }));

  const addItem = async (pick: RegistryPick, kind: 'MATERIAL' | 'SERVICE') => {
    const line: Line = { uid: uid(), kind, mtrl: pick.id, code: pick.code, name: pick.name, unit: null, qty: 1, unitPrice: 0, discount: 0, notes: null, partyKey: null, crewFee: null, roomId: null, taskKey: openWork };
    up((p) => ({ lines: [...p.lines, line] }));
    setAdding(null);
    const item = await itemDefaultsAction(pick.id).catch(() => null);
    if (item) setLine(line.uid, { unit: item.unit, unitPrice: item.price ?? 0 });
  };
  const addFromRecipe = (lines: OfferLine[], recipeName: string, recipeId: string) => {
    up((p) => ({
      lines: [...p.lines, ...lines.map((l) => ({ ...l, uid: uid(), discount: 0, partyKey: null, crewFee: null, roomId: null, taskKey: openWork }))],
      // Η εργασία κρατά ποια συνταγή τη γέννησε: από εκεί βγαίνουν οι έλεγχοι και η αναζήτηση.
      tasks: openWork ? p.tasks.map((t) => (t.key === openWork && !t.material ? { ...t, material: { type: 'recipe' as const, recipeId, label: recipeName } } : t)) : p.tasks,
    }));
    toast.success(`Προστέθηκαν ${lines.length} γραμμές από «${recipeName}» — πατήστε «Αποθήκευση»`);
  };
  const addFree = (kind: 'MATERIAL' | 'SERVICE') => up((p) => ({ lines: [...p.lines, { uid: uid(), kind, mtrl: null, code: null, name: '', unit: kind === 'SERVICE' ? 'm²' : 'τεμ.', qty: 1, unitPrice: 0, discount: 0, notes: null, partyKey: null, crewFee: null, roomId: null, taskKey: openWork }] }));
  const addParty = (o: CrewOpt) => up((p) => ({
    parties: [...p.parties, { key: `new-${uid()}`, kind: o.kind, trdr: o.kind === 'SUPPLIER' ? Number(o.ref) : null, partnerId: o.kind === 'PARTNER' ? o.ref : null, name: o.name, email: o.email, phone: o.phone, afm: o.afm, specialty: o.sub, scope: null }],
  }));
  const removeParty = (k: string) => up((p) => ({
    parties: p.parties.filter((x) => x.key !== k),
    lines: p.lines.map((l) => (l.partyKey === k ? { ...l, partyKey: null, crewFee: null } : l)),
    milestones: p.milestones.filter((m) => m.partyKey !== k),
  }));
  const addMilestone = (partyKey: string | null) => up((p) => ({ milestones: [...p.milestones, { uid: uid(), id: null, partyKey, title: '', deliverables: null, dueDate: null, amount: 0, status: 'PENDING' }] }));
  /** Πρόγραμμα πληρωμών σε ποσοστά (π.χ. 30/40/30) για τον πελάτη ή ένα συνεργείο. */
  const splitPlan = (partyKey: string | null, total: number, preset: PlanPreset) => {
    let left = total;
    const ms: EditorMilestone[] = preset.steps.map(([title, share], i) => {
      const amount = i === preset.steps.length - 1 ? round2(left) : round2(total * share);
      left -= amount;
      return { uid: uid(), id: null, partyKey, title, deliverables: null, dueDate: null, amount, status: 'PENDING' };
    });
    up((p) => ({ milestones: [...p.milestones.filter((m) => m.partyKey !== partyKey), ...ms] }));
  };

  // ── Περιγραφή για τον πελάτη (AI) ──
  const roomName = new Map(s.rooms.map((r) => [r.id, r.name]));
  const writeCustomerText = async () => {
    setWriting(true);
    try {
      const res = await customerTextAction({
        contractId: initial?.id ?? null, title: s.title, kindLabel: KIND_LABEL[s.kind], customerName: s.customerName,
        site: s.site ? siteLine(s.site) : null, startDate: s.startDate, endDate: s.endDate, summary: s.summary,
        rooms: s.rooms.map((r) => ({ name: r.name, floorM2: r.floorM2, wallsM2: r.wallsM2, material: r.material?.label ?? null })),
        lines: s.lines.filter((l) => l.name.trim()).map((l) => ({ kind: l.kind, name: l.name, qty: l.qty, unit: l.unit, room: l.roomId ? roomName.get(l.roomId) ?? null : null })),
        milestones: s.milestones.filter((m) => !m.partyKey && m.title.trim()).map((m) => m.title),
      });
      if (!res.ok) { toast.error(res.message); return; }
      up({ customerText: res.data.text });
      toast.success('Το κείμενο για τον πελάτη γράφτηκε — διαβάστε το και διορθώστε ό,τι θέλετε.');
    } finally {
      setWriting(false);
    }
  };
  const insertRooms = () => {
    const list = s.rooms.map((r) => `• ${r.name}: ${m2(r.floorM2)}${r.wallsM2 > 0 ? ` + τοίχοι ${m2(r.wallsM2)}` : ''}${r.material ? ` — ${r.material.label}` : ''}`).join('\n');
    const block = `Χώροι από την κάτοψη (${s.rooms.length}, σύνολο δαπέδου ${m2(s.rooms.reduce((a, r) => a + r.floorM2, 0))}):\n${list}`;
    up((p) => ({ summary: p.summary.trim() ? `${p.summary.trimEnd()}\n\n${block}` : block }));
  };

  const save = async () => {
    setSaving(true);
    try {
      // Server Action: αποθήκευση + revalidate στον server — χωρίς fetch/router.refresh.
      const res = await saveContractAction(initial?.id ?? null, toPayload(s));
      if (!res.ok) { toast.error(res.message); return; }
      if (initial && res.data.contract) setS(fromView(res.data.contract));
      setDirty(false);
      toast.success(initial ? 'Αποθηκεύτηκε' : 'Το έργο δημιουργήθηκε — συνέχισε με τα έγγραφα');
      if (!initial) router.push(`/admin/projects/contracts/${res.data.id}`);
    } finally {
      setSaving(false);
    }
  };

  const ro = readOnly;
  const owner: FloorPlanOwner | null = initial?.prjc ? { prjc: initial.prjc } : s.trdr ? { trdr: s.trdr } : s.prospectId ? { prospect: s.prospectId } : null;

  // Τοποθεσία: σημείο στον χάρτη, ή ό,τι έγραψε ο πελάτης / του συνδεδεμένου έργου. Χωρίς αυτήν η προσφορά δεν στέλνεται.
  const siteFallback = initial?.siteLabel ?? null;
  const hasSite = !!s.site || !!siteFallback;

  // ── Πρόοδος (δεξιά στήλη) ──
  const steps = [
    { id: 'c-basics', label: 'Έργο & πελάτης', done: !!s.title.trim() && !!(s.trdr || s.prospectId || s.customerName) && hasSite },
    { id: 'c-rooms', label: 'Χώροι & εργασίες', done: s.areas.length > 0 && s.lines.length > 0 },
    { id: 'c-text', label: 'Περιγραφή για τον πελάτη', done: !!(s.customerText?.trim() || s.summary.trim()) },
    { id: 'c-pay', label: 'Πληρωμές', done: s.milestones.some((m) => !m.partyKey) && customerMs.ok },
    { id: 'c-plan', label: 'Χρονοδιάγραμμα', done: s.tasks.length > 0, optional: true },
    ...(crews ? [{ id: 'c-crews', label: 'Συνεργεία', done: s.parties.length > 0, optional: true }] : []),
  ];
  const stepNo = (id: string) => steps.findIndex((x) => x.id === id) + 1;
  const stepDone = (id: string) => steps.find((x) => x.id === id)?.done ?? false;
  // Τι μένει: τα υποχρεωτικά βήματα που λείπουν, και οι χώροι χωρίς υλικό (δεν μπλοκάρουν, αλλά είναι δουλειά).
  const todo = steps.filter((x) => !x.optional && !x.done);
  const roomsNoMaterial = s.areas.filter((a) => a.floorM2 + a.wallsM2 === 0).length + s.tasks.filter((t) => !t.areaKey).length;
  // Τα βασικά στοιχεία ανοίγουν κλειστά ΜΟΝΟ αν ήταν πλήρη στο άνοιγμα — όχι ενώ πληκτρολογείς (θα έχανες το focus).
  const [basicsFolded] = React.useState(() => !!initial && steps[0].done);
  // Απλοποιημένη πλοήγηση: ΕΝΑ βήμα τη φορά. Οι ενότητες μένουν mounted (απλώς κρύβονται) ώστε να
  // μη χάνεται καμία κατάσταση όταν αλλάζεις βήμα. `shownStep` πέφτει σε έγκυρο βήμα αν το ενεργό εξαφανιστεί.
  const [activeStep, setActiveStep] = React.useState<string>(() => steps.find((x) => !x.done)?.id ?? 'c-rooms');
  const shownStep = steps.some((x) => x.id === activeStep) ? activeStep : steps[0].id;
  const stepGroupCls = (id: string) => cn('space-y-3', shownStep !== id && 'hidden');

  // ── Γραμμές ομαδοποιημένες ανά χώρο ──
  const groups = [
    { key: 'net', room: null as PlanRoom | null, lines: s.lines.filter((l) => isNetworkKey(l.roomId)) },
    // Ό,τι δεν ανήκει σε εργασία ούτε σε χώρο της κάτοψης: φαίνεται ξεχωριστά για να μη χαθεί.
    { key: 'other', room: null as PlanRoom | null, lines: s.lines.filter((l) => !isNetworkKey(l.roomId) && !l.taskKey && (!l.roomId || !roomName.has(l.roomId))) },
  ].filter((g) => g.lines.length);

  const lineHead = (
    <div className="ml-10 mr-[7.5rem] hidden grid-cols-[minmax(0,1fr)_4.5rem_4rem_5rem_3.5rem] gap-1.5 pt-1.5 text-(length:--fs-11) font-medium text-muted-foreground @2xl:grid" aria-hidden>
      <span>Περιγραφή</span><span>Ποσότητα</span><span>Μονάδα</span><span>Τιμή €</span><span>Έκπ. %</span>
    </div>
  );
  const lineRow = (l: Line) => {
    const i = s.lines.indexOf(l);
    // Η σημείωση φαίνεται ως κείμενο· πεδίο μόνο όταν ο χρήστης θέλει να τη γράψει/αλλάξει.
    const notesOpen = openNotes.has(l.uid);
    const need = l.kind === 'MATERIAL' && l.mtrl != null ? stock.byMtrl.get(l.mtrl) : undefined;
    const inRoom = !!l.roomId && roomName.has(l.roomId);
    const shownNote = inRoom && l.notes ? l.notes.replace(/^Χώρος:[^—]*(—\s*)?/, '').trim() || null : l.notes;
    const opt = l.optionGroup && l.option ? l.option : null;
    const off = !!opt && !isActive(l, s.optionChoices);
    return (
      <li key={l.uid} className={cn('py-1.5', opt && 'border-l-2 pl-2', opt === 'A' ? 'border-sky-300' : opt === 'B' && 'border-violet-300', off && 'opacity-55')}>
        <div className="flex items-start gap-2">
          {opt && (
            <span className={cn('mt-1.5 inline-flex h-5 shrink-0 items-center rounded px-1.5 text-(length:--fs-11) font-bold', opt === 'A' ? 'bg-sky-100 text-sky-800' : 'bg-violet-100 text-violet-800')}
              title={off ? `Επιλογή ${opt === 'A' ? 'Α' : 'Β'} — δεν έχει διαλεχτεί (εκτός συνόλων)` : `Επιλογή ${opt === 'A' ? 'Α' : 'Β'} — διαλεγμένη`}>
              {opt === 'A' ? 'Α' : 'Β'}
            </span>
          )}
          <span className={cn('mt-1.5 inline-flex size-5 shrink-0 items-center justify-center rounded [&_svg]:size-3', l.kind === 'SERVICE' ? 'bg-orange-50 text-orange-700' : 'bg-sky-50 text-sky-700')}
            title={l.kind === 'SERVICE' ? 'Εργασία' : 'Υλικό'} aria-label={l.kind === 'SERVICE' ? 'Εργασία' : 'Υλικό'}>
            {l.kind === 'SERVICE' ? <FiTool /> : <FiPackage />}
          </span>
          <div className="grid min-w-0 flex-1 grid-cols-4 gap-1.5 @2xl:grid-cols-[minmax(0,1fr)_4.5rem_4rem_5rem_3.5rem]">
            <div className="col-span-4 min-w-0 @2xl:col-span-1">
              <Input value={l.name} onChange={(e) => setLine(l.uid, { name: e.target.value })} placeholder="Περιγραφή" className={field} disabled={ro} aria-label={`Περιγραφή γραμμής ${i + 1}`} />
            </div>
            <NumInput value={l.qty} onValue={(n) => setLine(l.uid, { qty: n ?? 0 })} className={cn(field, 'tabular-nums')} disabled={ro} aria-label="Ποσότητα" placeholder="Ποσ." />
            <Input value={l.unit ?? ''} onChange={(e) => setLine(l.uid, { unit: e.target.value || null })} placeholder="μον." title={l.unit ?? undefined} className={field} disabled={ro} aria-label="Μονάδα" />
            <NumInput value={l.unitPrice} onValue={(n) => setLine(l.uid, { unitPrice: n ?? 0 })} className={cn(field, 'tabular-nums')} disabled={ro} aria-label="Τιμή μονάδας" placeholder="Τιμή" />
            <NumInput value={l.discount} onValue={(n) => setLine(l.uid, { discount: n ?? 0 })} className={cn(field, 'tabular-nums')} disabled={ro} aria-label="Έκπτωση %" title="Έκπτωση %" placeholder="Έκπ.%" />
          </div>
          <span className={cn('mt-1.5 w-20 shrink-0 text-right text-(length:--fs-12) font-semibold tabular-nums', off && 'font-normal text-muted-foreground line-through')}>{eur(lineNet(l))}</span>
          {!ro ? (
            <RowMenu label={`Ενέργειες γραμμής ${i + 1}`}>
              <DropdownMenuItem className={ITEM} onSelect={() => setOpenNotes((x) => new Set(x).add(l.uid))}><FiMessageSquare className="size-3.5" />Σημείωση…</DropdownMenuItem>
              {/* Εναλλακτική ανά εργασία/γραμμή — οι γραμμές χώρου παίρνουν εναλλακτική από το υλικό Β του χώρου. */}
              {!l.optionGroup && !inRoom && (
                <>
                  <DropdownMenuSeparator />
                  {l.mtrl != null && <DropdownMenuItem className={ITEM} onSelect={() => { setAltFor(l.uid); setAdding(null); }}><FiShuffle className="size-3.5" />Εναλλακτική επιλογή (Β) από το μητρώο…</DropdownMenuItem>}
                  <DropdownMenuItem className={ITEM} onSelect={() => void addAlternative(l.uid, null)}><FiCopy className="size-3.5" />Εναλλακτική επιλογή (Β) ως αντίγραφο</DropdownMenuItem>
                </>
              )}
              {opt && l.optionGroup?.startsWith('line:') && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className={ITEM} onSelect={() => choose(l.optionGroup!, opt)} disabled={!off}><FiCheckCircle className="size-3.5" />Ορισμός ως επιλεγμένη</DropdownMenuItem>
                  <DropdownMenuItem className={ITEM} onSelect={() => keepOnly(l)}><FiScissors className="size-3.5" />Κράτα μόνο αυτή (χωρίς εναλλακτική)</DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem className={ITEM} disabled={i === 0} onSelect={() => up((p) => ({ lines: move(p.lines, i, -1) }))}><FiArrowUp className="size-3.5" />Μετακίνηση πάνω</DropdownMenuItem>
              <DropdownMenuItem className={ITEM} disabled={i === s.lines.length - 1} onSelect={() => up((p) => ({ lines: move(p.lines, i, 1) }))}><FiArrowDown className="size-3.5" />Μετακίνηση κάτω</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" className={ITEM} onSelect={() => up((p) => ({ lines: p.lines.filter((x) => x.uid !== l.uid) }))}><FiTrash2 className="size-3.5" />Αφαίρεση</DropdownMenuItem>
            </RowMenu>
          ) : <span className="w-9 shrink-0" />}
        </div>
        {(l.code || need || (crews && s.parties.length > 0) || (shownNote && !notesOpen)) && (
          <div className="ml-7 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {l.code && <span className="font-mono text-(length:--fs-11) text-muted-foreground">{l.code}</span>}
            <StockBadge need={need} />
            {shownNote && !notesOpen && (
              <button type="button" disabled={ro} onClick={() => setOpenNotes((x) => new Set(x).add(l.uid))} title={`${l.notes} — κλικ για αλλαγή`}
                className="min-w-0 max-w-full cursor-pointer truncate text-left text-(length:--fs-11) text-muted-foreground hover:text-foreground disabled:cursor-default">
                {shownNote}
              </button>
            )}
            {crews && s.parties.length > 0 && (
              <span className="flex flex-wrap items-center gap-2">
                <select value={l.partyKey ?? ''} onChange={(e) => setLine(l.uid, { partyKey: e.target.value || null, crewFee: e.target.value ? l.crewFee : null })} disabled={ro || !s.parties.length}
                  className="h-7 max-w-56 cursor-pointer rounded-md border border-input bg-transparent px-2 text-(length:--fs-11) disabled:cursor-not-allowed disabled:opacity-60" aria-label="Εκτελεί">
                  <option value="">Εκτελούμε εμείς</option>
                  {s.parties.map((p) => <option key={p.key} value={p.key}>Εκτελεί: {p.name}</option>)}
                </select>
                {l.partyKey && (
                  <label className="flex items-center gap-1.5 text-(length:--fs-12) text-muted-foreground">
                    Αμοιβή
                    <NumInput nullable value={l.crewFee} onValue={(n) => setLine(l.uid, { crewFee: n })} className="h-8 w-24 text-(length:--fs-12) tabular-nums" disabled={ro} placeholder="€" />
                  </label>
                )}
              </span>
            )}
          </div>
        )}
        {notesOpen && (
          <Input value={l.notes ?? ''} onChange={(e) => setLine(l.uid, { notes: e.target.value || null })} placeholder="Σημείωση (τυπώνεται στο έγγραφο)" className="ml-7 mt-1 h-8 w-[calc(100%-1.75rem)] text-(length:--fs-12)" disabled={ro} aria-label="Σημείωση γραμμής" />
        )}
      </li>
    );
  };

  // ── Η ανοιχτή εργασία (βήμα 3) ──────────────────────────────────────────────────────────────
  const work = openWork ? s.tasks.find((t) => t.key === openWork) ?? null : null;
  const workArea = work?.areaKey ? s.areas.find((a) => a.key === work.areaKey) ?? null : null;
  const workLines = work ? s.lines.filter((l) => l.taskKey === work.key) : [];
  const workLinesNode = work ? <div className="@container">{lineHead}<ul className="divide-y divide-border">{workLines.map(lineRow)}</ul></div> : null;
  const workRecipeId = work?.material?.type === 'recipe' ? work.material.recipeId : null;
  const workKind = workRecipeId ? (recipes ?? []).find((r) => r.id === workRecipeId)?.kind ?? null : null;
  // Η σύνοψη κάθε εργασίας για τη λίστα των χώρων: ποσό, γραμμές, συνεργείο, προβλήματα.
  const areaWorks = s.tasks.map((t) => {
    const ls = s.lines.filter((l) => l.taskKey === t.key);
    return {
      key: t.key, name: t.name, areaKey: t.areaKey,
      partyName: t.partyKey ? s.parties.find((x) => x.key === t.partyKey)?.name ?? null : null,
      net: round2(ls.filter((l) => isActive(l, s.optionChoices)).reduce((a, l) => a + lineNet(l), 0)),
      lineCount: ls.length, weatherDependent: t.weatherDependent, materialLabel: t.material?.label ?? null,
      // Ο έλεγχος τρέχει μέσα στο πάνελ (χρειάζεται πρότυπα από τον server)· εδώ φαίνεται μόνο το
      // προφανές: εργασία με γραμμές αλλά χωρίς χώρο δεν μπαίνει στο χρονοδιάγραμμα.
      problems: (!t.areaKey && ls.length ? 1 : 0),
    };
  });

  // ── Σημειώσεις: πάροχος για τα κουμπιά δίπλα σε κάθε σημείο ──
  const savedTasks = new Set((initial?.tasks ?? []).map((t) => t.key));
  const notesCtx = {
    contractId: initial?.id ?? null,
    notes,
    // Μόνο συνεργεία που έχουν αποθηκευτεί (έχουν id) — αλλιώς η κοινοποίηση δεν θα έδειχνε πουθενά.
    parties: s.parties.filter((p) => !p.key.startsWith('new-')).map((p) => ({ key: p.key, name: p.name })),
    taskKeys: new Set(s.tasks.map((t) => t.key)),
    readOnly: ro,
    // Σημείωση → εργασία: μπαίνει στο χρονοδιάγραμμα με τις φωτογραφίες της (αποθηκεύεται με την προσφορά).
    onToTask: (n: NoteView) => {
      const first = n.body.split('\n')[0].trim();
      const t = newWork(uid(), {
        name: (first.length > 90 ? `${first.slice(0, 87)}…` : first) || 'Εργασία από σημείωση', description: n.body,
        dependsOn: n.targetType === 'TASK' && n.targetId ? [n.targetId] : [], roomId: n.targetType === 'ROOM' ? n.targetId : null,
        customerVisible: n.shareWith.includes('CUSTOMER'), photoFileIds: n.photoFileIds,
        areaKey: n.targetType === 'ROOM' && n.targetId ? (s.areas.find((a) => a.roomId === n.targetId)?.key ?? null) : null,
      });
      up((p) => ({ tasks: [...p.tasks, t] }));
      return t.key;
    },
  };
  const noteBtn = (type: 'ROOM' | 'MILESTONE' | 'TASK', id: string | null, label: string) => (id ? <NoteButton target={{ type, id, label }} /> : null);
  // Αιτήματα πελάτη από το portal (ερωτήσεις / αλλαγές) → αναπροσαρμογή με AI.
  const customerRequests = notes.filter((n) => n.authorKind === 'CUSTOMER' && !n.replyToId && (n.kind === 'QUESTION' || n.kind === 'CHANGE'));
  const openRequests = customerRequests.filter((n) => !n.resolved);

  // Σύνολο και αποθήκευση: μία μπάρα στην κορυφή, πάντα ορατή — η δεξιά στήλη έφυγε για να πάει
  // όλο το πλάτος στα βήματα.
  const topBar = (
    <div className="sticky top-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border bg-card/95 px-4 py-2 shadow-xs backdrop-blur-sm">
      <span className="text-(length:--fs-11) text-muted-foreground">Σύνολο προσφοράς</span>
      <span className="text-(length:--fs-18) font-semibold tabular-nums">{eur(t.gross)}</span>
      <span className="text-(length:--fs-11) tabular-nums text-muted-foreground">Καθαρή {eur(t.net)} · ΦΠΑ {s.vatRate}% {eur(t.vat)}</span>
      {!ro && (
        <span className="ml-auto flex items-center gap-2.5">
          <span className="hidden text-(length:--fs-11) text-muted-foreground sm:inline" aria-live="polite">{dirty ? 'Μη αποθηκευμένες αλλαγές' : initial ? 'Όλα αποθηκευμένα' : 'Νέο έργο'}</span>
          <Button type="button" size="sm" onClick={save} disabled={saving || (!dirty && !!initial)} className="min-h-9 gap-1.5">
            {saving ? <FiLoader className="size-4 animate-spin" /> : <FiSave className="size-4" />}{initial ? 'Αποθήκευση' : 'Δημιουργία'}
          </Button>
        </span>
      )}
    </div>
  );

  return (
    <NotesProvider value={notesCtx}>
    <div className="items-start gap-5 lg:grid lg:grid-cols-[12.5rem_minmax(0,1fr)]">
      {/* ── Αριστερή πλοήγηση βημάτων (αντικαθιστά το ατέρμονο scroll: μία ενότητα τη φορά) ── */}
      <nav aria-label="Βήματα προσφοράς" className="sticky top-4 z-10 mb-3 flex gap-1.5 overflow-x-auto lg:mb-0 lg:block lg:space-y-0.5 lg:overflow-visible">
        <p className="hidden px-2 pb-1 text-(length:--fs-11) font-medium uppercase tracking-wide text-muted-foreground lg:block">Βήματα</p>
        {steps.map((st, i) => {
          const on = shownStep === st.id;
          const extra = st.id === 'c-rooms' && roomsNoMaterial > 0 ? `${roomsNoMaterial} κενά` : null;
          return (
            <button key={st.id} type="button" onClick={() => setActiveStep(st.id)} aria-current={on ? 'step' : undefined}
              className={cn('flex shrink-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-(length:--fs-12) lg:w-full', on ? 'border-border bg-card shadow-xs' : 'border-transparent hover:bg-muted')}>
              <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-full text-(length:--fs-10) font-semibold', st.done ? 'bg-emerald-600 text-white' : on ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                {st.done ? <FiCheck className="size-3" aria-hidden /> : i + 1}
              </span>
              <span className={cn('min-w-0 flex-1 truncate', on && 'font-semibold')}>{st.label}</span>
              {extra && <span className="shrink-0 rounded bg-amber-100 px-1.5 text-(length:--fs-10) font-semibold text-amber-900">{extra}</span>}
              {st.optional && !st.done && !extra && <span className="shrink-0 text-(length:--fs-10) text-muted-foreground">προαιρ.</span>}
            </button>
          );
        })}
      </nav>
      <div className="min-w-0 space-y-3">
        {topBar}
        {!ro && (todo.length > 0 || roomsNoMaterial > 0) && (
          <nav aria-label="Τι μένει" className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-4 py-2.5 text-(length:--fs-12)',
            todo.length ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-sky-200 bg-sky-50 text-sky-950')}>
            <FiAlertTriangle className="size-4 shrink-0" aria-hidden />
            <span className="font-semibold">{todo.length ? (todo.length === 1 ? 'Μένει 1 βήμα' : `Μένουν ${todo.length} βήματα`) : 'Τα υποχρεωτικά βήματα έγιναν'}</span>
            {todo.map((x) => <button key={x.id} type="button" onClick={() => setActiveStep(x.id)} className="inline-flex min-h-7 cursor-pointer items-center rounded-md bg-white/70 px-2 font-medium underline-offset-2 ring-1 ring-black/10 hover:underline">{x.label}</button>)}
            {roomsNoMaterial > 0 && <button type="button" onClick={() => setActiveStep('c-rooms')} className="inline-flex min-h-7 cursor-pointer items-center rounded-md bg-white/70 px-2 font-medium underline-offset-2 ring-1 ring-black/10 hover:underline">{roomsNoMaterial} χωρίς τετραγωνικά ή χώρο</button>}
          </nav>
        )}
        {/* ── Αιτήματα πελάτη (portal) ── */}
        {initial?.id && customerRequests.length > 0 && (
          <Section id="c-requests" n={null} collapsible title="Αιτήματα πελάτη"
            badge={openRequests.length > 0 && <span className="rounded bg-amber-100 px-1.5 text-(length:--fs-11) font-semibold text-amber-900">{openRequests.length} ανοιχτ{openRequests.length === 1 ? 'ό' : 'ά'}</span>}
            hint="Ερωτήσεις και αλλαγές που έστειλε ο πελάτης από το portal — απαντήστε ή αναπροσαρμόστε την προσφορά με AI">
            <RequestsPanel action={(open) => !ro && open.length > 0 && (
              <Button type="button" size="sm" onClick={() => setReviseOpen(true)} className="gap-1.5 bg-violet-700 text-white hover:bg-violet-800">
                <FiZap className="size-3.5" aria-hidden />Αναπροσαρμογή με AI
              </Button>
            )} />
            <AiReviseDialog key={reviseOpen ? 'open' : 'closed'} open={reviseOpen} onOpenChange={setReviseOpen} contractId={initial.id} requests={openRequests}
              ctx={() => ({
                title: s.title, kindLabel: KIND_LABEL[s.kind], customerName: s.customerName, summary: s.summary, customerText: s.customerText ?? null,
                rooms: s.rooms.map((r) => ({ id: r.id, name: r.name, floorM2: r.floorM2, wallsM2: r.wallsM2 })),
                lines: s.lines, milestones: s.milestones.filter((m) => !m.partyKey && m.title.trim()).map((m) => m.title), vatRate: s.vatRate,
              })}
              onApply={(changes, text) => up((p) => ({ lines: applyRevision(p.lines, changes, p.rooms, (l) => ({ ...l, uid: uid() })), ...(text ? { customerText: text } : {}) }))} />
          </Section>
        )}

        <div className={stepGroupCls('c-basics')}>
        {/* ── 1. Έργο & πελάτης ── */}
        <Section id="c-basics" n={stepNo('c-basics')} done={stepDone('c-basics')} title="Έργο & πελάτης" collapsible={basicsFolded} open={shownStep === 'c-basics'}
          hint={basicsFolded
            ? [s.customerName, KIND_LABEL[s.kind], s.site ? siteLine(s.site) : siteFallback, s.startDate && s.endDate ? `${dayEl(s.startDate)} έως ${dayEl(s.endDate)}` : null, s.validUntil ? `ισχύει ως ${dayEl(s.validUntil)}` : null, `ΦΠΑ ${s.vatRate}%`].filter(Boolean).join(' · ')
            : 'Για ποιον είναι, τι είδους δουλειά, πού και πότε'}>
          <div className="grid gap-x-4 gap-y-2.5 md:grid-cols-2">
            <div className="space-y-1 md:col-span-2">
              <Label className={lbl} htmlFor="c-title">Τίτλος έργου <span className="text-destructive" aria-hidden>*</span></Label>
              <Input id="c-title" value={s.title} onChange={(e) => up({ title: e.target.value })} placeholder="π.χ. Ανακαίνιση μπάνιου — Κηφισιά" className={field} disabled={ro} required />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label className={lbl} htmlFor="c-customer">Πελάτης <span className="text-destructive" aria-hidden>*</span></Label>
              <CustomerPicker disabled={ro} value={{ trdr: s.trdr, prospectId: s.prospectId, name: s.customerName }}
                onPick={(h) => up(!h ? { trdr: null, prospectId: null, customerName: null }
                  : { trdr: h.kind === 'customer' ? h.trdr : null, prospectId: h.kind === 'prospect' ? h.prospectId : null, customerName: h.name, customerEmail: h.email, customerPhone: h.phone })} />
            </div>
            <fieldset className="md:col-span-2" disabled={ro}>
              <legend className={cn(lbl, 'mb-1.5')}>Τύπος δουλειάς</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {CONTRACT_KINDS.map((k) => (
                  <label key={k} className={cn('flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 transition-colors', s.kind === k ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50')}>
                    <span className="flex items-center gap-2 text-(length:--fs-13) font-semibold">
                      <input type="radio" name="c-kind" value={k} checked={s.kind === k} onChange={() => up({ kind: k })} className="accent-(--primary)" />
                      {KIND_LABEL[k]}
                    </span>
                    <span className="pl-5 text-(length:--fs-11) text-muted-foreground">{KIND_HINT[k]}</span>
                  </label>
                ))}
              </div>
              {!crews && s.parties.length > 0 && <p role="alert" className="mt-1.5 text-(length:--fs-12) text-destructive">Ο τύπος «Μόνο προϊόν» δεν έχει συνεργεία — αφαιρέστε τα ή αλλάξτε τύπο.</p>}
            </fieldset>
            <div className="md:col-span-2">
              <span className={lbl}>Τοποθεσία εργοταξίου <span aria-hidden className="text-destructive">*</span></span>
              <div className={cn('mt-1.5 flex min-h-9 flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-1.5', hasSite ? 'border-border' : 'border-amber-400 bg-amber-50')}>
                <span className="flex min-w-0 items-center gap-2 text-(length:--fs-13)">
                  <FiMapPin className={cn('size-3.5 shrink-0', hasSite ? 'text-muted-foreground' : 'text-amber-700')} aria-hidden />
                  {s.site ? <span className="truncate">{siteLine(s.site)}</span>
                    : siteFallback ? <span className="min-w-0 truncate">{siteFallback} <span className="text-(length:--fs-11) text-muted-foreground">· χωρίς σημείο στον χάρτη</span></span>
                    : <span className="font-medium text-amber-900">Δεν έχει οριστεί</span>}
                </span>
                {!ro && <Button type="button" variant="ghost" size="sm" onClick={() => setSiteOpen(true)}>{s.site ? 'Αλλαγή' : 'Ορισμός στον χάρτη'}</Button>}
              </div>
              {!hasSite && (
                <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-(length:--fs-12) text-amber-900">
                  <FiAlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Χωρίς τοποθεσία η προσφορά δεν στέλνεται στον πελάτη — το προσχέδιο αποθηκεύεται κανονικά. Αρκεί πόλη ή περιοχή· επηρεάζει μεταφορικά, επίβλεψη, έξοδα και συνεργείο.
                </p>
              )}
            </div>
            {/* Τι θα γίνει, με δικά σου λόγια — η αφετηρία κάθε προσφοράς· γράφεται ή υπαγορεύεται. */}
            <div className="space-y-1 md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className={lbl} htmlFor="c-summary">Τι θα γίνει — με δικά σου λόγια</Label>
                {!ro && <MicButton onText={(txt) => up((p) => ({ summary: p.summary ? `${p.summary.trimEnd()}\n${txt}` : txt }))} />}
              </div>
              <textarea id="c-summary" value={s.summary} onChange={(e) => up({ summary: e.target.value })} disabled={ro}
                placeholder="Γράψτε ή υπαγορεύστε τι θα γίνει: π.χ. Μπάνιο στον 2ο όροφο. Αφαίρεση παλιών πλακιδίων, αδιαβροχοποίηση ντουζιέρας, μάρμαρο Βόλακα 60x120 σε δάπεδο και τοίχους…"
                className={textarea} />
            </div>
            {/* Σπάνια πεδία: επικοινωνία, ημερομηνίες, ΦΠΑ — εκτός ματιού μέχρι να χρειαστούν. */}
            <details className="md:col-span-2 rounded-lg border border-border">
              <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 px-3 text-(length:--fs-12) font-medium hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
                <FiChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
                Περισσότερα
                <span className="font-normal text-muted-foreground">επικοινωνία · ημερομηνίες · ΦΠΑ {s.vatRate}%</span>
              </summary>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-3 pb-3 pt-1 md:grid-cols-4">
                <div className="col-span-2 space-y-1"><Label className={lbl} htmlFor="c-email">Email πελάτη</Label><Input id="c-email" type="email" value={s.customerEmail ?? ''} onChange={(e) => up({ customerEmail: e.target.value || null })} className={field} disabled={ro} autoComplete="email" /></div>
                <div className="col-span-2 space-y-1"><Label className={lbl} htmlFor="c-phone">Τηλέφωνο</Label><Input id="c-phone" type="tel" value={s.customerPhone ?? ''} onChange={(e) => up({ customerPhone: e.target.value || null })} className={field} disabled={ro} autoComplete="tel" /></div>
                <div className="space-y-1"><Label className={lbl} htmlFor="c-start">Έναρξη</Label><Input id="c-start" type="date" value={s.startDate ?? ''} onChange={(e) => up({ startDate: e.target.value || null })} className={field} disabled={ro} /></div>
                <div className="space-y-1"><Label className={lbl} htmlFor="c-end">Λήξη</Label><Input id="c-end" type="date" value={s.endDate ?? ''} onChange={(e) => up({ endDate: e.target.value || null })} className={field} disabled={ro} /></div>
                <div className="space-y-1"><Label className={lbl} htmlFor="c-valid">Ισχύς προσφοράς</Label><Input id="c-valid" type="date" value={s.validUntil ?? ''} onChange={(e) => up({ validUntil: e.target.value || null })} className={field} disabled={ro} /></div>
                <div className="space-y-1"><Label className={lbl} htmlFor="c-vat">ΦΠΑ %</Label><NumInput id="c-vat" value={s.vatRate} onValue={(n) => up({ vatRate: n ?? 0 })} className={field} disabled={ro} /></div>
              </div>
            </details>
          </div>
        </Section>
        </div>
        <ProjectSiteDialog open={siteOpen} onOpenChange={setSiteOpen} prjc={null} projectLabel={s.title || 'Νέο έργο'} value={s.site} onSave={(site) => up({ site })} />

        <div className={stepGroupCls('c-rooms')}>
        {/* ── 2. Χώροι & εργασίες: η δομή του έργου· κάθε εργασία ανοίγει στο βήμα 3 ── */}
        <Section id="c-rooms" n={stepNo('c-rooms')} done={stepDone('c-rooms')} title={work ? 'Η εργασία' : 'Χώροι & εργασίες'}
          hint={work ? 'Τα υλικά της εργασίας, τι παραδίδεται, ποιο συνεργείο και πότε' : 'Ο χώρος είναι υπο-έργο: άλλα υλικά, άλλο συνεργείο, άλλη εποχή. Μέσα του, μία εργασία ανά δουλειά'}
          actions={!ro && !work ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline" className="gap-1.5"><FiPlus className="size-3.5" />Προσθήκη</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuItem className={ITEM} onSelect={() => setAdding('product')}><FiPackage className="size-3.5" />Υλικό από το μητρώο</DropdownMenuItem>
                <DropdownMenuItem className={ITEM} onSelect={() => setAdding('service')}><FiTool className="size-3.5" />Υπηρεσία από το μητρώο</DropdownMenuItem>
                <DropdownMenuItem className={ITEM} onSelect={() => setFromRecipe(true)}><FiLayers className="size-3.5" />Από συνταγή τοποθέτησης…</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className={ITEM} onSelect={() => addFree('MATERIAL')}><FiPlus className="size-3.5" />Ελεύθερη γραμμή υλικού</DropdownMenuItem>
                <DropdownMenuItem className={ITEM} onSelect={() => addFree('SERVICE')}><FiPlus className="size-3.5" />Ελεύθερη γραμμή εργασίας</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : undefined}>
          <ScopeSelector value={s.offerScope} onChange={setScope} readOnly={ro} totals={scopeTotals} recalcing={recalcing} />
          {work ? (
            <WorkPanel
              work={work} area={workArea} areas={s.areas}
              lines={workLines.map((l) => ({ uid: l.uid, mtrl: l.mtrl, name: l.name, qty: l.qty, unit: l.unit, net: lineNet(l) }))}
              linesNode={workLinesNode}
              parties={s.parties.map((x) => ({ key: x.key, name: x.name }))}
              offerScope={s.offerScope} contractId={initial?.id ?? null} readOnly={ro}
              materialKind={workKind}
              onPatch={(patch) => patchWork(work.key, patch)}
              onBack={() => setOpenWork(null)}
              onAddFromRecipe={() => setFromRecipe(true)}
              onAddFromRegistry={(k) => setAdding(k)}
              onAddFree={addFree}
              onAddSupervision={() => {
                // Η επίβλεψη είναι υπηρεσία μας, όχι του συνεργείου: μπαίνει ως γραμμή της εργασίας.
                up((p) => ({ lines: [...p.lines, { uid: uid(), kind: 'SERVICE' as const, mtrl: null, code: null, name: 'Επίβλεψη εργασιών', unit: 'κατ’ αποκοπή', qty: 1, unitPrice: 0, discount: 0, notes: null, partyKey: null, crewFee: null, roomId: null, taskKey: work.key }] }));
                toast.message('Μπήκε γραμμή «Επίβλεψη εργασιών» — συμπλήρωσε το ποσό.');
              }}
            />
          ) : (
          <AreasSection
            areas={s.areas} works={areaWorks} readOnly={ro}
            onPatch={patchArea} onAdd={addArea} onRemove={removeArea}
            onAddWork={addWork} onRemoveWork={removeWork} onOpenWork={setOpenWork}
            onImportPlan={() => setShowPlan(true)} planLabel={s.floorPlanTitle}
          />
          )}
          {!work && (s.floorPlanId || showPlan) && (
          <RoomsSection
            owner={owner} ownerHint={owner ? null : 'Επιλέξτε πρώτα πελάτη — η κάτοψη αποθηκεύεται στον φάκελό του.'}
            projectLabel={s.title || s.customerName || 'Νέα προσφορά'}
            floorPlan={s.floorPlanId ? { id: s.floorPlanId, title: s.floorPlanTitle ?? 'Κάτοψη' } : null}
            rooms={s.rooms} costOf={(id) => roomNet(s.lines.filter((l) => l.option !== 'B'), id)} costOfB={(id) => roomNet(s.lines.filter((l) => l.option === 'B'), id)} recipes={recipes} recipesError={recipesError}
            markupPct={markupPct} mode={lineMode} readOnly={ro}
            onApplyPlan={applyPlan} onMaterial={setRoomMaterial} onMaterialB={setRoomMaterialB} onApplyToEmpty={applyToEmpty}
            extra={(r) => noteBtn('ROOM', r.id, `Χώρος: ${r.name}`)}
            linesOf={(id) => {
              const ls = s.lines.filter((l) => l.roomId === id);
              return ls.length ? { count: ls.length, node: <div className="@container">{lineHead}<ul className="divide-y divide-border">{ls.map(lineRow)}</ul></div> } : null;
            }}
            pins={s.pins} pinIsTask={(id) => s.tasks.some((t) => t.key === `pin-${id}`)}
            onPinToTask={(p) => {
              // Σταθερό key «pin-<id>»: η ίδια σημείωση δεν γίνεται δεύτερη εργασία.
              const first = p.text.split('\n')[0].trim();
              up((st) => ({ tasks: [...st.tasks, newWork(`pin-${p.id}`, {
                name: first.length > 90 ? `${first.slice(0, 87)}…` : first, description: p.roomName ? `${p.text}\n(Χώρος: ${p.roomName})` : p.text,
                roomId: p.roomId, customerVisible: false, photoFileIds: p.photoFileIds,
                areaKey: p.roomId ? (st.areas.find((a) => a.roomId === p.roomId)?.key ?? null) : null,
              })] }));
              toast.success('Η σημείωση μπήκε στο χρονοδιάγραμμα ως εργασία — πατήστε «Αποθήκευση»');
            }}
            onMarkup={(n) => { setMarkupPct(n); scheduleRecalc({ markupPct: n, mode: lineMode, scope: s.offerScope }); }}
            onMode={(m) => { setLineMode(m); scheduleRecalc({ markupPct, mode: m, scope: s.offerScope }); }}
            onUnlink={unlinkPlan} recalcing={recalcing}
          />
          )}
          {altFor && (() => {
            const src = s.lines.find((x) => x.uid === altFor);
            return src ? (
              <div className="mb-2 flex items-end gap-2 rounded-lg border border-violet-200 bg-violet-50/60 p-2">
                <div className="min-w-0 flex-1">
                  <RegistrySearch kind={src.kind === 'SERVICE' ? 'service' : 'product'} id="c-alt" label={`Εναλλακτική (Β) για «${src.name}»`} onPick={(p) => void addAlternative(altFor, p)} />
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setAltFor(null)} aria-label="Κλείσιμο αναζήτησης εναλλακτικής"><FiX className="size-4" /></Button>
              </div>
            ) : null;
          })()}
          {adding && (
            <div className="mb-3 flex items-end gap-2 rounded-md border border-dashed border-border p-3">
              <div className="min-w-0 flex-1">
                <RegistrySearch kind={adding} id="c-registry" label={adding === 'product' ? 'Υλικό' : 'Υπηρεσία'} onPick={(p) => addItem(p, adding === 'product' ? 'MATERIAL' : 'SERVICE')} />
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(null)} aria-label="Κλείσιμο αναζήτησης"><FiX className="size-4" /></Button>
            </div>
          )}
          {s.lines.length === 0 ? (
            s.rooms.length ? null : <p className="mt-2 text-center text-(length:--fs-12) text-muted-foreground">Χωρίς κάτοψη: πατήστε «Προσθήκη» για υλικά και εργασίες.</p>
          ) : (
            <div id="c-lines" className="@container mt-3 scroll-mt-20 space-y-2">
              {groups.length > 0 && lineHead}
              {groups.map((g) => (
                // Μόνο ό,τι ΔΕΝ ανήκει σε χώρο (δίκτυο, λοιπά) — οι γραμμές των χώρων ανοίγουν στη γραμμή του χώρου.
                <details key={g.key} open className="group rounded-lg border border-border">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-1 hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
                    <span className="flex min-w-0 items-center gap-2 text-(length:--fs-12) font-medium">
                      <FiChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-0 -rotate-90" aria-hidden />
                      {g.room ? <span className="size-2.5 shrink-0 rounded-sm" style={{ background: g.room.color }} aria-hidden /> : null}
                      <span className="truncate">{g.room ? g.room.name : g.key === 'net' ? 'Ηλεκτρολογικά & δίκτυο (από την κάτοψη)' : s.rooms.length ? 'Άλλα υλικά & εργασίες' : 'Γραμμές'}</span>
                      <span className="font-normal text-muted-foreground">· {g.lines.length}{g.room ? ` · ${m2(g.room.floorM2 + g.room.wallsM2)}` : ''}</span>
                    </span>
                    <span className="shrink-0 text-(length:--fs-12) tabular-nums">{eur(round2(g.lines.filter((l) => isActive(l, s.optionChoices)).reduce((a, l) => a + lineNet(l), 0)))}</span>
                  </summary>
                  <ul className="divide-y divide-border border-t border-border px-3">{g.lines.map(lineRow)}</ul>
                </details>
              ))}
              {optGroups.length > 0 && (
                <OptionsPanel groups={optGroups.map((g) => ({
                  key: g.key, netA: g.netA, netB: g.netB, chosen: g.chosen,
                  label: g.key.startsWith('room:') ? roomName.get(g.key.slice(5)) ?? 'Χώρος' : lineGroupLabel(g.a[0]),
                  a: g.a.find((l) => l.kind === 'MATERIAL')?.name ?? g.a[0]?.name ?? '', b: g.b.find((l) => l.kind === 'MATERIAL')?.name ?? g.b[0]?.name ?? '',
                }))} onChoose={choose} disabled={ro} />
              )}
              <dl className="ml-auto grid w-full max-w-xs grid-cols-2 items-baseline gap-y-1 pt-2 text-(length:--fs-12)">
                <dt className="text-muted-foreground">Καθαρή αξία</dt><dd className="text-right tabular-nums">{eur(t.net)}</dd>
                <dt className="text-muted-foreground">ΦΠΑ {s.vatRate}%</dt><dd className="text-right tabular-nums">{eur(t.vat)}</dd>
                <dt className="mt-1 border-t border-foreground/80 pt-1.5 text-(length:--fs-14) font-semibold">Σύνολο</dt><dd className="mt-1 border-t border-foreground/80 pt-1.5 text-right text-(length:--fs-16) font-bold tabular-nums">{eur(t.gross)}</dd>
              </dl>
            </div>
          )}
        </Section>

        {/* ── Υλικά: λίστα ανά είδος/χώρο και απόθεμα, σε δύο καρτέλες (έφυγαν από τη δεξιά στήλη) ── */}
        {s.lines.length > 0 && (
          <Section id="c-bom" n={null} collapsible title="Υλικά, απόθεμα & παραγγελία"
            badge={<span className="text-(length:--fs-12) font-normal text-muted-foreground">· {new Set(bomLines.filter((l) => l.kind === 'MATERIAL').map((l) => l.mtrl ?? l.name)).size} είδη{toOrder ? ` · ${toOrder} προς παραγγελία` : ''}</span>}
            hint="Τι χρειάζεται ανά είδος και ανά χώρο, τι έχουμε και τι πρέπει να παραγγελθεί">
            <div className="mb-2 inline-flex rounded-md border border-border p-0.5" role="tablist" aria-label="Προβολή υλικών">
              {([['bom', 'Λίστα υλικών'], ['stock', 'Απόθεμα & παραγγελία']] as const).map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={matTab === k} onClick={() => setMatTab(k)}
                  className={cn('h-7 cursor-pointer rounded px-3 text-(length:--fs-12) font-medium', matTab === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
                  {l}{k === 'stock' && toOrder > 0 ? ` (${toOrder})` : ''}
                </button>
              ))}
            </div>
            {matTab === 'bom'
              ? <BomSection lines={bomLines} rooms={s.rooms} stock={stock.stock} loading={stock.loading} fileName={s.title.trim() || "προσφορά"} contractId={initial?.id ?? null} />
              : <StockCard embedded needs={stock.needs} loading={stock.loading} />}
          </Section>
        )}

        </div>
        <div className={stepGroupCls('c-text')}>
        {/* ── 4. Περιγραφή ── */}
        <Section id="c-text" n={stepNo('c-text')} done={stepDone('c-text')} collapsible open={shownStep === 'c-text'} title="Περιγραφή του έργου"
          badge={<span className="text-(length:--fs-12) font-normal text-muted-foreground">· {s.customerText?.trim() ? 'με κείμενο για τον πελάτη' : 'χωρίς κείμενο για τον πελάτη'}</span>}
          hint="Οι σημειώσεις σας και ένα απλό κείμενο για τον πελάτη — και τα δύο μπαίνουν στη σύνταξη των εγγράφων">
          {s.rooms.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-1 text-(length:--fs-12)">
              <span className="flex items-center gap-2">
                <FiSquare className="size-3.5 text-muted-foreground" aria-hidden />
                Από την κάτοψη: <b className="tabular-nums">{s.rooms.length} χώροι</b> · <b className="tabular-nums">{m2(s.rooms.reduce((a, r) => a + r.floorM2, 0))}</b> δάπεδο
                {s.rooms.some((r) => r.wallsM2 > 0) && <> · <b className="tabular-nums">{m2(s.rooms.reduce((a, r) => a + r.wallsM2, 0))}</b> τοίχοι</>}
              </span>
              {!ro && !/Χώροι από την κάτοψη/.test(s.summary) && (
                <button type="button" onClick={insertRooms} className="min-h-8 cursor-pointer font-medium text-primary hover:underline">Προσθήκη στην περιγραφή του βήματος 1</button>
              )}
            </div>
          )}
          <div className="grid gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className={lbl} htmlFor="c-ctext">Κείμενο για τον πελάτη</Label>
                <span className="flex items-center gap-1.5">
                {!ro && <MicButton onText={(txt) => up((p) => ({ customerText: p.customerText ? `${p.customerText.trimEnd()}\n${txt}` : txt }))} />}
                {!ro && (
                  <Button type="button" size="sm" variant={s.customerText ? 'ghost' : 'secondary'} onClick={() => void writeCustomerText()} disabled={writing} className="gap-1.5">
                    {writing ? <FiLoader className="size-3.5 animate-spin" aria-hidden /> : <FiZap className="size-3.5" aria-hidden />}
                    {writing ? 'Γράφεται…' : s.customerText ? 'Ξανά με AI' : 'Σύνταξη με AI'}
                  </Button>
                )}
                </span>
              </div>
              <textarea id="c-ctext" value={s.customerText ?? ''} onChange={(e) => up({ customerText: e.target.value || null })} disabled={ro}
                placeholder="Πατήστε «Σύνταξη με AI»: ένα φιλικό κείμενο χωρίς τεχνικούς όρους — τι θα γίνει σε κάθε χώρο, με ποια υλικά και πώς θα προχωρήσουμε."
                className={textarea} aria-describedby="c-ctext-hint" />
              <p id="c-ctext-hint" className="text-(length:--fs-11) text-muted-foreground">Βασίζεται στις σημειώσεις, στους χώρους και στις γραμμές. Χωρίς τιμές — τα ποσά φαίνονται στον πίνακα της προσφοράς.</p>
            </div>
          </div>
        </Section>

        {/* ── Σημειώσεις & ειδικές οδηγίες (γενικές) ── */}
        <Section id="c-notes" n={null} collapsible title="Σημειώσεις & ειδικές οδηγίες"
          badge={notes.length > 0 && <span className="text-(length:--fs-12) font-normal text-muted-foreground">· {notes.length}{notes.some((n) => n.authorKind === 'CUSTOMER') ? ` (${notes.filter((n) => n.authorKind === 'CUSTOMER').length} από τον πελάτη)` : ''}</span>}
          hint={`Γενικές για το έργο — για συγκεκριμένο χώρο, πληρωμή ή εργασία πατήστε το εικονίδιο δίπλα του.${notes.length ? ` Σύνολο: ${notes.length} (${notes.filter((n) => n.authorKind === 'CUSTOMER').length} από τον πελάτη).` : ''}`}>
          <NoteThread target={{ type: 'CONTRACT', id: null, label: 'Γενικά' }} />
          {notes.some((n) => n.targetType !== 'CONTRACT') && (
            <details className="mt-3 rounded-lg border border-border">
              <summary className="cursor-pointer px-3 py-2 text-(length:--fs-12) font-medium">Όλες οι σημειώσεις σε σημεία ({notes.filter((n) => n.targetType !== 'CONTRACT').length})</summary>
              <ul className="divide-y divide-border border-t border-border">
                {notes.filter((n) => n.targetType !== 'CONTRACT').map((n) => (
                  <li key={n.id} className="px-3 py-2 text-(length:--fs-12)">
                    <span className="font-medium">{n.targetLabel ?? n.targetType}</span>
                    <span className="text-muted-foreground"> · {n.authorKind === 'CUSTOMER' ? 'Πελάτης' : n.authorName ?? 'Εμείς'}{n.kind === 'INSTRUCTION' ? ' · ειδική οδηγία' : ''}{n.resolved ? ' · επιλύθηκε' : ''}</span>
                    <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap">{n.body}</p>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>

        </div>
        <div className={stepGroupCls('c-pay')}>
        {/* ── 5. Πληρωμές ── */}
        <Section id="c-pay" n={stepNo('c-pay')} done={stepDone('c-pay')} collapsible open={shownStep === 'c-pay'} title="Πληρωμές"
          badge={(() => {
            // Σύνοψη: πόσες δόσεις του πελάτη και αν καλύπτουν ακριβώς το σύνολο.
            const cm = s.milestones.filter((m) => !m.partyKey);
            if (!cm.length) return <span className="text-(length:--fs-12) font-normal text-muted-foreground">· καμία πληρωμή</span>;
            const diff = round2(cm.reduce((a, m) => a + m.amount, 0) - t.gross);
            return (
              <>
                <span className="text-(length:--fs-12) font-normal text-muted-foreground">· {cm.length} {cm.length === 1 ? 'πληρωμή' : 'πληρωμές'} πελάτη</span>
                {Math.abs(diff) >= 0.01 && <span className="rounded bg-rose-100 px-1.5 text-(length:--fs-11) font-semibold text-rose-900">{diff > 0 ? 'ξεπερνούν' : 'λείπουν'} {eur(Math.abs(diff))}</span>}
              </>
            );
          })()}
          hint="Πότε και πόσα πληρώνει ο πελάτης (και εμείς τα συνεργεία) — με την ενεργοποίηση γίνονται εργασίες στο ημερολόγιο">
          <PaymentsSection
            milestones={s.milestones} parties={crews ? s.parties : []} customerTotal={t.gross} feeOf={feeOf} readOnly={ro}
            onAdd={addMilestone} onPlan={splitPlan} onSet={setMs} onRemove={(u) => up((p) => ({ milestones: p.milestones.filter((x) => x.uid !== u) }))}
            noteFor={(m) => noteBtn('MILESTONE', m.id, `Πληρωμή: ${m.title || '—'}`)}
          />
        </Section>

        </div>
        <div className={stepGroupCls('c-plan')}>
        {/* ── Χρονοδιάγραμμα (Gantt) ── */}
        <Section id="c-plan" n={stepNo('c-plan')} done={stepDone('c-plan')} optional collapsible open={shownStep === 'c-plan'} title="Χρονοδιάγραμμα εργασιών"
          badge={s.tasks.length > 0 && <span className="text-(length:--fs-12) font-normal text-muted-foreground">· {s.tasks.length} εργασίες</span>}
          hint="Τι γίνεται και πότε — ήδη από την προσφορά. Με την ενεργοποίηση γίνονται εργασίες του έργου (Kanban & Gantt)">
          <ScheduleSection tasks={s.tasks} rooms={s.rooms} start={s.startDate} today={today} templates={templates} readOnly={ro} onChange={(tasks) => up({ tasks })}
            noteFor={(t) => noteBtn('TASK', savedTasks.has(t.key) ? t.key : null, `Εργασία: ${t.name || '—'}`)} />
        </Section>
        {/* Τα αιτήματα προς τα συνεργεία ζουν εδώ: ίδιο βήμα με τον χρόνο — ποιος, πότε, με πόσα. */}
        {rfpPanel}

        </div>
        <div className={stepGroupCls('c-crews')}>
        {/* ── 6. Συνεργεία ── */}
        {crews && (
          <Section id="c-crews" n={stepNo('c-crews')} done={stepDone('c-crews')} optional title="Συνεργεία & τεχνικές εταιρίες"
            hint="Καθένας παίρνει δική του σύμβαση με οδηγίες εγκατάστασης"
            actions={!ro ? <CrewPicker onPick={addParty} exclude={new Set(s.parties.map((p) => `${p.kind}:${p.kind === 'SUPPLIER' ? p.trdr : p.partnerId}`))} /> : undefined}>
            {s.parties.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-4 text-center text-(length:--fs-13) text-muted-foreground">Κανένα συνεργείο — αν εκτελείτε εσείς, προχωρήστε χωρίς.</p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {s.parties.map((p) => {
                  const fee = feeOf(p.key);
                  const assigned = s.lines.filter((l) => l.partyKey === p.key).length;
                  return (
                    <div key={p.key} className="rounded-lg border border-border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-(length:--fs-14) font-semibold">{p.name}</p>
                          <p className="truncate text-(length:--fs-11) text-muted-foreground">{[p.kind === 'PARTNER' ? 'Συνεργάτης' : 'Προμηθευτής', p.specialty, p.afm ? `ΑΦΜ ${p.afm}` : null].filter(Boolean).join(' · ')}</p>
                        </div>
                        {!ro && (
                          <RowMenu label={`Ενέργειες για ${p.name}`}>
                            <DropdownMenuItem className={ITEM} onSelect={() => addMilestone(p.key)}><FiPlus className="size-3.5" />Νέα πληρωμή προς το συνεργείο</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" className={ITEM} onSelect={() => removeParty(p.key)}><FiTrash2 className="size-3.5" />Αφαίρεση</DropdownMenuItem>
                          </RowMenu>
                        )}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <Input type="email" value={p.email ?? ''} onChange={(e) => setParty(p.key, { email: e.target.value || null })} placeholder="Email" className={field} disabled={ro} aria-label={`Email ${p.name}`} />
                        <Input type="tel" value={p.phone ?? ''} onChange={(e) => setParty(p.key, { phone: e.target.value || null })} placeholder="Τηλέφωνο" className={field} disabled={ro} aria-label={`Τηλέφωνο ${p.name}`} />
                        <textarea value={p.scope ?? ''} onChange={(e) => setParty(p.key, { scope: e.target.value || null })} rows={2} disabled={ro} placeholder="Τι αναλαμβάνει (πέρα από τις γραμμές)…" aria-label={`Αντικείμενο ${p.name}`}
                          className="col-span-2 resize-y rounded-md border border-input bg-transparent px-3 py-2 text-(length:--fs-12) outline-hidden focus-visible:ring-2 focus-visible:ring-ring" />
                        {!ro && (
                          <span className="col-span-2">
                            <MicButton onText={(txt) => setParty(p.key, { scope: p.scope ? `${p.scope.trimEnd()}\n${txt}` : txt })} />
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-(length:--fs-12) text-muted-foreground">{assigned} γραμμές · αμοιβή <span className="font-semibold text-foreground tabular-nums">{eur(fee)}</span></p>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>
        )}

        </div>
        {/* ── Περισσότερα (σπάνια πεδία) — πάντα διαθέσιμο, κλειστό ── */}
        <details className="group rounded-xl border border-border bg-card shadow-xs">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
            <span>
              <span className="text-(length:--fs-14) font-semibold">Περισσότερα</span>
              <span className="ml-2 text-(length:--fs-12) text-muted-foreground">Προσωπικό έργου · ειδικοί όροι{s.members.length || s.terms ? ` · ${[s.members.length ? `${s.members.length} άτομα` : null, s.terms ? 'όροι' : null].filter(Boolean).join(', ')}` : ''}</span>
            </span>
            <FiChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-4 px-4 pb-4">
            <div>
              <p className={lbl}><FiUsers className="mr-1.5 inline size-3.5 text-muted-foreground" aria-hidden />Προσωπικό έργου</p>
              <p className="mb-2 text-(length:--fs-12) text-muted-foreground">Παίρνουν τις εργασίες και τις εγγραφές ημερολογίου των πληρωμών (με πρόσκληση .ics).</p>
              <div className="flex flex-wrap gap-1.5">
                {staff.map((u) => {
                  const on = s.members.includes(u.id);
                  return (
                    <button key={u.id} type="button" disabled={ro} aria-pressed={on} onClick={() => up((p) => ({ members: on ? p.members.filter((x) => x !== u.id) : [...p.members, u.id] }))}
                      className={cn('min-h-9 cursor-pointer rounded-full border px-3 text-(length:--fs-12) transition-colors', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')}>
                      {on && <FiCheck className="mr-1 inline size-3" aria-hidden />}{u.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className={lbl} htmlFor="c-terms"><FiFileText className="mr-1.5 inline size-3.5 text-muted-foreground" aria-hidden />Ειδικοί όροι</Label>
                {!ro && <MicButton onText={(txt) => up((p) => ({ terms: p.terms ? `${p.terms.trimEnd()}\n${txt}` : txt }))} />}
              </div>
              <textarea id="c-terms" value={s.terms ?? ''} onChange={(e) => up({ terms: e.target.value || null })} rows={3} disabled={ro}
                placeholder="π.χ. Η μεταφορά υλικών μέχρι τον 2ο όροφο γίνεται από εμάς. Εγγύηση τοποθέτησης 2 έτη."
                className={textarea} aria-describedby="c-terms-hint" />
              <p id="c-terms-hint" className="text-(length:--fs-11) text-muted-foreground">Ό,τι γράψετε εδώ ενσωματώνεται υποχρεωτικά στα έγγραφα.</p>
            </div>
          </div>
        </details>

        {!ro && <RecipeLinesDialog open={fromRecipe} onOpenChange={setFromRecipe} onAdd={addFromRecipe} scope={s.offerScope} />}

      </div>

    </div>
    </NotesProvider>
  );
}

/**
 * Εναλλακτικές επιλογές της προσφοράς: ανά χώρο/εργασία η Α και η Β με τη διαφορά τιμής. Ο πελάτης
 * διαλέγει στην πύλη· εδώ το προσωπικό ορίζει την αρχική (ή καταγράφει ό,τι είπε ο πελάτης).
 */
function OptionsPanel({ groups, onChoose, disabled }: {
  groups: { key: string; label: string; a: string; b: string; netA: number; netB: number; chosen: OptionKey }[];
  onChoose: (group: string, o: OptionKey) => void; disabled?: boolean;
}) {
  return (
    <section aria-labelledby="c-options" className="rounded-lg border border-violet-200 bg-violet-50/40 p-3">
      <h3 id="c-options" className="flex items-center gap-2 text-(length:--fs-13) font-semibold"><FiShuffle className="size-3.5 text-violet-700" aria-hidden />Εναλλακτικές επιλογές · {groups.length}</h3>
      <p className="mt-0.5 text-(length:--fs-11) text-muted-foreground">Ο πελάτης διαλέγει Α ή Β στην πύλη πριν από την αποδοχή. Στα σύνολα, στο PDF και στο έργο μετράει μόνο η επιλεγμένη.</p>
      <ul className="mt-2 space-y-1.5">
        {groups.map((g) => {
          const diff = round2(g.netB - g.netA);
          return (
            <li key={g.key} className="grid gap-1.5 rounded-md bg-card p-2 ring-1 ring-border sm:grid-cols-[minmax(0,10rem)_1fr_1fr] sm:items-center">
              <span className="truncate text-(length:--fs-12) font-medium" title={g.label}>{g.label}</span>
              {(['A', 'B'] as const).map((o) => (
                <label key={o} className={cn('flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-2 text-(length:--fs-12)', g.chosen === o ? (o === 'A' ? 'border-sky-400 bg-sky-50' : 'border-violet-400 bg-violet-50') : 'border-border hover:bg-muted/50', disabled && 'cursor-default')}>
                  <input type="radio" name={`opt-${g.key}`} checked={g.chosen === o} onChange={() => onChoose(g.key, o)} disabled={disabled} className="accent-(--primary)" />
                  <span className={cn('rounded px-1 text-(length:--fs-11) font-bold', o === 'A' ? 'bg-sky-100 text-sky-800' : 'bg-violet-100 text-violet-800')}>{o === 'A' ? 'Α' : 'Β'}</span>
                  <span className="min-w-0 flex-1 truncate" title={o === 'A' ? g.a : g.b}>{o === 'A' ? g.a : g.b}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{eur(o === 'A' ? g.netA : g.netB)}</span>
                </label>
              ))}
              <span className="text-(length:--fs-11) text-muted-foreground sm:col-start-3 sm:text-right">Β {diff >= 0 ? '+' : '−'}{eur(Math.abs(diff))} καθαρά</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
