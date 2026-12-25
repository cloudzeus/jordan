'use client';

import * as React from 'react';
import { FiEdit3, FiLayers, FiLoader, FiAlertTriangle, FiPlus, FiMoreVertical, FiTrash2, FiArrowUp, FiArrowDown, FiGlobe, FiZap, FiCheck, FiX, FiRefreshCw, FiExternalLink, FiSearch } from 'react-icons/fi';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { confirmAction } from '@/components/ui/confirm-dialog';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TagChip } from '@/components/ui/tag-chip';
import { Field, FormSelect, RowHint, Segmented, fieldCls } from '@/components/admin/form-kit';
import { ItemMediaPanel } from '@/components/admin/item-media/item-media-panel';
import { ItemWebResearchDialog } from '@/components/admin/item-web-research-dialog';
import { ItemUnitSetupPanel, toSetup, type UnitFormValues, type UnitMeta } from '@/components/admin/item-unit-setup-panel';
import { checkUnitSetup, UNIT_FIELDS } from '@/lib/item-unit-setup';
import { matchOption, type IdentityField, type IdentityProposal } from '@/lib/item-web/identify-core';
import { createRegistryRowAction } from '@/app/admin/product-data/actions';

type Opt = { id: string; name: string };
type Options = { units: Opt[]; categories: Opt[]; groups: Opt[]; manufacturers: Opt[]; brands: Opt[]; vats: (Opt & { rate: number | null })[] };

type Rec = {
  mtrl: number; code: string; isService: boolean; object: 'ITEM' | 'SERVICE';
  name: string | null; name2: string | null; code1: string | null; code2: string | null; remarks: string | null;
  isActive: boolean; vat: string | null; category: string | null; group: string | null;
  manufacturer: string | null; brand: string | null; unit1: string | null;
  unit2: string | null; ratio2: number; strict2: boolean;
  unitBuy: string | null; buyRatio: number; buyStrict: boolean;
  unitSell: string | null; sellRatio: number; sellStrict: boolean;
  priceRetail: number; priceWholesale: number; weight: number; grossWeight: number; volume: number;
  dim1: number; dim2: number; dim3: number;
};

type LastPurchase = { unitCost: number; date: string; fincode: string } | null;

/** Τα πεδία σε μορφή φόρμας: αριθμοί ως κείμενο (ελληνική υποδιαστολή), λίστες ως id ή ''. */
type Form = Record<keyof Omit<Rec, 'mtrl' | 'isService' | 'object'>, string | boolean>;

const NONE = '__none__';
const NUMERIC = ['ratio2', 'buyRatio', 'sellRatio', 'priceRetail', 'priceWholesale', 'weight', 'grossWeight', 'volume', 'dim1', 'dim2', 'dim3'] as const;
/** Πεδία που έχει μόνο το είδος (όχι η υπηρεσία). */
const ITEM_ONLY = ['unit2', 'ratio2', 'strict2', 'unitBuy', 'buyRatio', 'buyStrict', 'unitSell', 'sellRatio', 'sellStrict', 'manufacturer', 'brand', 'weight', 'grossWeight', 'volume', 'dim1', 'dim2', 'dim3'];

type Attr = { name: string; value: string; unit: string };
/** Συνηθισμένα χαρακτηριστικά για προτάσεις (ο χρήστης γράφει ό,τι θέλει). */
const ATTR_SUGGESTIONS = ['Χρώμα', 'Υλικό', 'Φινίρισμα', 'Διάσταση πλακιδίου', 'Πάχος', 'Αντιολισθηρότητα', 'Χρήση', 'Χώρα προέλευσης', 'Συσκευασία', 'Τεμάχια ανά κιβώτιο', 'm² ανά κιβώτιο', 'Εγγύηση'];
const normAttrs = (a: Attr[]) => a.map((x) => ({ name: x.name.trim(), value: x.value.trim(), unit: x.unit.trim() })).filter((x) => x.name || x.value || x.unit);
const LABEL: Record<string, string> = {
  code: 'Κωδικός', name: 'Περιγραφή', name2: 'Περιγραφή 2', code1: 'Barcode / EAN', code2: 'Κωδ. εργοστασίου',
  remarks: 'Παρατηρήσεις', isActive: 'Ενεργό', vat: 'ΦΠΑ', category: 'Εμπορική κατηγορία', group: 'Ομάδα',
  manufacturer: 'Κατασκευαστής', brand: 'Μάρκα', unit1: 'Βασική μονάδα', unitBuy: 'Μονάδα αγορών',
  buyRatio: 'Σχέση αγορών', unitSell: 'Μονάδα πώλησης', sellRatio: 'Σχέση πώλησης',
  unit2: 'Μ.Μ.2', ratio2: 'Σχέση Μ.Μ.2', strict2: 'Αυστηρή Μ.Μ.2', buyStrict: 'Αυστηρή αγορών', sellStrict: 'Αυστηρή πώλησης',
  priceRetail: 'Τιμή λιανικής', priceWholesale: 'Τιμή χονδρικής', weight: 'Καθαρό βάρος', grossWeight: 'Μικτό βάρος', volume: 'Όγκος', dim1: 'Μήκος', dim2: 'Πλάτος', dim3: 'Ύψος',
};

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const fmtNum = (n: number) => (n ? n.toLocaleString('el-GR', { maximumFractionDigits: 6, useGrouping: false }) : '');
/** «1.234,5» ή «1234.5» → 1234.5 · κενό → 0 · άκυρο → NaN. */
function parseNum(v: string): number {
  const s = v.trim().replace(/\s/g, '');
  if (!s) return 0;
  return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
}

/** Τα πεδία μονάδων της φόρμας στη μορφή του πάνελ. */
function unitValues(f: Form): UnitFormValues {
  const s = (k: keyof Form) => String(f[k] ?? '');
  return {
    unit1: s('unit1'), unit2: s('unit2'), ratio2: s('ratio2'), strict2: !!f.strict2,
    unitBuy: s('unitBuy'), buyRatio: s('buyRatio'), buyStrict: !!f.buyStrict,
    unitSell: s('unitSell'), sellRatio: s('sellRatio'), sellStrict: !!f.sellStrict,
  };
}

const strip = (s: string) => s.toLocaleLowerCase('el').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/**
 * Πέτρα ή πλακάκι για την 3D προβολή: από την ομάδα («Πέτρες») ή την περιγραφή. Η πλάκα παίρνει τις
 * διαστάσεις του είδους (Διάσταση 1/2/3, σε εκατοστά) — αλλιώς ενδεικτική.
 */
function sceneLoad(f: Form, r: Rec, o: Options): { load: 'boxes' | 'stones' | 'sacks'; slab: { l: number; w: number; t: number } | null } {
  const group = o.groups.find((g) => g.id === String(f.group))?.name ?? '';
  const isStone = /πετρ|stone|τραβερτ|travert/.test(strip(`${group} ${f.name ?? ''} ${r.name ?? ''}`)) && !/πλακακι|gres|porcel/.test(strip(String(f.name ?? '')));
  const cm = (k: keyof Form) => parseNum(String(f[k] ?? ''));
  const [l, w, t] = [cm('dim1'), cm('dim2'), cm('dim3')];
  // Κόλλες, τσιμέντα, κονιάματα, στόκοι, αρμόστοκοι, σοβάδες, χρωστικές σκόνες → σακιά.
  const isSack = /κολλ|τσιμεντ|κονιαμ|στοκ|αρμο|σοβα|μπετ|glue|adhesive|cement|mortar|grout/.test(strip(`${f.name ?? ''} ${r.name ?? ''}`));
  return { load: isSack ? 'sacks' : isStone ? 'stones' : 'boxes', slab: l > 0 && w > 0 ? { l: l / 100, w: w / 100, t: (t > 0 ? t : 2) / 100 } : null };
}

/** Λεζάντα ομάδας πεδίων: ουδέτερο γκρι + τρίχα. Το χρώμα μένει για ό,τι σημαίνει κάτι. */
function Group({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="col-span-12 mt-2 flex items-center gap-2 text-(length:--fs-10) font-semibold uppercase tracking-[0.07em] text-muted-foreground first:mt-0">
      {children}<span aria-hidden className="h-px flex-1 bg-border" />{aside}
    </div>
  );
}

const TAB_TRIGGER = cn(
  'h-9! flex-none cursor-pointer gap-1.5 rounded-none px-2.5 text-(length:--fs-12) text-muted-foreground',
  'hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-sisyphus-600!',
  'after:bg-sisyphus-600 after:h-[2px]! after:bottom-0! dark:data-[state=active]:text-sisyphus-300! dark:after:bg-sisyphus-300',
);
/** Μετρητής δίπλα στον τίτλο του tab — σκέτος αριθμός, χωρίς χρώμα. */
function TabCount({ n }: { n: number }) {
  if (!n) return null;
  return <span className="rounded-full bg-muted px-1.5 text-(length:--fs-10) tabular-nums text-muted-foreground group-data-[state=active]/t:bg-sisyphus-100 dark:group-data-[state=active]/t:bg-sisyphus-500/20">{n}</span>;
}

/** Μία τιμή της στήλης ταυτότητας: ετικέτα από πάνω, αριθμός από κάτω. */
function Figure({ label, children, tone }: { label: string; children: React.ReactNode; tone?: 'ok' | 'bad' }) {
  return (
    <div className="bg-card px-2 py-1.5">
      <dt className="text-(length:--fs-10) text-muted-foreground">{label}</dt>
      <dd className={cn('text-(length:--fs-14) font-semibold tabular-nums tracking-tight',
        tone === 'ok' && 'text-emerald-700 dark:text-emerald-300', tone === 'bad' && 'text-destructive')}>{children}</dd>
    </div>
  );
}
const NIL = <span className="text-(length:--fs-13) font-normal text-muted-foreground">—</span>;

function toForm(r: Rec): Form {
  const f: Partial<Form> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === 'mtrl' || k === 'isService' || k === 'object') continue;
    f[k as keyof Form] = typeof v === 'boolean' ? v : typeof v === 'number' ? fmtNum(v) : (v ?? '');
  }
  return f as Form;
}

/** Οι τιμές της φόρμας στη μορφή του API· `null` για κενές λίστες/κείμενα. */
function fromForm(f: Form): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if ((NUMERIC as readonly string[]).includes(k)) out[k] = parseNum(String(v));
    else if (typeof v === 'boolean') out[k] = v;
    else out[k] = String(v).trim() === '' ? null : String(v).trim();
  }
  return out;
}

/** Λίστα με επιλογή «— χωρίς —» για τα προαιρετικά πεδία (το form-kit δεν έχει «κενό»). */
function OptSelect({ id, value, onChange, opts, optional, invalid }: {
  id: string; value: string; onChange: (v: string) => void; opts: Opt[]; optional?: boolean; invalid?: boolean;
}) {
  // Τρέχουσα τιμή που δεν υπάρχει στο τοπικό μητρώο: φαίνεται ως «#id», ώστε να μη χαθεί σιωπηλά.
  const all = value && !opts.some((o) => o.id === value) ? [{ id: value, name: `#${value} (εκτός μητρώου)` }, ...opts] : opts;
  return (
    <FormSelect
      id={id}
      value={value || (optional ? NONE : '')}
      onChange={(v) => onChange(v === NONE ? '' : v)}
      opts={optional ? [{ id: NONE, name: '— χωρίς —' }, ...all] : all}
      invalid={invalid}
    />
  );
}

export function ItemEditDialog({ mtrl, open, onOpenChange, onSaved }: {
  mtrl: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}) {
  const [rec, setRec] = React.useState<Rec | null>(null);
  const [opts, setOpts] = React.useState<Options | null>(null);
  const [lastBuy, setLastBuy] = React.useState<LastPurchase>(null);
  const [form, setForm] = React.useState<Form | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  // Το SoftOne αρνήθηκε αλλαγή Μ.Μ.2 (είδος με παραστατικά) → προτείνεται η εγκεκριμένη αλλαγή μέσω script.
  const [unit2Locked, setUnit2Locked] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [attrs, setAttrs] = React.useState<Attr[]>([]);
  const [attrsOrig, setAttrsOrig] = React.useState<Attr[]>([]);
  const [unitsMeta, setUnitsMeta] = React.useState<UnitMeta[]>([]);
  const [hasMovements, setHasMovements] = React.useState<boolean | null>(null);
  const [tab, setTab] = React.useState('info');
  const [media, setMedia] = React.useState<{ count: number; thumb: string | null }>({ count: 0, thumb: null });
  const [research, setResearch] = React.useState(false);
  const [alts, setAlts] = React.useState<{ code: string; name: string; qty: number }[] | null>(null);
  // Πρόταση AI: ζει μόνο στην οθόνη μέχρι ο χρήστης να πατήσει «Χρήση».
  const [ai, setAi] = React.useState<{ field: 'name2' | 'remarks'; text: string } | null>(null);
  const [aiBusy, setAiBusy] = React.useState<'name2' | 'remarks' | null>(null);
  const [aiError, setAiError] = React.useState<string | null>(null);
  // Ταυτοποίηση από το web: ζει μόνο στην οθόνη — κάθε πεδίο μπαίνει στη φόρμα μόνο με «Χρήση»,
  // και η φόρμα σώζεται στο SoftOne με το δικό της κουμπί.
  const [ident, setIdent] = React.useState<{ note: string; proposals: IdentityProposal[]; group: Opt | null } | null>(null);
  const [identBusy, setIdentBusy] = React.useState(false);
  const [used, setUsed] = React.useState<Set<string>>(new Set());
  const [newCode, setNewCode] = React.useState<Record<string, string>>({});
  const [regBusy, setRegBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!mtrl) return;
    setRec(null); setForm(null); setLoadError(null); setSaveError(null);
    try {
      // Παράλληλα: καρτέλα (SoftOne), χαρακτηριστικά (βάση) και τελευταία τιμή αγοράς (αργή — δεν την περιμένουμε).
      setLastBuy(null);
      void fetch(`/api/admin/softone/items/${mtrl}/last-purchase`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setLastBuy(d.lastPurchase ?? null); }).catch(() => null);
      const attrsP = fetch(`/api/admin/items/${mtrl}/attributes`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { attributes: [] })).catch(() => ({ attributes: [] }));
      const res = await fetch(`/api/admin/softone/items/${mtrl}/full?lp=0`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Αποτυχία ανάγνωσης από το SoftOne');
      setRec(body.record); setOpts(body.options); setForm(toForm(body.record));
      setUnitsMeta(body.unitsMeta ?? []); setHasMovements(body.hasMovements ?? null);
      // Χαρακτηριστικά: δικά μας δεδομένα — αποτυχία εδώ δεν μπλοκάρει την καρτέλα του SoftOne.
      const ar = await attrsP;
      const list: Attr[] = (ar.attributes ?? []).map((a: { name: string; value: string; unit: string | null }) => ({ name: a.name, value: a.value, unit: a.unit ?? '' }));
      setAttrs(list); setAttrsOrig(list);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [mtrl]);

  /** Μετρητής και μικρογραφία για τη στήλη ταυτότητας — ξαναδιαβάζεται σε κάθε αλλαγή tab. */
  const loadMedia = React.useCallback(async () => {
    if (!mtrl) return;
    try {
      const res = await fetch(`/api/admin/items/${mtrl}/media`, { cache: 'no-store' });
      if (!res.ok) return;
      const body = await res.json();
      const list: { url: string; kind: string }[] = body.media ?? [];
      const img = list.find((m) => m.kind === 'IMAGE') ?? null;
      setMedia({ count: list.length, thumb: img?.url ?? null });
    } catch { /* η μικρογραφία είναι καλλωπισμός — σιωπηλή αποτυχία */ }
  }, [mtrl]);

  // Το load ξεκινά σε microtask: τα setState του γίνονται σε callback, όχι σύγχρονα στο σώμα του effect.
  React.useEffect(() => { if (open) void Promise.resolve().then(load); }, [open, load]);
  React.useEffect(() => { if (open) void Promise.resolve().then(loadMedia); }, [open, loadMedia]);
  // Εναλλακτικά είδη: ζωντανά από το SoftOne (MTRSUBSTITUTE) — αργή κλήση, δεν μπλοκάρει τη φόρμα.
  React.useEffect(() => {
    let alive = true;
    void Promise.resolve().then(async () => {
      if (!alive) return;
      if (!open || !mtrl) { setAlts(null); return; }
      try {
        const r = await fetch(`/api/admin/softone/items/${mtrl}/alternatives`, { cache: 'no-store' });
        const d = r.ok ? await r.json() : { alternatives: [] };
        if (alive) setAlts(d.alternatives ?? []);
      } catch { if (alive) setAlts([]); }
    });
    return () => { alive = false; };
  }, [open, mtrl]);
  // Κλείσιμο: η επόμενη φορά ανοίγει καθαρή, χωρίς περασμένη πρόταση AI.
  React.useEffect(() => {
    if (open) return;
    void Promise.resolve().then(() => { setTab('info'); setAi(null); setAiError(null); });
  }, [open]);

  const set = (k: keyof Form) => (v: string | boolean) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const text = (k: keyof Form) => ({
    value: String(form?.[k] ?? ''),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k)(e.target.value),
  });

  // Αλλαγές = πεδία που διαφέρουν από τη ζωντανή καρτέλα (μόνο αυτά φεύγουν στο SoftOne).
  const original = React.useMemo(() => (rec ? fromForm(toForm(rec)) : null), [rec]);
  const current = React.useMemo(() => (form ? fromForm(form) : null), [form]);
  const changes = React.useMemo(() => {
    if (!original || !current) return [] as string[];
    return Object.keys(current).filter((k) => {
      if (rec?.isService && ITEM_ONLY.includes(k)) return false;
      const a = original[k]; const b = current[k];
      return typeof a === 'number' || typeof b === 'number' ? Math.abs(Number(a) - Number(b)) > 1e-9 : a !== b;
    });
  }, [original, current, rec]);

  const errors = React.useMemo(() => {
    const e: Record<string, string> = {};
    if (!current) return e;
    if (!current.name) e.name = 'Η περιγραφή είναι υποχρεωτική.';
    if (!current.code) e.code = 'Ο κωδικός είναι υποχρεωτικός.';
    if (!current.unit1) e.unit1 = 'Υποχρεωτική.';
    if (!current.vat) e.vat = 'Υποχρεωτικό.';
    for (const k of NUMERIC) {
      const n = Number(current[k]);
      if (!Number.isFinite(n) || n < 0) e[k] = 'Μη έγκυρος αριθμός.';
    }
    // Μονάδες: οι κανόνες του lib/item-unit-setup — μόνο όταν αλλάζει κάτι σε αυτές (παλιές
    // ρυθμίσεις που δεν αγγίζονται δεν μπλοκάρουν άλλες αλλαγές· ο server κάνει τον ίδιο έλεγχο).
    if (!rec?.isService && form && changes.some((k) => (UNIT_FIELDS as readonly string[]).includes(k))) {
      const issues = checkUnitSetup(toSetup(unitValues(form))).filter((i) => i.level === 'error');
      if (issues.length) e.units = issues[0].message;
    }
    return e;
  }, [current, rec, form, changes]);
  const attrsChanged = JSON.stringify(normAttrs(attrs)) !== JSON.stringify(normAttrs(attrsOrig));
  const attrError = React.useMemo(() => {
    const list = normAttrs(attrs);
    if (list.some((a) => !a.name || !a.value)) return 'Κάθε χαρακτηριστικό χρειάζεται όνομα και τιμή.';
    const names = list.map((a) => a.name.toLocaleLowerCase('el'));
    if (new Set(names).size !== names.length) return 'Το ίδιο χαρακτηριστικό υπάρχει δύο φορές.';
    return null;
  }, [attrs]);
  const valid = Object.keys(errors).length === 0 && !attrError;
  const anyChange = changes.length > 0 || attrsChanged;
  const setAttr = (i: number, patch: Partial<Attr>) => setAttrs((a) => a.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const moveAttr = (i: number, dir: -1 | 1) => setAttrs((a) => { const b = [...a]; [b[i], b[i + dir]] = [b[i + dir], b[i]]; return b; });

  const save = async () => {
    if (!rec || !current || !anyChange || !valid) return;
    const parts = [
      changes.length ? `στο SoftOne (${rec.code}): ${changes.map((k) => LABEL[k] ?? k).join(', ')}` : '',
      attrsChanged ? `στην εφαρμογή: χαρακτηριστικά (${normAttrs(attrs).length})` : '',
    ].filter(Boolean);
    const ok = await confirmAction({
      title: changes.length ? 'Αποθήκευση στο SoftOne' : 'Αποθήκευση χαρακτηριστικών',
      message: `Θα αλλάξουν ${parts.join(' και ')}. Συνέχεια;`,
      confirmLabel: 'Αποθήκευση',
    });
    if (!ok) return;
    setBusy(true); setSaveError(null); setUnit2Locked(false);
    try {
      // Πρώτα τα χαρακτηριστικά (δικά μας, ασφαλή) — έτσι μια αποτυχία του SoftOne δεν τα χάνει.
      if (attrsChanged) {
        const ra = await fetch(`/api/admin/items/${rec.mtrl}/attributes`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attributes: normAttrs(attrs).map((a) => ({ ...a, unit: a.unit || null })) }),
        });
        const ba = await ra.json().catch(() => ({}));
        if (!ra.ok) throw new Error(ba.message || 'Η αποθήκευση των χαρακτηριστικών απέτυχε');
        setAttrsOrig(attrs);
        toast.success('Αποθηκεύτηκαν τα χαρακτηριστικά');
      }
      if (changes.length) {
        const payload = Object.fromEntries(changes.map((k) => [k, current[k]]));
        const res = await fetch(`/api/admin/softone/items/${rec.mtrl}/full`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (body.error === 'unit2_locked') setUnit2Locked(true);
          throw new Error(body.message || 'Η αποθήκευση απέτυχε');
        }
        toast.success(`Αποθηκεύτηκε στο SoftOne και επαληθεύτηκε: ${body.changed.map((c: { label: string }) => c.label).join(', ')}`);
      }
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      setSaveError((e as Error).message);
      // Μερική αποθήκευση: ξαναδιάβασε την καρτέλα ώστε η φόρμα να δείχνει την αλήθεια του SoftOne.
      void load();
    } finally {
      setBusy(false);
    }
  };

  /**
   * ΕΞΑΙΡΕΣΗ (εγκεκριμένη): Μ.Μ.2 μέσω του script του SoftOne, μετά οι υπόλοιπες αλλαγές από το επίσημο setData.
   * Ο server κάνει dry-run, εγγραφή, ανάγνωση και καταγραφή στο ιστορικό.
   */
  const applyUnit2ViaScript = async () => {
    if (!rec || !current) return;
    const unit2 = current.unit2 as string | null;
    if (!unit2) return;
    const ok = await confirmAction({
      title: 'Αλλαγή Μ.Μ.2 μέσω script',
      message: `Το SoftOne δεν αλλάζει τη Μ.Μ.2 μέσω Web Services επειδή το ${rec.code} έχει παραστατικά. Θα γραφτεί απευθείας η Μ.Μ.2 με σχέση ${current.ratio2} προς τη βασική (script με ελέγχους: καμία γραμμή με ποσότητα Μ.Μ.2, ίδια εταιρεία, έγκυρη μονάδα). Τα παλιά παραστατικά μένουν όπως είναι. Συνέχεια;`,
      confirmLabel: 'Αλλαγή Μ.Μ.2',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true); setSaveError(null);
    try {
      const res = await fetch(`/api/admin/softone/items/${rec.mtrl}/unit2`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unit2, ratio2: Number(current.ratio2), strict2: !!current.strict2 }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Η αλλαγή Μ.Μ.2 απέτυχε');
      toast.success('Η Μ.Μ.2 άλλαξε μέσω script και επαληθεύτηκε από το SoftOne');
      setUnit2Locked(false);
      // Οι υπόλοιπες αλλαγές (χωρίς Μ.Μ.2) από το επίσημο setData.
      const rest = changes.filter((k) => k !== 'unit2' && k !== 'ratio2' && k !== 'strict2');
      if (rest.length) {
        const r2 = await fetch(`/api/admin/softone/items/${rec.mtrl}/full`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(rest.map((k) => [k, current[k]]))),
        });
        const b2 = await r2.json().catch(() => ({}));
        if (!r2.ok) throw new Error(`Η Μ.Μ.2 άλλαξε, αλλά τα υπόλοιπα όχι: ${b2.message || 'σφάλμα'}`);
        toast.success(`Αποθηκεύτηκαν και: ${b2.changed.map((c: { label: string }) => c.label).join(', ')}`);
      }
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      setSaveError((e as Error).message);
      void load();
    } finally {
      setBusy(false);
    }
  };

  /** Σύνταξη περιγραφής από τα χαρακτηριστικά και την ταξινόμηση. Δεν γράφει τίποτα μόνη της. */
  const describe = async (field: 'name2' | 'remarks') => {
    if (!rec || !form || !opts || aiBusy) return;
    const nameOf = (list: Opt[], id: unknown) => list.find((o) => o.id === String(id))?.name ?? null;
    setAiBusy(field); setAiError(null); setAi(null);
    try {
      const res = await fetch(`/api/admin/items/${rec.mtrl}/describe`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: field === 'name2' ? 'short' : 'long',
          name: String(form.name || rec.name || ''),
          name2: String(form.name2 || '') || null,
          brand: nameOf(opts.brands, form.brand),
          manufacturer: nameOf(opts.manufacturers, form.manufacturer),
          category: nameOf(opts.categories, form.category),
          group: nameOf(opts.groups, form.group),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Η σύνταξη απέτυχε');
      setAi({ field, text: body.text });
    } catch (e) {
      setAiError((e as Error).message);
    } finally {
      setAiBusy(null);
    }
  };

  /** Η πρόταση της AI κάτω από το πεδίο: ο χρήστης τη δέχεται, τη ξαναζητά ή την πετά. */
  const aiDraft = (field: 'name2' | 'remarks') => {
    if (aiError && aiBusy === null && ai?.field !== field) return null;
    if (!ai || ai.field !== field) return null;
    return (
      <div className="mt-1 rounded-r-md border-l-2 border-violet-500 bg-violet-50/60 px-2 py-1.5 dark:bg-violet-500/10">
        <p className="text-(length:--fs-10) font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-300">
          Πρόταση · από τα χαρακτηριστικά του είδους
        </p>
        <p className="mt-0.5 text-(length:--fs-12) leading-snug">{ai.text}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Button type="button" size="sm" className="h-6 px-2 text-(length:--fs-11)" onClick={() => { set(field)(ai.text); setAi(null); }}>
            <FiCheck className="mr-1 size-3" aria-hidden /> Χρήση
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-(length:--fs-11)" onClick={() => void describe(field)}>
            <FiRefreshCw className="mr-1 size-3" aria-hidden /> Ξανά
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-(length:--fs-11)" onClick={() => setAi(null)}>
            <FiX className="mr-1 size-3" aria-hidden /> Άκυρο
          </Button>
        </div>
      </div>
    );
  };

  /** Κουμπί «Σύνταξη με AI» δίπλα στην ετικέτα του πεδίου. */
  const aiButton = (field: 'name2' | 'remarks', label: string) => (
    <button
      type="button" disabled={!!aiBusy} onClick={() => void describe(field)}
      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-300 bg-violet-50 px-1.5 py-px text-(length:--fs-10) font-semibold text-violet-700 transition-colors duration-150 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-500/20"
    >
      {aiBusy === field
        ? <FiLoader className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
        : <FiZap className="size-3" aria-hidden />}
      {aiBusy === field ? 'Σύνταξη…' : label}
    </button>
  );

  const IDENT_LABEL: Record<IdentityField, string> = {
    barcode: 'Barcode / EAN', factoryCode: 'Κωδ. εργοστασίου', brand: 'Μάρκα', manufacturer: 'Κατασκευαστής',
  };

  /** Αναζήτηση στο web για barcode, κωδ. εργοστασίου, μάρκα και κατασκευαστή. Δεν αλλάζει τίποτα μόνο του. */
  const identify = async () => {
    if (!mtrl) return;
    setIdentBusy(true); setIdent(null); setUsed(new Set());
    try {
      const res = await fetch(`/api/admin/softone/items/${mtrl}/identify`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Η αναζήτηση απέτυχε');
      setIdent({ note: body.note ?? '', proposals: body.proposals ?? [], group: body.group ?? null });
      if (!(body.proposals ?? []).length && !body.group) toast.info('Δεν βρέθηκαν στοιχεία ταυτότητας για αυτό το είδος.');
    } catch (e) { toast.error((e as Error).message); }
    finally { setIdentBusy(false); }
  };

  /** Η πρόταση μπαίνει στη φόρμα. Μάρκα/κατασκευαστής χρειάζονται αντιστοίχιση με το μητρώο. */
  const applyProposal = (p: IdentityProposal) => {
    if (p.field === 'barcode') set('code1')(p.value);
    else if (p.field === 'factoryCode') set('code2')(p.value);
    else {
      const field = p.field === 'brand' ? 'brand' : 'manufacturer';
      const hit = matchOption(p.value, (field === 'brand' ? opts?.brands : opts?.manufacturers) ?? []);
      if (!hit) return;
      set(field)(hit.id);
    }
    setUsed((prev) => new Set(prev).add(p.field));
  };

  /** Νέα μάρκα/κατασκευαστής στο SoftOne, και μετά επιλογή της στη φόρμα. */
  const createRegistry = async (p: IdentityProposal) => {
    const kind = p.field === 'brand' ? 'MTRMARK' : 'MTRMANFCTR';
    const code = (newCode[p.field] ?? '').trim();
    if (!code) { toast.error('Δώσε κωδικό για το μητρώο'); return; }
    setRegBusy(p.field);
    try {
      const r = await createRegistryRowAction(kind, { code, name: p.value, isActive: true });
      if (!r.ok) throw new Error(r.message);
      // Η λίστα της φόρμας ξαναδιαβάζεται από το SoftOne, ώστε η νέα τιμή να υπάρχει πραγματικά.
      const res = await fetch(`/api/admin/softone/items/${mtrl}/full?lp=0`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.options) {
        setOpts(body.options);
        const field = p.field === 'brand' ? 'brand' : 'manufacturer';
        const hit = matchOption(p.value, (field === 'brand' ? body.options.brands : body.options.manufacturers) as Opt[]);
        if (hit) { set(field)(hit.id); setUsed((prev) => new Set(prev).add(p.field)); }
      }
      toast.success(`${p.field === 'brand' ? 'Η μάρκα' : 'Ο κατασκευαστής'} «${p.value}» δημιουργήθηκε στο SoftOne`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setRegBusy(null); }
  };

  const err = (k: string) => (errors[k] ? errors[k] : null);

  /** Μικτό περιθώριο μιας τιμής έναντι της τελευταίας αγοράς. */
  const marginOf = (raw: unknown) => {
    const price = parseNum(String(raw ?? ''));
    const cost = lastBuy?.unitCost ?? 0;
    if (!(price > 0) || !(cost > 0)) return null;
    return { eu: price - cost, pct: ((price - cost) / price) * 100 };
  };
  const nameIn = (list: Opt[] | undefined, id: unknown) => list?.find((o) => o.id === String(id))?.name ?? null;
  const marginRetail = form ? marginOf(form.priceRetail) : null;
  const showMedia = !!rec && !rec.isService;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[92dvh] w-[96vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="flex-row items-center gap-2 border-b border-border px-3 py-2 pr-12">
          <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-lg bg-sisyphus-50 text-sisyphus-600 dark:bg-sisyphus-500/15 [&_svg]:size-3.5">
            <FiEdit3 />
          </span>
          <DialogTitle className="flex min-w-0 flex-1 items-baseline gap-2 text-(length:--fs-14)">
            {rec && <span className="shrink-0 font-mono text-(length:--fs-12) font-normal text-muted-foreground">{rec.code}</span>}
            <span className="truncate">{rec ? (rec.name ?? (rec.isService ? 'Υπηρεσία' : 'Είδος')) : 'Φόρτωση από το SoftOne…'}</span>
          </DialogTitle>
          <DialogDescription className="hidden shrink-0 items-center gap-1.5 text-(length:--fs-11) text-emerald-700 sm:flex dark:text-emerald-300">
            <span aria-hidden className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            ζωντανά από το SoftOne
          </DialogDescription>
          {form && (
            <Segmented
              ariaLabel="Κατάσταση" value={form.isActive ? 'on' : 'off'}
              onChange={(v) => set('isActive')(v === 'on')}
              options={[{ value: 'on', label: 'Ενεργό' }, { value: 'off', label: 'Ανενεργό' }]}
            />
          )}
        </DialogHeader>

        {loadError && (
          <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-destructive/30 bg-destructive/5 px-3 py-2 text-(length:--fs-12)">
            <FiAlertTriangle className="size-4 text-destructive" aria-hidden />
            <span className="flex-1">{loadError}</span>
            <Button size="sm" variant="outline" onClick={load}>Δοκιμή ξανά</Button>
          </div>
        )}

        {!form && !loadError && (
          <div className="space-y-3 p-4" aria-busy="true" aria-label="Φόρτωση">
            {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />)}
          </div>
        )}

        {form && rec && opts && (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:min-h-[34rem] md:flex-row md:overflow-hidden">
            {/* Στήλη ταυτότητας: ό,τι χρειάζεται να βλέπεις ΕΝΩ δουλεύεις, σε κάθε tab. */}
            <aside className="shrink-0 space-y-2.5 border-b border-border bg-muted/30 p-2.5 md:w-60 md:border-b-0 md:border-r">
              {showMedia && (
                media.thumb
                  ? <img src={media.thumb} alt="" className="aspect-[4/3] w-full rounded-lg border border-border bg-card object-contain" />
                  : <button type="button" onClick={() => setTab('media')} className="grid h-14 w-full cursor-pointer place-items-center rounded-lg border border-dashed border-border bg-card text-(length:--fs-11) text-muted-foreground transition-colors duration-150 hover:border-sisyphus-400 hover:text-foreground">Καμία φωτογραφία — προσθήκη</button>
              )}
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border">
                <Figure label="Τελ. αγορά">{lastBuy ? eur.format(lastBuy.unitCost) : NIL}</Figure>
                <Figure label="Περιθώριο" tone={marginRetail ? (marginRetail.eu < 0 ? 'bad' : 'ok') : undefined}>
                  {marginRetail ? `${marginRetail.pct.toLocaleString('el-GR', { maximumFractionDigits: 1 })}%` : NIL}
                </Figure>
                <Figure label="Λιανική">{parseNum(String(form.priceRetail)) > 0 ? eur.format(parseNum(String(form.priceRetail))) : NIL}</Figure>
                <Figure label="Χονδρική">{parseNum(String(form.priceWholesale)) > 0 ? eur.format(parseNum(String(form.priceWholesale))) : NIL}</Figure>
              </dl>
              {lastBuy && (
                <p className="text-(length:--fs-11) leading-snug text-muted-foreground">
                  Τελευταία αγορά <strong className="font-semibold text-foreground">{new Date(lastBuy.date).toLocaleDateString('el-GR', { timeZone: 'UTC' })}</strong> · {lastBuy.fincode}
                </p>
              )}
              {(() => {
                const chips = ([
                  [nameIn(opts.categories, form.category), '#0369A1'],
                  [nameIn(opts.groups, form.group), '#B45309'],
                  [nameIn(opts.manufacturers, form.manufacturer), '#475569'],
                  [nameIn(opts.brands, form.brand), '#7C3AED'],
                ] as const).filter(([n]) => !!n);
                if (!chips.length) return null;
                return (
                  <div>
                    <p className="mb-1 text-(length:--fs-10) font-semibold uppercase tracking-[0.07em] text-muted-foreground">Ταξινόμηση</p>
                    <div className="flex flex-wrap gap-1">
                      {chips.map(([n, c]) => <TagChip key={c} color={c} title={n!}>{n!}</TagChip>)}
                    </div>
                  </div>
                );
              })()}
            </aside>

            <Tabs value={tab} onValueChange={(v) => { setTab(v); if (showMedia) void loadMedia(); }} className="flex min-w-0 flex-1 flex-col gap-0 md:min-h-0">
              <TabsList variant="line" className="h-auto! min-h-9 w-full shrink-0 justify-start gap-0 rounded-none border-b border-border p-0">
                <TabsTrigger value="info" className={cn(TAB_TRIGGER, 'group/t')}>Στοιχεία</TabsTrigger>
                {showMedia && <TabsTrigger value="media" className={cn(TAB_TRIGGER, 'group/t')}>Πολυμέσα<TabCount n={media.count} /></TabsTrigger>}
                <TabsTrigger value="attrs" className={cn(TAB_TRIGGER, 'group/t')}>Χαρακτηριστικά<TabCount n={attrs.length} /></TabsTrigger>
                <TabsTrigger value="units" className={cn(TAB_TRIGGER, 'group/t')}>Μονάδες</TabsTrigger>
                {!rec.isService && <TabsTrigger value="alts" className={cn(TAB_TRIGGER, 'group/t')}>Εναλλακτικά<TabCount n={alts?.length ?? 0} /></TabsTrigger>}
                {!rec.isService && <TabsTrigger value="dims" className={cn(TAB_TRIGGER, 'group/t')}>Διαστάσεις</TabsTrigger>}
              </TabsList>

              <div className="min-w-0 flex-1 p-3 md:overflow-y-auto">
                {/* ΣΤΟΙΧΕΙΑ */}
                <TabsContent value="info" className="mt-0">
                  <div className="grid grid-cols-12 gap-x-3 gap-y-2">
                    <Group aside={
                      <button
                        type="button" disabled={identBusy} onClick={() => void identify()}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-1.5 py-px text-(length:--fs-10) font-semibold normal-case tracking-normal text-sky-700 transition-colors duration-150 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
                      >
                        {identBusy
                          ? <FiLoader className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
                          : <FiSearch className="size-3" aria-hidden />}
                        {identBusy ? 'Αναζήτηση…' : 'Συμπλήρωση από το web'}
                      </button>
                    }>Ταυτότητα</Group>
                    <Field label="Κωδικός" required htmlFor="it-code" className="col-span-12 sm:col-span-3" error={err('code')}>
                      <Input id="it-code" {...text('code')} className={cn(fieldCls, 'font-mono')} aria-invalid={!!err('code')} />
                    </Field>
                    <Field label="Περιγραφή" required htmlFor="it-name" className="col-span-12 sm:col-span-9" error={err('name')}>
                      <Input id="it-name" {...text('name')} maxLength={128} className={fieldCls} aria-invalid={!!err('name')} />
                    </Field>
                    <div className="col-span-12 grid min-w-0 content-start gap-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <label htmlFor="it-name2" className="truncate text-(length:--fs-12) font-medium text-muted-foreground">Περιγραφή 2</label>
                        {aiButton('name2', 'Σύνταξη με AI')}
                      </div>
                      <Input id="it-name2" {...text('name2')} maxLength={128} className={fieldCls} />
                      {aiDraft('name2')}
                    </div>
                    <Field label="Barcode / EAN" htmlFor="it-code1" className="col-span-12 sm:col-span-6">
                      <Input id="it-code1" {...text('code1')} maxLength={50} className={cn(fieldCls, 'font-mono')} />
                    </Field>
                    <Field label="Κωδ. εργοστασίου" htmlFor="it-code2" className="col-span-12 sm:col-span-6">
                      <Input id="it-code2" {...text('code2')} maxLength={50} className={cn(fieldCls, 'font-mono')} />
                    </Field>
                    {String(form.code) !== rec.code && (
                      <div className="col-span-12"><RowHint tone="warn">Αλλαγή κωδικού: ελέγχεται η μάσκα και η μοναδικότητα σε όλο το μητρώο του SoftOne.</RowHint></div>
                    )}

                    {ident && (
                      <div className="col-span-12 rounded-lg border border-sky-200 bg-sky-50/60 p-2 dark:border-sky-500/30 dark:bg-sky-500/5">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="text-(length:--fs-11) font-semibold text-sky-800 dark:text-sky-300">Βρέθηκαν στο web</span>
                          <button type="button" onClick={() => setIdent(null)} className="cursor-pointer text-(length:--fs-11) text-muted-foreground hover:text-foreground">Κλείσιμο</button>
                        </div>
                        {ident.note && <p className="mb-1.5 text-(length:--fs-11) leading-snug text-muted-foreground">{ident.note}</p>}
                        {!ident.proposals.length && !ident.group && (
                          <p className="text-(length:--fs-12) text-muted-foreground">Δεν βρέθηκε τίποτα με αρκετή βεβαιότητα για αυτή την παραλλαγή.</p>
                        )}
                        <ul className="space-y-1.5">
                          {ident.proposals.map((p) => {
                            const isReg = p.field === 'brand' || p.field === 'manufacturer';
                            const list = p.field === 'brand' ? opts.brands : opts.manufacturers;
                            const hit = isReg ? matchOption(p.value, list) : null;
                            const done = used.has(p.field);
                            return (
                              <li key={p.field} className="rounded-md border border-sky-200/80 bg-background p-2 dark:border-sky-500/25">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="text-(length:--fs-11) text-muted-foreground">{IDENT_LABEL[p.field]}</span>
                                  <strong className={cn('text-(length:--fs-13)', p.field === 'barcode' || p.field === 'factoryCode' ? 'font-mono' : '')}>{p.value}</strong>
                                  <span className="flex-1" />
                                  {done ? (
                                    <span className="inline-flex items-center gap-1 text-(length:--fs-11) font-medium text-emerald-700 dark:text-emerald-300">
                                      <FiCheck className="size-3" aria-hidden /> Μπήκε στη φόρμα
                                    </span>
                                  ) : isReg && !hit ? (
                                    <span className="inline-flex items-center gap-1">
                                      <Input
                                        value={newCode[p.field] ?? ''} onChange={(e) => setNewCode((v) => ({ ...v, [p.field]: e.target.value }))}
                                        placeholder="κωδικός" maxLength={32} aria-label={`Κωδικός για ${p.value}`}
                                        className="h-6 w-24 text-(length:--fs-11) md:text-(length:--fs-11)"
                                      />
                                      <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-(length:--fs-11)" disabled={regBusy === p.field} onClick={() => void createRegistry(p)}>
                                        {regBusy === p.field ? <FiLoader className="mr-1 size-3 animate-spin motion-reduce:animate-none" aria-hidden /> : <FiPlus className="mr-1 size-3" aria-hidden />}
                                        Προσθήκη στο SoftOne
                                      </Button>
                                    </span>
                                  ) : (
                                    <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-(length:--fs-11)" onClick={() => applyProposal(p)}>
                                      <FiCheck className="mr-1 size-3" aria-hidden /> Χρήση
                                    </Button>
                                  )}
                                </div>
                                <p className="mt-1 text-(length:--fs-11) leading-snug text-muted-foreground">«{p.evidence}»</p>
                                <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-(length:--fs-11) text-sky-700 underline-offset-2 hover:underline dark:text-sky-300">
                                  <span className="truncate">{p.sourceTitle}</span><FiExternalLink className="size-3 shrink-0" aria-hidden />
                                </a>
                                {isReg && !hit && !done && (
                                  <p className="mt-1 text-(length:--fs-11) leading-snug text-amber-700 dark:text-amber-300">
                                    Δεν υπάρχει στο μητρώο. Δώσε σύντομο κωδικό και θα δημιουργηθεί στο SoftOne.
                                  </p>
                                )}
                              </li>
                            );
                          })}
                          {ident.group && (
                            <li className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-sky-200/80 bg-background p-2 dark:border-sky-500/25">
                              <span className="text-(length:--fs-11) text-muted-foreground">Ομάδα</span>
                              <strong className="text-(length:--fs-13)">{ident.group.name}</strong>
                              <span className="flex-1" />
                              {used.has('group') ? (
                                <span className="inline-flex items-center gap-1 text-(length:--fs-11) font-medium text-emerald-700 dark:text-emerald-300"><FiCheck className="size-3" aria-hidden /> Μπήκε στη φόρμα</span>
                              ) : (
                                <Button
                                  type="button" size="sm" variant="outline" className="h-6 px-2 text-(length:--fs-11)"
                                  onClick={() => { set('group')(ident.group!.id); setUsed((prev) => new Set(prev).add('group')); }}
                                >
                                  <FiCheck className="mr-1 size-3" aria-hidden /> Χρήση
                                </Button>
                              )}
                            </li>
                          )}
                        </ul>
                        <p className="mt-1.5 text-(length:--fs-11) text-muted-foreground">
                          Τίποτα δεν αποθηκεύεται μέχρι να πατήσεις «Αποθήκευση στο SoftOne».
                        </p>
                      </div>
                    )}

                    <Group>Ταξινόμηση</Group>
                    <Field label="Εμπορική κατηγορία" htmlFor="it-cat" className="col-span-12 sm:col-span-4">
                      <OptSelect id="it-cat" value={String(form.category)} onChange={set('category')} opts={opts.categories} optional />
                    </Field>
                    <Field label="Ομάδα" htmlFor="it-grp" className="col-span-12 sm:col-span-4">
                      <OptSelect id="it-grp" value={String(form.group)} onChange={set('group')} opts={opts.groups} optional />
                    </Field>
                    <Field label="Κατηγορία ΦΠΑ" required htmlFor="it-vat" className="col-span-12 sm:col-span-4" error={err('vat')}>
                      <OptSelect id="it-vat" value={String(form.vat)} onChange={set('vat')} opts={opts.vats} invalid={!!err('vat')} />
                    </Field>
                    {!rec.isService && (
                      <>
                        <Field label="Κατασκευαστής" htmlFor="it-man" className="col-span-12 sm:col-span-4">
                          <OptSelect id="it-man" value={String(form.manufacturer)} onChange={set('manufacturer')} opts={opts.manufacturers} optional />
                        </Field>
                        <Field label="Μάρκα" htmlFor="it-brand" className="col-span-12 sm:col-span-4">
                          <OptSelect id="it-brand" value={String(form.brand)} onChange={set('brand')} opts={opts.brands} optional />
                        </Field>
                      </>
                    )}

                    <Group>Τιμές</Group>
                    <Field label="Τιμή λιανικής (€)" htmlFor="it-pr" className="col-span-6 sm:col-span-3" error={err('priceRetail')}>
                      <Input id="it-pr" inputMode="decimal" {...text('priceRetail')} placeholder="0,00" className={cn(fieldCls, 'tabular-nums')} aria-invalid={!!err('priceRetail')} />
                    </Field>
                    <Field label="Τιμή χονδρικής (€)" htmlFor="it-pw" className="col-span-6 sm:col-span-3" error={err('priceWholesale')}>
                      <Input id="it-pw" inputMode="decimal" {...text('priceWholesale')} placeholder="0,00" className={cn(fieldCls, 'tabular-nums')} aria-invalid={!!err('priceWholesale')} />
                    </Field>
                    {(() => {
                      const mw = marginOf(form.priceWholesale);
                      if (!marginRetail && !mw) return null;
                      const part = (label: string, m: { eu: number; pct: number } | null) => m && (
                        <span className={m.eu < 0 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-300'}>
                          {label}: <strong className="tabular-nums">{m.eu >= 0 ? '+' : '−'}{eur.format(Math.abs(m.eu)).replace('€', '').trim()} € ({m.pct.toLocaleString('el-GR', { maximumFractionDigits: 1 })}%)</strong>
                        </span>
                      );
                      return (
                        <div className="col-span-12 sm:col-span-6 sm:self-end">
                          <RowHint tone={(marginRetail && marginRetail.eu < 0) || (mw && mw.eu < 0) ? 'bad' : 'ok'}>
                            Μικτό περιθώριο ανά μονάδα (vs {eur.format(lastBuy?.unitCost ?? 0)}): {[part('λιανική', marginRetail), part('χονδρική', mw)].filter(Boolean).map((el, i, a) => <React.Fragment key={i}>{el}{i < a.length - 1 ? ' · ' : ''}</React.Fragment>)}
                          </RowHint>
                        </div>
                      );
                    })()}

                    <Group aside={aiButton('remarks', 'Σύνταξη με AI')}>Παρατηρήσεις</Group>
                    <div className="col-span-12">
                      <textarea
                        id="it-rem" rows={3} maxLength={2000} {...text('remarks')} aria-label="Παρατηρήσεις"
                        className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-(length:--fs-13) outline-hidden focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                      />
                      {aiDraft('remarks')}
                    </div>
                    {aiError && <div className="col-span-12"><RowHint tone="bad">{aiError}</RowHint></div>}
                  </div>
                </TabsContent>

                {/* ΦΩΤΟΓΡΑΦΙΕΣ — το ίδιο πάνελ που χρησιμοποιεί και η ανάπτυξη γραμμής */}
                {showMedia && <TabsContent value="media" className="mt-0"><ItemMediaPanel mtrl={rec.mtrl} canManage /></TabsContent>}

                {/* ΧΑΡΑΚΤΗΡΙΣΤΙΚΑ */}
                <TabsContent value="attrs" className="mt-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="mr-auto text-(length:--fs-11) text-muted-foreground">Αποθηκεύονται στην εφαρμογή, όχι στο SoftOne.</p>
                    {!rec.isService && (
                      <Button type="button" variant="outline" size="sm" onClick={() => setResearch(true)}>
                        <FiGlobe className="mr-1 size-3.5" aria-hidden /> Αναζήτηση στο web
                      </Button>
                    )}
                  </div>
                  <datalist id="attr-names">{ATTR_SUGGESTIONS.map((n) => <option key={n} value={n} />)}</datalist>
                  {attrs.length === 0 && (
                    <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-(length:--fs-12) text-muted-foreground">
                      Κανένα χαρακτηριστικό. Πρόσθεσε π.χ. «Χρώμα: Λευκό» ή «Πάχος: 10 mm» — ή άφησε την αναζήτηση web να τα βρει με πηγή.
                    </p>
                  )}
                  {attrs.map((a, i) => (
                    <div key={i} className="grid grid-cols-12 items-end gap-x-2 gap-y-1">
                      <Field label={i === 0 ? 'Όνομα' : ''} htmlFor={`at-n-${i}`} className="col-span-12 sm:col-span-4">
                        <Input id={`at-n-${i}`} list="attr-names" value={a.name} onChange={(e) => setAttr(i, { name: e.target.value })} maxLength={80} placeholder="π.χ. Χρώμα" className={fieldCls} aria-label={`Όνομα χαρακτηριστικού ${i + 1}`} />
                      </Field>
                      <Field label={i === 0 ? 'Τιμή' : ''} htmlFor={`at-v-${i}`} className="col-span-7 sm:col-span-5">
                        <Input id={`at-v-${i}`} value={a.value} onChange={(e) => setAttr(i, { value: e.target.value })} maxLength={300} placeholder="π.χ. Λευκό" className={fieldCls} aria-label={`Τιμή χαρακτηριστικού ${i + 1}`} />
                      </Field>
                      <Field label={i === 0 ? 'Μονάδα' : ''} htmlFor={`at-u-${i}`} className="col-span-3 sm:col-span-2">
                        <Input id={`at-u-${i}`} value={a.unit} onChange={(e) => setAttr(i, { unit: e.target.value })} maxLength={20} placeholder="mm" className={fieldCls} aria-label={`Μονάδα χαρακτηριστικού ${i + 1}`} />
                      </Field>
                      <div className="col-span-2 flex justify-end sm:col-span-1">
                        {/* Οι ενέργειες ζουν ΠΑΝΤΑ σε dropdown (κανόνας του project). */}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
                            aria-label={`Ενέργειες για χαρακτηριστικό ${a.name || i + 1}`}
                          >
                            <FiMoreVertical className="size-4" aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem className="cursor-pointer gap-2 text-(length:--fs-12)" disabled={i === 0} onSelect={() => moveAttr(i, -1)}>
                              <FiArrowUp className="size-3.5" aria-hidden /> Μετακίνηση πάνω
                            </DropdownMenuItem>
                            <DropdownMenuItem className="cursor-pointer gap-2 text-(length:--fs-12)" disabled={i === attrs.length - 1} onSelect={() => moveAttr(i, 1)}>
                              <FiArrowDown className="size-3.5" aria-hidden /> Μετακίνηση κάτω
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" className="cursor-pointer gap-2 text-(length:--fs-12)" onSelect={() => setAttrs((x) => x.filter((_, j) => j !== i))}>
                              <FiTrash2 className="size-3.5" aria-hidden /> Αφαίρεση
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setAttrs((x) => [...x, { name: '', value: '', unit: '' }])}>
                      <FiPlus className="mr-1 size-3.5" aria-hidden /> Προσθήκη χαρακτηριστικού
                    </Button>
                    {attrError && <RowHint tone="bad">{attrError}</RowHint>}
                  </div>
                </TabsContent>

                {/* ΜΟΝΑΔΕΣ — κρατά το δικό του τόνο: αλλάζει τι γράφεται στα παραστατικά */}
                <TabsContent value="units" className="mt-0">
                  <ItemUnitSetupPanel
                    value={unitValues(form)}
                    onChange={(patch) => setForm((f) => (f ? { ...f, ...patch } : f))}
                    opts={opts.units} meta={unitsMeta} originalUnit1={rec.unit1} hasMovements={hasMovements} isService={rec.isService}
                    scene={sceneLoad(form, rec, opts)}
                  />
                </TabsContent>

                {/* ΕΝΑΛΛΑΚΤΙΚΑ ΕΙΔΗ — ζωντανά από το SoftOne (MTRSUBSTITUTE), μόνο ανάγνωση */}
                {!rec.isService && (
                  <TabsContent value="alts" className="mt-0">
                    {alts === null && <div className="h-20 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-label="Φόρτωση" />}
                    {alts?.length === 0 && (
                      <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-(length:--fs-12) text-muted-foreground">
                        Κανένα εναλλακτικό είδος στο SoftOne.
                      </p>
                    )}
                    {!!alts?.length && (
                      <table className="w-full border-collapse">
                        <thead>
                          <tr>
                            <th className="border-b border-border px-2 py-1.5 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground">Κωδικός</th>
                            <th className="border-b border-border px-2 py-1.5 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground">Περιγραφή</th>
                            <th className="w-20 border-b border-border px-2 py-1.5 text-right text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground">Ποσότητα</th>
                          </tr>
                        </thead>
                        <tbody>
                          {alts.map((a, i) => (
                            <tr key={`${a.code}-${i}`}>
                              <td className="border-b border-border/60 px-2 py-1.5 font-mono text-(length:--fs-12)">{a.code || '—'}</td>
                              <td className="border-b border-border/60 px-2 py-1.5 text-(length:--fs-12)">{a.name || '—'}</td>
                              <td className="border-b border-border/60 px-2 py-1.5 text-right text-(length:--fs-12) tabular-nums">{a.qty.toLocaleString('el-GR', { maximumFractionDigits: 2 })}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <RowHint>Διαβάζονται ζωντανά από το SoftOne. Η προσθήκη και η αφαίρεση γίνονται προς το παρόν στο SoftOne — η εγγραφή σε πίνακα-παιδί δεν έχει επαληθευτεί ακόμη ζωντανά.</RowHint>
                  </TabsContent>
                )}

                {/* ΔΙΑΣΤΑΣΕΙΣ */}
                {!rec.isService && (
                  <TabsContent value="dims" className="mt-0">
                    <div className="grid grid-cols-12 gap-x-3 gap-y-2">
                      <Group>Διαστάσεις</Group>
                      {([['dim1', 'Μήκος'], ['dim2', 'Πλάτος'], ['dim3', 'Ύψος']] as const).map(([k, label]) => (
                        <Field key={k} label={label} htmlFor={`it-${k}`} className="col-span-4" error={err(k)}>
                          <Input id={`it-${k}`} inputMode="decimal" {...text(k)} placeholder="0" className={cn(fieldCls, 'tabular-nums')} aria-invalid={!!err(k)} />
                        </Field>
                      ))}
                      <Group>Βάρος και όγκος</Group>
                      <Field label="Καθαρό βάρος (kg)" htmlFor="it-w" className="col-span-4" error={err('weight')}>
                        <Input id="it-w" inputMode="decimal" {...text('weight')} placeholder="0" className={cn(fieldCls, 'tabular-nums')} aria-invalid={!!err('weight')} />
                      </Field>
                      <Field label="Μικτό βάρος (kg)" htmlFor="it-gw" className="col-span-4" error={err('grossWeight')}>
                        <Input id="it-gw" inputMode="decimal" {...text('grossWeight')} placeholder="0" className={cn(fieldCls, 'tabular-nums')} aria-invalid={!!err('grossWeight')} />
                      </Field>
                      <Field label="Όγκος" htmlFor="it-v" className="col-span-4" error={err('volume')}>
                        <Input id="it-v" inputMode="decimal" {...text('volume')} placeholder="0" className={cn(fieldCls, 'tabular-nums')} aria-invalid={!!err('volume')} />
                      </Field>
                      <div className="col-span-12">
                        <RowHint>Οι διαστάσεις γράφονται στη μονάδα που χρησιμοποιεί η εταιρία (π.χ. εκατοστά). Αποθηκεύονται στο SoftOne (Διάσταση 1/2/3, Μάζα, Μικτό βάρος, Όγκος).</RowHint>
                      </div>
                    </div>
                  </TabsContent>
                )}

                {saveError && (
                  <p role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-(length:--fs-12) text-destructive">
                    {saveError}
                  </p>
                )}
                {unit2Locked && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-(length:--fs-12) text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                    <FiAlertTriangle className="size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1">Το SoftOne ζητά επιβεβαίωση για αλλαγή Μ.Μ.2 σε είδος με παραστατικά — μέσω Web Services δεν γίνεται. Διαχειριστές μπορούν να την περάσουν με το εγκεκριμένο script.</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-amber-100 dark:hover:bg-amber-500/20" aria-label="Ενέργειες Μ.Μ.2"><FiMoreVertical className="size-4" aria-hidden /></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-60">
                        <DropdownMenuItem className="cursor-pointer gap-2 text-(length:--fs-12)" disabled={busy} onSelect={() => void applyUnit2ViaScript()}><FiLayers className="size-3.5" aria-hidden /> Αλλαγή Μ.Μ.2 μέσω script</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </div>
            </Tabs>
          </div>
        )}

        <DialogFooter className="mx-0 mb-0 items-center gap-2 border-t border-border bg-card px-3 py-2">
          <span className="mr-auto truncate text-(length:--fs-11) text-muted-foreground" aria-live="polite">
            {!anyChange ? 'Καμία αλλαγή' : [...changes.map((k) => LABEL[k] ?? k), ...(attrsChanged ? ['Χαρακτηριστικά'] : [])].join(', ')}
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Άκυρο</Button>
          <Button onClick={save} disabled={busy || !anyChange || !valid}>
            {busy && <FiLoader className="mr-1.5 size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
            {busy ? 'Αποστολή…' : changes.length ? 'Αποθήκευση στο SoftOne' : 'Αποθήκευση'}
          </Button>
        </DialogFooter>
      </DialogContent>
      {research && rec && (
        <ItemWebResearchDialog
          row={{ mtrl: rec.mtrl, code: rec.code, name: rec.name ?? '', code1: rec.code1, code2: rec.code2 }}
          onClose={() => setResearch(false)}
          onSaved={() => { setResearch(false); void load(); }}
        />
      )}
    </Dialog>
  );
}
