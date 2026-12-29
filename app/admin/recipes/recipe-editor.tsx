'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { FiAlertTriangle, FiArrowLeft, FiArrowRight, FiCheck, FiCheckCircle, FiChevronDown, FiChevronUp, FiCopy, FiInfo, FiZap, FiLoader, FiPackage, FiPlus, FiSave, FiTrash2 } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { RegistrySearch, type RegistryPick } from '@/components/admin/registry-search';
import {
  AREA_WASTE_BRACKETS, QTY_BASES, QTY_BASIS_META, RECIPE_KINDS, RECIPE_KIND_META, RECIPE_LINE_ROLES, ROLE_LABEL,
  areaWasteAddPct, effectiveWastePct, lineCostPerSqm, minOrderSqm, parseDecimal, perSqmOf, recipeCost, recipeForArea, sellFromCost, sumRecipeCosts, toInput,
  type QtyBasis, type RecipeCost, type RecipeKind, type RecipeLineRole,
} from '@/lib/install-recipes-core';
import type { RecipeView } from '@/lib/install-recipes';
import { KindBadge, PickedItem, eur, fetchItemInfo, num } from './recipe-ui';
import { saveRecipeAction } from './actions';

type Item = { mtrl: number; code: string; name: string; unit: string | null };
type LineState = Item & {
  key: string; qty: string; waste: string; price: string; notes: string; lastBuy: number | null; role: RecipeLineRole; packBreaks: boolean;
  /** Πώς γράφτηκε η ποσότητα: ανά m², ανά σετ, ή ως απόδοση m²/μονάδα. */
  basis: QtyBasis; setSqm: string; coats: string; packSize: string; packLabel: string;
  /** Ανοιχτές οι λεπτομέρειες (φύρα, συσκευασία, σημείωση) — κλειστές από προεπιλογή. */
  open: boolean;
};

let seq = 0;
const nextKey = () => `n${++seq}`;

/** Πρόταση ρόλου από το όνομα του υλικού — ο χρήστης τη διορθώνει με ένα κλικ. */
const ROLE_HINTS: [RegExp, RecipeLineRole][] = [
  [/κολλ|κόλλ|adhesive/i, 'ADHESIVE'],
  [/αρμ|grout/i, 'GROUT'],
  [/αστ(α|ά)ρ|primer/i, 'PRIMER'],
  [/εμποτ|προστασ|sealer/i, 'SEALER'],
  [/στεγαν|στεγάν|αδιαβροχ|waterproof/i, 'WATERPROOFING'],
  [/πλ(ε|έ)γμα|ινα|ίνα|ενισχ/i, 'REINFORCEMENT'],
  [/προφ(ι|ί)λ|γωνι(ο|ό)κραν/i, 'PROFILE'],
];
const guessRole = (name: string): RecipeLineRole => ROLE_HINTS.find(([re]) => re.test(name))?.[1] ?? 'OTHER';

const fromRecipe = (r: RecipeView): LineState[] => r.lines.map((l) => ({
  key: nextKey(), mtrl: l.mtrl, code: l.code, name: l.name, unit: l.unit,
  qty: toInput(l.qty || l.qtyPerSqm), waste: toInput(l.wastePct, 2), price: toInput(l.unitPrice), notes: l.notes ?? '', lastBuy: null, role: l.role, packBreaks: l.packBreaks,
  basis: l.basis, setSqm: toInput(l.setSqm ?? 0), coats: String(l.coats || 1), packSize: toInput(l.packSize ?? 0), packLabel: l.packLabel ?? '',
  open: false,
}));

/** Κενό ή άκυρο → 0 για τα προαιρετικά πεδία. */
const optNum = (v: string) => (v.trim() === '' ? 0 : parseDecimal(v));

const field = 'h-9 tabular-nums text-(length:--fs-13)';
// Οι ετικέτες του πλέγματος μένουν ΠΑΝΤΑ σε μία γραμμή: αλλιώς μια μακριά («Ποσότητα (Τεμάχια)»)
// σπρώχνει το πεδίο της πιο κάτω από τα διπλανά και η σειρά φαίνεται στραβή.
const gridLabel = 'mb-0.5 block truncate text-(length:--fs-11) text-muted-foreground';
/** Η εξήγηση αξίζει μόνο όταν γίνεται πράξη: σετ, απόδοση, ή πάνω από ένα χέρι. */
const needsMath = (l: { basis: QtyBasis }, coats: number) => l.basis !== 'PER_SQM' || coats > 1;

type StepId = 'start' | 'material' | 'lines' | 'labor' | 'stages' | 'summary';
const STEP_LABEL: Record<StepId, string> = {
  start: 'Αφετηρία', material: 'Υλικό', lines: 'Υλικά/m²', labor: 'Εργατικά', stages: 'Στάδια', summary: 'Σύνοψη',
};
const STEP_HELP: Record<StepId, string> = {
  start: 'Επιλέξτε κατηγορία και, αν θέλετε, ξεκινήστε από παρόμοια συνταγή',
  material: 'Το κύριο υλικό (π.χ. πλακάκι) και η τιμή του ανά m²',
  lines: 'Τα αναλώσιμα που χρειάζονται ανά τετραγωνικό (κόλλα, αρμόστοκος…)',
  labor: 'Πόσο κοστίζει η εργασία τοποθέτησης ανά m²',
  stages: 'Τα στάδια (υποσυνταγές) με σειρά εκτέλεσης',
  summary: 'Ελέγξτε τα δεδομένα και αποθηκεύστε',
};
type Stage = { id: string; name: string; kind: RecipeKind; cost: RecipeCost };

/** Έγχρωμο πλαίσιο επεξήγησης/παραδείγματος πάνω από κάθε βήμα. */
function Callout({ tone, icon, children }: { tone: 'info' | 'example' | 'warn'; icon: React.ReactNode; children: React.ReactNode }) {
  const cls = tone === 'warn'
    ? 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-800'
    : tone === 'example'
      ? 'bg-violet-50 text-violet-900 ring-violet-200 dark:bg-violet-950/40 dark:text-violet-200 dark:ring-violet-800'
      : 'bg-blue-50 text-blue-900 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-200 dark:ring-blue-800';
  return (
    <p className={cn('mb-4 flex items-start gap-2 rounded-lg px-3 py-2.5 text-(length:--fs-12) leading-relaxed ring-1 ring-inset', cls)}>
      <span className="mt-0.5 shrink-0" aria-hidden>{icon}</span>
      <span>{children}</span>
    </p>
  );
}

/**
 * Οδηγός συνταγής τοποθέτησης σε βήματα: Αφετηρία (κατηγορία + αντιγραφή από ομοειδή) → Υλικό →
 * Υλικά ανά m² (με φύρα) → Εργατικά → Σύνοψη. Δεξιά, πάντα ορατό, το ζωντανό κόστος ανά m² και τι
 * μπαίνει στην προσφορά. Στην επεξεργασία υπάρχουσας, το βήμα «Αφετηρία» παραλείπεται.
 */
export function RecipeEditor({ initial, templates = [], readOnly = false }: { initial: RecipeView | null; templates?: RecipeView[]; readOnly?: boolean }) {
  const router = useRouter();
  const [kind, setKind] = React.useState<RecipeKind>(initial?.kind ?? 'TILE');
  const [name, setName] = React.useState(initial?.name ?? '');
  const [description, setDescription] = React.useState(initial?.description ?? '');
  const [main, setMain] = React.useState<Item | null>(
    initial?.mtrl ? { mtrl: initial.mtrl, code: initial.mtrlCode ?? '', name: initial.mtrlName ?? '', unit: initial.mtrlUnit } : null,
  );
  const [mainLastBuy, setMainLastBuy] = React.useState<number | null>(null);
  const [materialPrice, setMaterialPrice] = React.useState(toInput(initial?.materialPrice ?? 0));
  const [waste, setWaste] = React.useState(toInput(initial?.wastePct ?? 0, 2));
  const [labor, setLabor] = React.useState(toInput(initial?.laborCostPerSqm ?? 0));
  const [format, setFormat] = React.useState(initial?.format ?? '');
  const [jointMin, setJointMin] = React.useState(toInput(initial?.jointMinMm ?? 0, 1));
  const [jointMax, setJointMax] = React.useState(toInput(initial?.jointMaxMm ?? 0, 1));
  const [sqmPerPack, setSqmPerPack] = React.useState(toInput(initial?.sqmPerPack ?? 0, 2));
  const [packLabel, setPackLabel] = React.useState(initial?.packLabel ?? '');
  const [packBreaks, setPackBreaks] = React.useState(initial?.packBreaks ?? false);
  const [offerDetail, setOfferDetail] = React.useState(initial?.offerDetail ?? true);
  const [margin, setMargin] = React.useState(toInput(initial?.marginPct ?? 0, 2));
  const [laborItem, setLaborItem] = React.useState<{ mtrl: number; code: string; name: string } | null>(initial?.labor ?? null);
  const [lines, setLines] = React.useState<LineState[]>(() => (initial ? fromRecipe(initial) : []));
  const [area, setArea] = React.useState('100');
  const [source, setSource] = React.useState('');
  const [startMode, setStartMode] = React.useState<'blank' | 'copy'>('blank');
  const [mode, setMode] = React.useState<'simple' | 'composite'>(initial?.components.length ? 'composite' : 'simple');
  const [stages, setStages] = React.useState<Stage[]>(() => (initial?.components ?? []).map((c) => ({ id: c.id, name: c.name, kind: c.kind, cost: c.cost })));
  const [touched, setTouched] = React.useState(false);
  // «Πώς βγήκε»: τα βήματα του υπολογισμού κάτω από κάθε γραμμή — κλειστά, για να μένει πυκνή η σύνοψη.
  const [showSteps, setShowSteps] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const steps: StepId[] = mode === 'composite'
    ? (initial ? ['stages', 'summary'] : ['start', 'stages', 'summary'])
    : (initial ? ['material', 'lines', 'labor', 'summary'] : ['start', 'material', 'lines', 'labor', 'summary']);
  const [cur, setCur] = React.useState(0);
  // Αλλαγή τύπου (απλή↔σύνθετη) αλλάζει τα βήματα — μένουμε στην αρχή για να μη δείχνει βήμα εκτός ορίων.
  const step = steps[Math.min(cur, steps.length - 1)];

  const tone = RECIPE_KIND_META[kind].color;
  const sameKind = templates.filter((t) => t.kind === kind && t.id !== initial?.id && t.components.length === 0);
  // Διαθέσιμες υποσυνταγές για στάδια: ΑΠΛΕΣ (όχι σύνθετες), όχι ο εαυτός, όχι ήδη επιλεγμένες.
  const stagePool = templates.filter((t) => t.components.length === 0 && t.id !== initial?.id && !stages.some((s) => s.id === t.id));
  const addStage = (id: string) => { const t = templates.find((x) => x.id === id); if (t && stages.length < 6) setStages((s) => [...s, { id: t.id, name: t.name, kind: t.kind, cost: t.cost }]); };
  const removeStage = (id: string) => setStages((s) => s.filter((x) => x.id !== id));
  const moveStage = (id: string, dir: -1 | 1) => setStages((s) => { const i = s.findIndex((x) => x.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= s.length) return s; const n = [...s]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const compositeCost = sumRecipeCosts(stages.map((s) => s.cost));

  const pickMain = async (p: RegistryPick) => {
    setMain({ mtrl: p.id, code: p.code, name: p.name, unit: null });
    if (!name.trim()) setName(`Τοποθέτηση ${p.name}`);
    const info = (await fetchItemInfo([p.id]))[p.id];
    setMain((m) => (m && m.mtrl === p.id ? { ...m, unit: info?.unit ?? null } : m));
    const lp = info?.lastPurchase?.unitCost ?? null;
    setMainLastBuy(lp);
    if (lp != null) setMaterialPrice((cur) => (cur.trim() === '' ? toInput(lp) : cur));
  };

  const addLine = async (p: RegistryPick) => {
    const key = nextKey();
    setLines((ls) => [...ls, {
      key, mtrl: p.id, code: p.code, name: p.name, unit: null, qty: '', waste: '', price: '', notes: '', lastBuy: null, role: guessRole(p.name), packBreaks: false,
      basis: 'PER_SQM' as QtyBasis, setSqm: '', coats: '1', packSize: '', packLabel: '', open: false,
    }]);
    const info = (await fetchItemInfo([p.id]))[p.id];
    const lp = info?.lastPurchase?.unitCost ?? null;
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, unit: info?.unit ?? null, lastBuy: lp, price: l.price.trim() === '' && lp != null ? toInput(lp) : l.price } : l)));
  };

  const patchLine = (key: string, patch: Partial<LineState>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const removeLine = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));
  const moveLine = (key: string, dir: -1 | 1) => setLines((ls) => {
    const i = ls.findIndex((l) => l.key === key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ls.length) return ls;
    const next = [...ls];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  // Αντιγραφή από υπάρχουσα συνταγή ίδιας κατηγορίας: βοηθητικά υλικά, φύρες, εργατικά.
  const applyTemplate = (id: string) => {
    setSource(id);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setLines(fromRecipe(t));
    setWaste(toInput(t.wastePct, 2));
    setFormat(t.format ?? '');
    setJointMin(toInput(t.jointMinMm ?? 0, 1));
    setJointMax(toInput(t.jointMaxMm ?? 0, 1));
    setSqmPerPack(toInput(t.sqmPerPack ?? 0, 2));
    setPackLabel(t.packLabel ?? '');
    setLabor(toInput(t.laborCostPerSqm));
    setLaborItem(t.labor);
    if (!description.trim() && t.description) setDescription(t.description);
    toast.success(`Αντιγράφηκαν ${t.lines.length} υλικά, φύρα και εργατικά από «${t.name}»`);
  };

  // ── Έλεγχοι ──
  const wasteN = optNum(waste);
  const laborN = optNum(labor);
  const priceN = optNum(materialPrice);
  const errors: Record<string, string> = {};
  if (!name.trim()) errors.name = 'Δώστε όνομα συνταγής.';
  if (!Number.isFinite(wasteN) || wasteN < 0 || wasteN > 100) errors.waste = 'Φύρα από 0 έως 100%.';
  if (!Number.isFinite(laborN) || laborN < 0) errors.labor = 'Αριθμός ≥ 0.';
  if (!Number.isFinite(priceN) || priceN < 0) errors.price = 'Αριθμός ≥ 0.';
  const parsedLines = lines.map((l) => {
    const qty = parseDecimal(l.qty);
    const w = optNum(l.waste);
    const p = optNum(l.price);
    const setSqm = optNum(l.setSqm);
    const coats = l.basis === 'PER_SET' ? 1 : Math.max(1, Math.round(optNum(l.coats) || 1));
    const packSize = optNum(l.packSize);
    const perSqm = perSqmOf({ qty: Number.isFinite(qty) ? qty : 0, basis: l.basis, setSqm, coats });
    const err = !Number.isFinite(qty) || qty <= 0 ? (l.basis === 'YIELD' ? 'Απόδοση m²/μονάδα > 0' : 'Ποσότητα > 0')
      : l.basis === 'PER_SET' && !(setSqm > 0) ? 'Πόσα m² καλύπτει το σετ;'
        : !Number.isFinite(w) || w < 0 || w > 100 ? 'Φύρα 0–100%'
          : !Number.isFinite(p) || p < 0 ? 'Τιμή ≥ 0'
            : !Number.isFinite(packSize) || packSize < 0 ? 'Συσκευασία ≥ 0' : null;
    return { l, qty, w, p, setSqm, coats, packSize, perSqm, err };
  });
  const simpleValid = !Object.keys(errors).length && parsedLines.every((x) => !x.err);
  const compositeValid = !errors.name && stages.length >= 1;
  const valid = mode === 'composite' ? compositeValid : simpleValid;
  // Ανά βήμα: τι πρέπει να είναι σωστό για να προχωρήσει ο χρήστης.
  const stepValid: Record<StepId, boolean> = {
    start: true,
    material: !errors.name && !errors.price && !errors.waste,
    lines: parsedLines.every((x) => !x.err),
    labor: !errors.labor,
    stages: compositeValid,
    summary: valid,
  };

  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  const calcLines = parsedLines.map((x) => ({
    name: x.l.name, unit: x.l.unit, qtyPerSqm: safe(x.perSqm), wastePct: safe(x.w), unitPrice: safe(x.p),
    packSize: safe(x.packSize) || null, packLabel: x.l.packLabel.trim() || null,
    // Ο αριθμός όπως τον έγραψε ο χρήστης — για να εξηγηθεί ο υπολογισμός στη Σύνοψη.
    qty: safe(x.qty), basis: x.l.basis, setSqm: x.setSqm, coats: x.coats, packBreaks: x.l.packBreaks,
  }));
  const packN = safe(optNum(sqmPerPack));
  const calc = {
    mtrlName: main?.name ?? null, materialPrice: safe(priceN), wastePct: safe(wasteN), laborCostPerSqm: safe(laborN),
    sqmPerPack: packN || null, packLabel: packLabel.trim() || null, packBreaks, lines: calcLines,
  };
  const cost = recipeCost(calc);
  const areaN = parseDecimal(area);
  const areaSafe = Number.isFinite(areaN) ? areaN : 0;
  const forArea = recipeForArea(calc, areaSafe);
  // Φύρα και ελάχιστη επιφάνεια για ΑΥΤΑ τα τετραγωνικά — ο χρήστης πρέπει να τα βλέπει, όχι να τα μαντεύει.
  const areaAdd = areaWasteAddPct(areaSafe);
  const minSqm = minOrderSqm({ sqmPerPack: packN || null, packBreaks, lines: parsedLines.map((x) => ({ basis: x.l.basis, setSqm: x.setSqm })) });

  // Κόστος, περιθώριο και τιμή πώλησης: ένας υπολογισμός, τον ίδιο δείχνουν όλες οι οθόνες.
  const totalCost = (mode === 'composite' ? compositeCost : cost).total;
  const marginPct = safe(parseDecimal(margin));
  const sellPerSqm = sellFromCost(totalCost, marginPct);
  // Υλικό χωρίς τιμή βγάζει κόστος 0 και παραπλανά — πες το ρητά.
  const noPrice = [
    ...(main && safe(parseDecimal(materialPrice)) <= 0 ? [main.name] : []),
    ...parsedLines.filter((x) => x.p <= 0).map((x) => x.l.name),
  ].map((n) => (n.length > 28 ? `${n.slice(0, 27)}…` : n));

  const goNext = () => {
    if (!stepValid[step]) { setTouched(true); return; }
    if (cur < steps.length - 1) setCur(cur + 1);
  };
  const goPrev = () => setCur((c) => Math.max(0, c - 1));
  const jump = (i: number) => { if (i <= cur || steps.slice(0, i).every((s) => stepValid[s])) setCur(i); else setTouched(true); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || readOnly) { const bad = steps.findIndex((s) => !stepValid[s]); if (bad >= 0) setCur(bad); return; }
    setBusy(true);
    setServerError(null);
    try {
      const payload = mode === 'composite'
        ? {
            name: name.trim(), kind, description: description.trim() || null, mtrl: null, packBreaks, offerDetail, marginPct: safe(parseDecimal(margin)),
            materialPrice: 0, wastePct: 0, laborCostPerSqm: 0, laborMtrl: null, lines: [],
            components: stages.map((s) => ({ childId: s.id })),
          }
        : {
            name: name.trim(), kind, description: description.trim() || null, mtrl: main?.mtrl ?? null, packBreaks, offerDetail, marginPct: safe(parseDecimal(margin)),
            materialPrice: priceN, wastePct: wasteN, laborCostPerSqm: laborN, laborMtrl: laborItem?.mtrl ?? null,
            format: format.trim() || null,
            jointMinMm: safe(optNum(jointMin)) || null, jointMaxMm: safe(optNum(jointMax)) || null,
            sqmPerPack: packN || null, packLabel: packLabel.trim() || null,
            lines: parsedLines.map((x) => ({
              mtrl: x.l.mtrl, qty: x.qty, basis: x.l.basis, setSqm: x.l.basis === 'PER_SET' ? x.setSqm : null, coats: x.coats,
              packSize: safe(x.packSize) || null, packLabel: x.l.packLabel.trim() || null,
              wastePct: x.w, unitPrice: x.p, notes: x.l.notes.trim() || null, role: x.l.role, packBreaks: x.l.packBreaks,
            })),
            components: [],
          };
      const res = await saveRecipeAction(initial?.id ?? null, payload);
      if (!res.ok) throw new Error(res.message);
      toast.success(initial ? 'Η συνταγή αποθηκεύτηκε' : 'Η συνταγή δημιουργήθηκε');
      if (!initial) router.push(`/admin/recipes/${res.data.id}`);
    } catch (err) {
      setServerError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => (touched && errors[k] ? <p role="alert" className="mt-1 text-(length:--fs-11) text-destructive">{errors[k]}</p> : null);
  const isLast = cur === steps.length - 1;

  // Progress percentage for the visual bar
  const progress = steps.length > 1 ? Math.round(((cur + 1) / steps.length) * 100) : 100;

  return (
    <form onSubmit={save} noValidate className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        {/* ── Progress bar ── */}
        <div className="overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Πρόοδος οδηγού">
          <div className="h-1 rounded-full transition-all duration-500 ease-out" style={{ width: `${progress}%`, backgroundColor: tone }} />
        </div>

        {/* ── Rail βημάτων ── */}
        <nav aria-label="Βήματα" className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card p-2 shadow-xs">
          {steps.map((s, i) => {
            const state = i < cur ? 'done' : i === cur ? 'active' : 'todo';
            return (
              <React.Fragment key={s}>
                {i > 0 && <span className={cn('h-px w-5 shrink-0 sm:w-7 transition-colors duration-300', state === 'done' || state === 'active' ? 'bg-current opacity-30' : 'bg-border')} style={state !== 'todo' ? { color: tone } : undefined} aria-hidden />}
                <button
                  type="button" onClick={() => jump(i)} aria-current={state === 'active' ? 'step' : undefined}
                  className={cn('inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors',
                    state === 'active' ? 'bg-muted' : 'hover:bg-muted/60')}
                  title={STEP_HELP[s]}
                >
                  <span className={cn('grid size-6 place-items-center rounded-full border-2 text-(length:--fs-11) font-bold tabular-nums transition-all duration-300',
                    state === 'done' ? 'border-transparent text-white' : state === 'active' ? 'border-current' : 'border-border text-muted-foreground')}
                    style={state === 'done' ? { backgroundColor: tone } : state === 'active' ? { color: tone } : undefined}>
                    {state === 'done' ? <FiCheck className="size-3.5" /> : i + 1}
                  </span>
                  <span className={cn('text-(length:--fs-12) font-medium whitespace-nowrap', state === 'todo' ? 'text-muted-foreground' : 'text-foreground')}>{STEP_LABEL[s]}</span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        <section className="rounded-xl border border-border bg-card p-4 shadow-xs">
          {/* ── Step subtitle ── */}
          <div className="mb-4">
            <h2 className="text-(length:--fs-16) font-semibold">{STEP_LABEL[step]}</h2>
            <p className="mt-0.5 text-(length:--fs-12) text-muted-foreground">{STEP_HELP[step]}</p>
          </div>

          {/* ── Βήμα: Αφετηρία ── */}
          {step === 'start' && (
            <div>
              <div className="mb-4">
                <Label className="mb-1 block text-(length:--fs-12)">Κατηγορία <span className="text-destructive">*</span></Label>
                <div role="radiogroup" aria-label="Κατηγορία υλικού" className="inline-flex flex-wrap rounded-lg border border-border p-0.5">
                  {RECIPE_KINDS.map((k) => {
                    const active = kind === k;
                    return (
                      <button key={k} type="button" role="radio" aria-checked={active}
                        onClick={() => { setKind(k); setSource(''); }}
                        className={cn('inline-flex h-8 cursor-pointer items-center rounded-md px-3 text-(length:--fs-12) font-medium transition-colors duration-150',
                          active ? 'text-white shadow-xs' : 'text-muted-foreground hover:text-foreground')}
                        style={active ? { backgroundColor: RECIPE_KIND_META[k].color } : undefined}>
                        {RECIPE_KIND_META[k].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mb-4">
                <Label className="mb-1 block text-(length:--fs-12)">Τύπος συνταγής</Label>
                <div role="radiogroup" aria-label="Τύπος συνταγής" className="inline-flex flex-wrap rounded-lg border border-border p-0.5">
                  {([['simple', 'Απλή'], ['composite', 'Σύνθετη (στάδια)']] as const).map(([m, l]) => (
                    <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setCur(0); }}
                      className={cn('inline-flex h-8 cursor-pointer items-center rounded-md px-3 text-(length:--fs-12) font-medium transition-colors', mode === m ? 'bg-foreground text-white shadow-xs' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
                  ))}
                </div>
                <p className="mt-1 text-(length:--fs-11) text-muted-foreground">{mode === 'composite' ? 'Σύνθετη: μια σειρά από υπάρχουσες συνταγές ως στάδια (1..6). Το κόστος είναι το άθροισμά τους.' : 'Απλή: κύριο υλικό, υλικά ανά m² και εργατικά.'}</p>
              </div>

              {mode === 'composite' ? (
                <Callout tone="info" icon={<FiInfo className="size-3.5" />}>Στο επόμενο βήμα θα προσθέσεις τα <b>στάδια</b> — υπάρχουσες (απλές) συνταγές, με σειρά.</Callout>
              ) : (<>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => { setStartMode('blank'); setSource(''); }}
                  className={cn('cursor-pointer rounded-xl border p-4 text-left transition-all duration-200', startMode === 'blank' ? 'border-ring bg-accent shadow-sm' : 'border-border hover:border-ring/50 hover:shadow-xs')}>
                  <p className="text-(length:--fs-13) font-semibold">Κενή συνταγή</p>
                  <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Ξεκινάς από την αρχή — για νέο τύπο τοποθέτησης.</p>
                </button>
                <button type="button" onClick={() => setStartMode('copy')} disabled={!sameKind.length}
                  className={cn('cursor-pointer rounded-xl border p-4 text-left transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50', startMode === 'copy' ? 'border-ring bg-accent shadow-sm' : 'border-border hover:border-ring/50 hover:shadow-xs')}>
                  <p className="flex items-center gap-1.5 text-(length:--fs-13) font-semibold"><FiCopy className="size-3.5" aria-hidden /> Αντιγραφή από υπάρχουσα</p>
                  <p className="mt-1 text-(length:--fs-11) text-muted-foreground">{sameKind.length ? `${sameKind.length} ${RECIPE_KIND_META[kind].plural.toLowerCase()} διαθέσιμες — κρατά υλικά, φύρες, εργατικά` : 'Καμία συνταγή σε αυτή την κατηγορία ακόμη.'}</p>
                </button>
              </div>

              {startMode === 'copy' && sameKind.length > 0 && (
                <div className="mt-3">
                  <Callout tone="example" icon={<FiCopy className="size-3.5" />}>Διάλεξε μια όμοια συνταγή — θα αντιγραφούν τα βοηθητικά υλικά, οι φύρες και τα εργατικά. Στη συνέχεια αλλάζεις μόνο το κύριο υλικό και την τιμή του.</Callout>
                  <ul className="space-y-2">
                    {sameKind.map((t) => (
                      <li key={t.id}>
                        <button type="button" onClick={() => applyTemplate(t.id)}
                          className={cn('flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border p-3 text-left transition-all duration-200', source === t.id ? 'border-ring bg-accent shadow-sm' : 'border-border hover:border-ring/50 hover:bg-muted/40')}>
                          <span className="min-w-0">
                            <span className="block truncate text-(length:--fs-13) font-medium">{t.name}</span>
                            <span className="block text-(length:--fs-11) text-muted-foreground">{t.lines.length} υλικά · φύρα {num(t.wastePct, 2)}% · {eur.format(t.cost.total)}/m²</span>
                          </span>
                          <span className="shrink-0 text-(length:--fs-11) font-medium" style={{ color: tone }}>{source === t.id ? <span className="flex items-center gap-1"><FiCheck className="size-3" /> Αντιγράφηκε</span> : 'Αντιγραφή →'}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              </>)}
            </div>
          )}

          {/* ── Βήμα: Υλικό ── */}
          {step === 'material' && (
            <div>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="text-(length:--fs-12) text-muted-foreground">Κατηγορία:</span>
                <KindBadge kind={kind} />
                {initial
                  ? <span className="text-(length:--fs-11) text-muted-foreground">— δεν αλλάζει μετά τη δημιουργία· για άλλη κατηγορία φτιάξτε νέα συνταγή.</span>
                  : !readOnly && <button type="button" onClick={() => setCur(0)} className="text-(length:--fs-11) text-ring hover:underline">αλλαγή στο βήμα 1</button>}
              </div>

              <div className="mb-4">
                <Label htmlFor="recipe-main" className="mb-1 block text-(length:--fs-12)">Κύριο υλικό (είδος μητρώου)</Label>
                {main ? (
                  <PickedItem code={main.code} name={main.name} unit={main.unit} tone={tone} disabled={readOnly} onClear={() => { setMain(null); setMainLastBuy(null); }} />
                ) : readOnly ? (
                  <p className="text-(length:--fs-13) text-muted-foreground">Γενική συνταγή — χωρίς συγκεκριμένο είδος.</p>
                ) : (
                  <RegistrySearch id="recipe-main" kind="product" onPick={pickMain} label="" />
                )}
                {!main && !readOnly && <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Προαιρετικό. Κάντε κλικ στο πεδίο για να δείτε τη λίστα ειδών, ή γράψτε για αναζήτηση. Με την επιλογή, η τελευταία τιμή αγοράς προσυμπληρώνεται.</p>}
              </div>

              <div className="mb-4">
                <Label htmlFor="recipe-name" className="mb-1 block text-(length:--fs-12)">Όνομα συνταγής <span className="text-destructive">*</span></Label>
                <Input id="recipe-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={160} disabled={readOnly} aria-invalid={touched && !!errors.name} placeholder="π.χ. Πλακάκι δαπέδου 60×60 σε κόλλα" />
                {err('name')}
                <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Περιγραφικό όνομα — το βλέπεις στη λίστα και στις προσφορές.</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="recipe-price" className="mb-1 block text-(length:--fs-12)">Τιμή κύριου υλικού (€/m²)</Label>
                  <Input id="recipe-price" inputMode="decimal" value={materialPrice} onChange={(e) => setMaterialPrice(e.target.value)} disabled={readOnly} placeholder="0,00" className={field} aria-invalid={touched && !!errors.price} />
                  {err('price')}
                  {mainLastBuy != null && <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Τελευταία αγορά: <span className="font-medium text-foreground">{eur.format(mainLastBuy)}</span>{main?.unit ? ` / ${main.unit}` : ''}</p>}
                </div>
                <div>
                  <Label htmlFor="recipe-waste" className="mb-1 block text-(length:--fs-12)">Φύρα κύριου υλικού (%)</Label>
                  <Input id="recipe-waste" inputMode="decimal" value={waste} onChange={(e) => setWaste(e.target.value)} disabled={readOnly} placeholder="π.χ. 10" className={field} aria-invalid={touched && !!errors.waste} />
                  {err('waste')}
                  <p className="mt-1 text-(length:--fs-11) text-muted-foreground">
                    Κόψιμο και χαλάσματα σε κανονικό δωμάτιο — τυπικά 8–12%. Στους μικρούς χώρους το σύστημα την ανεβάζει μόνο του:{' '}
                    {AREA_WASTE_BRACKETS.filter((b) => b.addPct > 0).map((b) => `${b.label} +${b.addPct}%`).join(' · ')}.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="recipe-format" className="mb-1 block text-(length:--fs-12)">Φορμά και πάχος</Label>
                  <Input id="recipe-format" value={format} onChange={(e) => setFormat(e.target.value)} maxLength={120} disabled={readOnly}
                    placeholder="π.χ. 40×50×random, 1,8 cm — ή: opus, 4 μεγέθη, 2 cm" className="h-9 text-(length:--fs-13)" />
                  <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Ο αρμόστοκος και η φύρα αλλάζουν με το φορμά — γι' αυτό κάθε φορμά θέλει δική του συνταγή.</p>
                </div>
                <div>
                  <Label className="mb-1 block text-(length:--fs-12)">Πλάτος αρμού (mm)</Label>
                  <div className="flex items-center gap-2">
                    <Input inputMode="decimal" value={jointMin} onChange={(e) => setJointMin(e.target.value)} disabled={readOnly} placeholder="από" className={field} aria-label="Ελάχιστο πλάτος αρμού (mm)" />
                    <span className="text-(length:--fs-12) text-muted-foreground" aria-hidden>–</span>
                    <Input inputMode="decimal" value={jointMax} onChange={(e) => setJointMax(e.target.value)} disabled={readOnly} placeholder="έως" className={field} aria-label="Μέγιστο πλάτος αρμού (mm)" />
                  </div>
                  <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Για ποιο αρμό ισχύει η κατανάλωση αρμόστοκου.</p>
                </div>
                <div>
                  <Label className="mb-1 block text-(length:--fs-12)">Συσκευασία κύριου υλικού</Label>
                  <div className="flex items-center gap-2">
                    <Input inputMode="decimal" value={sqmPerPack} onChange={(e) => setSqmPerPack(e.target.value)} disabled={readOnly} placeholder="m²" className={field} aria-label="Τετραγωνικά ανά συσκευασία" />
                    <Input value={packLabel} onChange={(e) => setPackLabel(e.target.value)} disabled={readOnly} maxLength={40} placeholder="κιβώτιο" className="h-9 text-(length:--fs-13)" aria-label="Όνομα συσκευασίας" />
                  </div>
                  <label htmlFor="recipe-breaks" className="mt-1.5 flex cursor-pointer items-center gap-2 text-(length:--fs-12)">
                    <Checkbox id="recipe-breaks" checked={packBreaks} disabled={readOnly} onCheckedChange={(v) => setPackBreaks(v === true)} />
                    <span>Το κιβώτιο σπάει — παίρνουμε ακριβώς τα m² που χρειάζονται</span>
                  </label>
                  <p className="mt-1 text-(length:--fs-11) text-muted-foreground">
                    {packBreaks ? 'π.χ. 16 m² ανά κιβώτιο, αλλά παραγγέλνουμε ακριβώς όσα χρειάζονται.'
                      : 'π.χ. 16 m² ανά κιβώτιο. Οι παραγγελίες στρογγυλοποιούνται σε ακέραια κιβώτια.'}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="recipe-desc" className="mb-1 block text-(length:--fs-12)">Περιγραφή / οδηγίες</Label>
                  <textarea id="recipe-desc" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} disabled={readOnly}
                    className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-(length:--fs-13) outline-hidden focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-70"
                    placeholder="Προαιρετικά — π.χ. υπόστρωμα, πάχος, τρόπος τοποθέτησης" />
                </div>
              </div>
            </div>
          )}

          {/* ── Βήμα: Υλικά ανά m² ── */}
          {step === 'lines' && (
            <div>
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span className="text-(length:--fs-12) tabular-nums text-muted-foreground">{lines.length} υλικά · {eur.format(cost.accessories)}/m²</span>
              </div>
              <Callout tone="example" icon={<FiZap className="size-3.5" />}>
                <b>Γράψ&apos; το όπως το λες:</b> «κόλλα 9 kg <b>ανά m²</b>» · «2 σακιά Base <b>ανά σετ</b> που καλύπτει 40 m²» · «εμποτισμός 7,5 m² <b>ανά λίτρο</b>, 2 χέρια». Το σύστημα βγάζει μόνο του την ποσότητα ανά τετραγωνικό.
              </Callout>

              {lines.length === 0 && (
                <p className="mb-3 rounded-lg bg-muted/50 px-3 py-4 text-center text-(length:--fs-12) text-muted-foreground">
                  Κάντε κλικ παρακάτω για να προσθέσετε υλικά (κόλλα, αρμόστοκος, αστάρι, σταυρουδάκια…). Η λίστα ειδών ανοίγει αμέσως.
                </p>
              )}
              <ul className="space-y-2">
                {parsedLines.map(({ l, err: lineErr }, i) => (
                  <li key={l.key} className="rounded-lg border border-border p-3">
                    <div className="flex items-start gap-2">
                      <span className="mt-1 w-5 shrink-0 text-right text-(length:--fs-12) tabular-nums text-muted-foreground">{i + 1}.</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-(length:--fs-13) font-medium">{l.name}</p>
                        <p className="font-mono text-(length:--fs-11) text-muted-foreground">{l.code}{l.unit ? ` · ${l.unit}` : ''}</p>
                      </div>
                      {!readOnly && (
                        <div className="flex shrink-0 items-center">
                          <button type="button" onClick={() => moveLine(l.key, -1)} disabled={i === 0} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:cursor-default disabled:opacity-30" aria-label={`Μετακίνηση «${l.name}» πάνω`}>↑</button>
                          <button type="button" onClick={() => moveLine(l.key, 1)} disabled={i === lines.length - 1} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:cursor-default disabled:opacity-30" aria-label={`Μετακίνηση «${l.name}» κάτω`}>↓</button>
                          <button type="button" onClick={() => removeLine(l.key)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Αφαίρεση «${l.name}»`}>
                            <FiTrash2 className="size-4" aria-hidden />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-6 sm:pl-7">
                      <div>
                        <Label htmlFor={`${l.key}-role`} className={gridLabel}>Ρόλος *</Label>
                        <select
                          id={`${l.key}-role`}
                          value={l.role}
                          onChange={(e) => patchLine(l.key, { role: e.target.value as RecipeLineRole })}
                          disabled={readOnly}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-(length:--fs-13) disabled:opacity-60"
                        >
                          {RECIPE_LINE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                        </select>
                      </div>
                      <div>
                        <Label htmlFor={`${l.key}-basis`} className={gridLabel}>Πώς το μετράς *</Label>
                        <select
                          id={`${l.key}-basis`}
                          value={l.basis}
                          onChange={(e) => patchLine(l.key, { basis: e.target.value as QtyBasis })}
                          disabled={readOnly}
                          title={QTY_BASIS_META[l.basis].hint}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-(length:--fs-13) disabled:opacity-60"
                        >
                          {QTY_BASES.map((b) => <option key={b} value={b}>{QTY_BASIS_META[b].label}</option>)}
                        </select>
                      </div>
                      <div>
                        <Label htmlFor={`${l.key}-qty`} className={gridLabel}>{l.basis === 'YIELD' ? 'm² ανά μονάδα *' : 'Ποσότητα *'}</Label>
                        <div className="relative">
                          <Input id={`${l.key}-qty`} inputMode="decimal" value={l.qty} onChange={(e) => patchLine(l.key, { qty: e.target.value })} disabled={readOnly}
                            className={cn(field, l.unit && l.basis !== 'YIELD' && 'pr-12')} aria-invalid={touched && !!lineErr}
                            aria-describedby={l.unit ? `${l.key}-unit` : undefined} />
                          {l.unit && l.basis !== 'YIELD' && (
                            <span id={`${l.key}-unit`} className="pointer-events-none absolute inset-y-0 right-2 flex max-w-11 items-center truncate text-(length:--fs-11) text-muted-foreground">{l.unit}</span>
                          )}
                        </div>
                      </div>
                      <div>
                        {l.basis === 'PER_SET' ? (<>
                          <Label htmlFor={`${l.key}-set`} className={gridLabel}>Καλύπτει (m²) *</Label>
                          <Input id={`${l.key}-set`} inputMode="decimal" value={l.setSqm} onChange={(e) => patchLine(l.key, { setSqm: e.target.value })} disabled={readOnly} placeholder="π.χ. 40" className={field} aria-invalid={touched && !!lineErr} />
                        </>) : (<>
                          <Label htmlFor={`${l.key}-coats`} className={gridLabel}>Χέρια</Label>
                          <Input id={`${l.key}-coats`} inputMode="numeric" value={l.coats} onChange={(e) => patchLine(l.key, { coats: e.target.value })} disabled={readOnly} placeholder="1" className={field} />
                        </>)}
                      </div>
                      <div>
                        <Label htmlFor={`${l.key}-price`} className={gridLabel}>Τιμή μονάδας (€)</Label>
                        <Input id={`${l.key}-price`} inputMode="decimal" value={l.price} onChange={(e) => patchLine(l.key, { price: e.target.value })} disabled={readOnly} placeholder="0,00" className={field} />
                      </div>
                      <div className="flex flex-col justify-end">
                        <span className="text-(length:--fs-11) text-muted-foreground">Κόστος/m²</span>
                        <span className="h-9 content-center text-(length:--fs-13) font-semibold tabular-nums">{eur.format(calcLines[i] ? lineCostPerSqm(calcLines[i]) : 0)}</span>
                      </div>
                    </div>

                    {/* Τι σημαίνει αυτό που μόλις έγραψε, με δικά του λόγια — ώστε να μην κάνει διαιρέσεις στο κεφάλι του. */}
                    {parsedLines[i].perSqm > 0 && (needsMath(l, parsedLines[i].coats) || parsedLines[i].packSize > 1) && (
                      <p className="mt-1.5 text-(length:--fs-12) text-muted-foreground sm:pl-7">
                        {needsMath(l, parsedLines[i].coats) && (<>
                          {l.basis === 'PER_SET' ? `${num(parsedLines[i].qty)} ${l.unit ?? 'μον.'} ανά ${num(parsedLines[i].setSqm)} m²`
                            : l.basis === 'YIELD' ? `${num(parsedLines[i].qty)} m² ανά ${l.unit ?? 'μονάδα'}${parsedLines[i].coats > 1 ? ` × ${parsedLines[i].coats} χέρια` : ''}`
                              : `${num(parsedLines[i].qty)} ${l.unit ?? 'μον.'}/m² × ${parsedLines[i].coats} χέρια`}
                          {' → '}
                          <b className="font-medium text-foreground tabular-nums">{num(parsedLines[i].perSqm, 4)} {l.unit ?? 'μον.'}/m²</b>
                        </>)}
                        {parsedLines[i].packSize > 1 && <>{needsMath(l, parsedLines[i].coats) ? ' · ' : ''}συσκευασία {num(parsedLines[i].packSize)} {l.unit ?? 'μον.'}</>}
                      </p>
                    )}

                    {/* Σταδιακή αποκάλυψη: φύρα, συσκευασία και σημείωση μόνο όταν χρειάζονται. */}
                    {(!readOnly || l.notes || l.packSize) && (
                      <button type="button" onClick={() => patchLine(l.key, { open: !l.open })}
                        className="mt-1.5 inline-flex cursor-pointer items-center gap-1 rounded-md text-(length:--fs-11) text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:ml-7"
                        aria-expanded={l.open}>
                        {l.open ? <FiChevronUp className="size-3.5" aria-hidden /> : <FiChevronDown className="size-3.5" aria-hidden />}
                        Φύρα, συσκευασία, σημείωση
                      </button>
                    )}
                    {l.open && (
                      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:pl-7">
                        <div>
                          <Label htmlFor={`${l.key}-waste`} className={gridLabel}>Φύρα (%)</Label>
                          <Input id={`${l.key}-waste`} inputMode="decimal" value={l.waste} onChange={(e) => patchLine(l.key, { waste: e.target.value })} disabled={readOnly} placeholder="0" className={field} />
                        </div>
                        <div>
                          <Label htmlFor={`${l.key}-pack`} className={gridLabel}>Περιεχόμενο συσκευασίας{l.unit ? ` (${l.unit})` : ''}</Label>
                          <Input id={`${l.key}-pack`} inputMode="decimal" value={l.packSize} onChange={(e) => patchLine(l.key, { packSize: e.target.value })} disabled={readOnly} placeholder="π.χ. 25" className={field} />
                        </div>
                        <div>
                          <Label htmlFor={`${l.key}-packname`} className={gridLabel}>Λέγεται</Label>
                          <Input id={`${l.key}-packname`} data-text-assist="on" value={l.packLabel} onChange={(e) => patchLine(l.key, { packLabel: e.target.value })} disabled={readOnly} maxLength={40} placeholder="σακί" className="h-9 text-(length:--fs-13)" />
                        </div>
                        <div className="col-span-2 flex items-end sm:col-span-1">
                          <label htmlFor={`${l.key}-breaks`} className="flex h-9 cursor-pointer items-center gap-2 text-(length:--fs-12)">
                            <Checkbox id={`${l.key}-breaks`} checked={l.packBreaks} disabled={readOnly}
                              onCheckedChange={(v) => patchLine(l.key, { packBreaks: v === true })} />
                            <span>Η συσκευασία σπάει</span>
                          </label>
                        </div>
                        <div className="col-span-2">
                          <Label htmlFor={`${l.key}-notes`} className={gridLabel}>Σημείωση</Label>
                          <textarea id={`${l.key}-notes`} rows={1} value={l.notes} onChange={(e) => patchLine(l.key, { notes: e.target.value })} disabled={readOnly} maxLength={500} placeholder="π.χ. μόνο σε υγρούς χώρους"
                            data-ai-context="Σημείωση υλικού σε συνταγή τοποθέτησης — σύντομη οδηγία για τον τεχνίτη."
                            className="field-sizing-content min-h-9 w-full rounded-md border border-input bg-transparent px-3 py-1.5 text-(length:--fs-13) shadow-xs outline-hidden focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50" />
                        </div>
                      </div>
                    )}
                    {l.lastBuy != null && <p className="mt-1 text-(length:--fs-11) text-muted-foreground sm:pl-7">Τελευταία αγορά: {eur.format(l.lastBuy)}{l.unit ? ` / ${l.unit}` : ''}</p>}
                    {touched && lineErr && <p role="alert" className="mt-1 text-(length:--fs-11) text-destructive sm:pl-7">{lineErr}</p>}
                  </li>
                ))}
              </ul>
              {!readOnly && (
                <div className="mt-3">
                  <Label htmlFor="recipe-add-line" className="mb-1 flex items-center gap-1.5 text-(length:--fs-12)"><FiPlus className="size-3.5" aria-hidden /> Προσθήκη υλικού</Label>
                  <RegistrySearch id="recipe-add-line" kind="product" onPick={addLine} label="" />
                </div>
              )}
            </div>
          )}

          {/* ── Βήμα: Εργατικά ── */}
          {step === 'labor' && (
            <div>
              <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                <div>
                  <Label htmlFor="recipe-labor" className="mb-1 block text-(length:--fs-12)">Εργατικά ανά m² (€)</Label>
                  <Input id="recipe-labor" inputMode="decimal" value={labor} onChange={(e) => setLabor(e.target.value)} disabled={readOnly} placeholder="0,00" className={field} aria-invalid={touched && !!errors.labor} />
                  {err('labor')}
                </div>
                <div className="min-w-0">
                  <Label htmlFor="recipe-labor-item" className="mb-1 block text-(length:--fs-12)">Υπηρεσία εργατικών (για τον προϋπολογισμό έργου)</Label>
                  {laborItem ? (
                    <PickedItem code={laborItem.code} name={laborItem.name} tone="#7C3AED" disabled={readOnly} onClear={() => setLaborItem(null)} />
                  ) : readOnly ? (
                    <p className="text-(length:--fs-13) text-muted-foreground">Δεν έχει οριστεί.</p>
                  ) : (
                    <RegistrySearch id="recipe-labor-item" kind="service" onPick={(p) => setLaborItem({ mtrl: p.id, code: p.code, name: p.name })} label="" />
                  )}
                  {!laborItem && (laborN ?? 0) > 0 ? (
                    <p role="status" className="mt-1.5 flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-(length:--fs-12) text-amber-900 ring-1 ring-inset ring-amber-200">
                      <FiAlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span>Λείπει η υπηρεσία εργατικών: στις προσφορές τα εργατικά μπαίνουν ως ελεύθερη γραμμή και <b>δεν περνούν στον προϋπολογισμό του έργου</b> με την ενεργοποίηση. Διαλέξτε π.χ. «Τοποθέτηση υλικών».</span>
                    </p>
                  ) : !readOnly && <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Κάντε κλικ στο πεδίο για τη λίστα υπηρεσιών. Τα εργατικά γράφονται ως αυτή η υπηρεσία (m² × εργατικά/m²) στην προσφορά.</p>}
                </div>
              </div>
            </div>
          )}

          {/* ── Βήμα: Στάδια (σύνθετη) ── */}
          {step === 'stages' && (
            <div>
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span className="text-(length:--fs-12) tabular-nums text-muted-foreground">{stages.length}/6 · {eur.format(compositeCost.total)}/m²</span>
              </div>
              <Callout tone="example" icon={<FiZap className="size-3.5" />}><b>Παράδειγμα «Μπάνιο — πλήρης τοποθέτηση»:</b> 1 Στεγανοποίηση → 2 Υπόστρωμα → 3 Πλακάκι δαπέδου → 4 Πλακάκι τοίχου.</Callout>

              <div className="mb-4">
                <Label htmlFor="recipe-name" className="mb-1 block text-(length:--fs-12)">Όνομα σύνθετης συνταγής <span className="text-destructive">*</span></Label>
                <Input id="recipe-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={160} disabled={readOnly} aria-invalid={touched && !!errors.name} placeholder="π.χ. Μπάνιο — πλήρης τοποθέτηση" />
                {err('name')}
              </div>

              {stages.length === 0 && (
                <p className="mb-3 rounded-lg bg-muted/50 px-3 py-4 text-center text-(length:--fs-12) text-muted-foreground">Πρόσθεσε στάδια από τις υπάρχουσες απλές συνταγές.</p>
              )}
              <ul className="space-y-2">
                {stages.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-foreground text-(length:--fs-13) font-bold tabular-nums text-white">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <KindBadge kind={s.kind} />
                      <p className="truncate text-(length:--fs-13) font-medium">{s.name}</p>
                    </div>
                    <span className="shrink-0 text-right"><span className="block text-(length:--fs-13) font-semibold tabular-nums">{eur.format(s.cost.total)}</span><span className="block text-(length:--fs-11) text-muted-foreground">/m²</span></span>
                    {!readOnly && (
                      <div className="flex shrink-0 items-center">
                        <button type="button" onClick={() => moveStage(s.id, -1)} disabled={i === 0} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:cursor-default disabled:opacity-30" aria-label={`Μετακίνηση «${s.name}» πάνω`}>↑</button>
                        <button type="button" onClick={() => moveStage(s.id, 1)} disabled={i === stages.length - 1} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:cursor-default disabled:opacity-30" aria-label={`Μετακίνηση «${s.name}» κάτω`}>↓</button>
                        <button type="button" onClick={() => removeStage(s.id)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Αφαίρεση «${s.name}»`}><FiTrash2 className="size-4" aria-hidden /></button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {!readOnly && stages.length < 6 && (
                <div className="mt-3">
                  <Label htmlFor="stage-add" className="mb-1 flex items-center gap-1.5 text-(length:--fs-12)"><FiPlus className="size-3.5" aria-hidden /> Προσθήκη σταδίου</Label>
                  <select id="stage-add" value="" onChange={(e) => { if (e.target.value) { addStage(e.target.value); e.currentTarget.value = ''; } }}
                    className="h-9 w-full cursor-pointer rounded-lg border border-input bg-background px-2 text-(length:--fs-13) outline-hidden focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
                    <option value="">— Διάλεξε υπάρχουσα συνταγή —</option>
                    {RECIPE_KINDS.map((k) => {
                      const g = stagePool.filter((t) => t.kind === k);
                      return g.length ? <optgroup key={k} label={RECIPE_KIND_META[k].plural}>{g.map((t) => <option key={t.id} value={t.id}>{t.name} · {eur.format(t.cost.total)}/m²</option>)}</optgroup> : null;
                    })}
                  </select>
                  {stagePool.length === 0 && <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Δεν υπάρχουν άλλες απλές συνταγές για στάδια — φτιάξε πρώτα τις επιμέρους.</p>}
                </div>
              )}
            </div>
          )}

          {/* ── Βήμα: Σύνοψη ── */}
          {step === 'summary' && (
            <div>
              {touched && !valid && (
                <Callout tone="warn" icon={<FiAlertTriangle className="size-3.5" />}>Υπάρχουν πεδία που χρειάζονται διόρθωση. Πατήστε σε ένα βήμα πάνω για να τα δείτε σημειωμένα με κόκκινο.</Callout>
              )}

              <div className="rounded-lg border border-border p-3">
                <Label htmlFor="recipe-area" className="mb-1 block text-(length:--fs-12)">Υπολογισμός για τετραγωνικά (m²)</Label>
                <Input id="recipe-area" inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} className={`${field} max-w-[160px]`} />
                {mode === 'composite' ? (
                  <table className="mt-3 w-full text-(length:--fs-12)">
                    <thead className="text-left text-(length:--fs-11) text-muted-foreground">
                      <tr><th className="pb-1 font-medium">Στάδιο</th><th className="pb-1 text-right font-medium">€/m²</th><th className="pb-1 text-right font-medium">Σύνολο</th></tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {stages.map((s, i) => (
                        <tr key={s.id}>
                          <td className="max-w-0 truncate py-1 pr-2" title={s.name}>{i + 1}. {s.name}</td>
                          <td className="whitespace-nowrap py-1 text-right tabular-nums">{eur.format(s.cost.total)}</td>
                          <td className="whitespace-nowrap py-1 pl-2 text-right tabular-nums">{eur.format(s.cost.total * (Number.isFinite(areaN) ? areaN : 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border font-semibold"><td className="pt-1.5">Σύνολο</td><td className="pt-1.5 text-right tabular-nums">{eur.format(compositeCost.total)}</td><td className="whitespace-nowrap pt-1.5 text-right tabular-nums">{eur.format(compositeCost.total * (Number.isFinite(areaN) ? areaN : 0))}</td></tr>
                    </tfoot>
                  </table>
                ) : (
                <table className="mt-3 w-full text-(length:--fs-12)">
                  <thead className="text-left text-(length:--fs-11) text-muted-foreground">
                    <tr><th className="pb-1 font-medium">Υλικό</th><th className="pb-1 text-right font-medium">Χρειάζεται</th><th className="pb-1 text-right font-medium">Παραγγελία</th><th className="pb-1 text-right font-medium">€</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {forArea.rows.map((r) => (
                      <React.Fragment key={r.key}>
                      <tr>
                        <td className="max-w-0 truncate py-1 pr-2" title={r.name}>{r.name}</td>
                        <td className="whitespace-nowrap py-1 text-right tabular-nums">{num(r.qty)}{r.unit ? ` ${r.unit}` : ''}</td>
                        <td className="whitespace-nowrap py-1 pl-2 text-right tabular-nums">
                          {r.pack
                            ? <span title={r.pack.leftover > 0 ? `Περισσεύουν ${num(r.pack.leftover)}${r.unit ? ` ${r.unit}` : ''}` : 'Χωρίς υπόλοιπο'}>
                                {num(r.pack.packs, 0)} × {r.packLabel || 'συσκ.'}
                                {r.pack.leftover > 0 && <span className="text-amber-700"> (+{num(r.pack.leftover)})</span>}
                              </span>
                            : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="whitespace-nowrap py-1 pl-2 text-right tabular-nums">{eur.format(r.cost)}</td>
                      </tr>
                      {showSteps && r.steps.length > 0 && (
                        <tr>
                          <td colSpan={4} className="pb-2 pl-3">
                            <ol className="space-y-0.5 border-l-2 border-sky-500/40 pl-2.5 text-(length:--fs-11) text-muted-foreground">
                              {r.steps.map((t, i) => (
                                <li key={i} className="flex gap-1.5">
                                  <span className="tabular-nums text-sky-700 dark:text-sky-400">{i + 1}.</span>
                                  <span>{t}</span>
                                </li>
                              ))}
                            </ol>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    ))}
                    <tr><td className="py-1 pr-2">Εργατικά</td><td /><td /><td className="whitespace-nowrap py-1 pl-2 text-right tabular-nums">{eur.format(forArea.labor)}</td></tr>
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-border font-semibold"><td className="pt-1.5">Σύνολο</td><td /><td /><td className="whitespace-nowrap pt-1.5 text-right tabular-nums">{eur.format(forArea.total)}</td></tr>
                  </tfoot>
                </table>
                )}
                {mode !== 'composite' && (
                  <button
                    type="button"
                    onClick={() => setShowSteps((v) => !v)}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-(length:--fs-11) text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                    aria-expanded={showSteps}
                  >
                    {showSteps ? <FiChevronUp className="size-3.5" aria-hidden /> : <FiChevronDown className="size-3.5" aria-hidden />}
                    {showSteps ? 'Κρύψε τα βήματα' : 'Πώς βγήκε κάθε ποσότητα'}
                  </button>
                )}
                {mode !== 'composite' && (
                  <p className="mt-2 text-(length:--fs-11) text-muted-foreground">
                    {areaAdd > 0
                      ? <>Φύρα κύριου υλικού <b className="font-medium text-foreground tabular-nums">{num(effectiveWastePct(safe(wasteN), areaSafe), 2)}%</b> — {num(safe(wasteN), 2)}% της συνταγής <b>+{areaAdd}%</b> επειδή τα {num(areaSafe, 2)} m² είναι μικρή επιφάνεια. Τα βοηθητικά δεν κόβονται· εκεί μετράει η συσκευασία.</>
                      : <>Φύρα κύριου υλικού {num(safe(wasteN), 2)}% — πάνω από 40 m² δεν μπαίνει προσαύξηση μικρού χώρου.</>}
                  </p>
                )}
                {mode !== 'composite' && minSqm > 0 && (
                  <p className={cn('mt-2 flex items-start gap-1.5 rounded-md px-2 py-1.5 text-(length:--fs-12) ring-1 ring-inset',
                    areaSafe > 0 && areaSafe < minSqm
                      ? 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-800'
                      : 'bg-muted/50 text-muted-foreground ring-transparent')}>
                    <FiPackage className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>
                      Ελάχιστη επιφάνεια <b className="font-medium tabular-nums">{num(minSqm, 2)} m²</b> — τόσο καλύπτει η μικρότερη κλειστή συσκευασία (κιβώτιο ή σετ) και δεν σπάει.
                      {areaSafe > 0 && areaSafe < minSqm && <> Στα {num(areaSafe, 2)} m² ο πελάτης πληρώνει υλικό που δεν θα μπει.</>}
                    </span>
                  </p>
                )}
              </div>

              <Callout tone="info" icon={<FiInfo className="size-3.5" />}>Όταν η συνταγή μπει σε προσφορά/έργο: το κύριο υλικό & τα βοηθητικά γράφονται ως είδη (ποσότητα × m², με φύρα) και τα εργατικά ως η υπηρεσία που διάλεξες.</Callout>
            </div>
          )}
        </section>

        {/* ── Πλοήγηση βημάτων ── */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-xs">
          <Button type="button" variant="ghost" onClick={goPrev} disabled={cur === 0} className="gap-1.5">
            <FiArrowLeft className="size-4" aria-hidden /> Πίσω
          </Button>
          <span className="text-(length:--fs-12) text-muted-foreground tabular-nums">Βήμα {cur + 1} από {steps.length}</span>
          {isLast ? (
            readOnly ? <span className="text-(length:--fs-12) text-muted-foreground">Μόνο προβολή</span> : (
              <Button type="submit" disabled={busy} className="gap-1.5 text-white hover:opacity-90" style={{ backgroundColor: tone }}>
                {busy ? <FiLoader className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <FiSave className="size-4" aria-hidden />}
                {busy ? 'Αποθήκευση…' : initial ? 'Αποθήκευση αλλαγών' : 'Δημιουργία συνταγής'}
              </Button>
            )
          ) : (
            <Button type="button" onClick={goNext} className="gap-1.5" style={{ backgroundColor: tone, color: '#fff' }}>
              Επόμενο <FiArrowRight className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {/* ── Σύνοψη (πάντα ορατή) ── */}
      <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <section className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-(length:--fs-14) font-semibold">Κόστος ανά m²</h2>
            <KindBadge kind={kind} />
          </div>
          <dl className="space-y-1.5 text-(length:--fs-13)">
            {mode === 'composite' ? (<>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Υλικά (στάδια)</dt><dd className="tabular-nums">{eur.format(compositeCost.material + compositeCost.accessories)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Εργατικά (στάδια)</dt><dd className="tabular-nums">{eur.format(compositeCost.labor)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Στάδια</dt><dd className="tabular-nums">{stages.length}</dd></div>
            </>) : (<>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Κύριο υλικό{safe(wasteN) ? ` (+${num(safe(wasteN), 2)}%)` : ''}</dt><dd className="tabular-nums">{eur.format(cost.material)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Βοηθητικά υλικά</dt><dd className="tabular-nums">{eur.format(cost.accessories)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Εργατικά</dt><dd className="tabular-nums">{eur.format(cost.labor)}</dd></div>
            </>)}
            <div className="flex justify-between gap-2 border-t border-border pt-1.5 text-(length:--fs-16) font-semibold" style={{ color: tone }}>
              <dt>Σύνολο κόστους</dt><dd className="tabular-nums">{eur.format(totalCost)}</dd>
            </div>
          </dl>

          {/* Άλλο το κόστος, άλλο η τιμή πώλησης: το περιθώριο είναι πεδίο της συνταγής. */}
          <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="recipe-margin" className="text-(length:--fs-12) text-muted-foreground">Περιθώριο (%)</Label>
              <Input id="recipe-margin" inputMode="decimal" value={margin} onChange={(e) => setMargin(e.target.value)} disabled={readOnly}
                placeholder="0" className="h-8 w-24 text-right text-(length:--fs-13) tabular-nums" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-(length:--fs-13) font-semibold">Τιμή πώλησης / m²</span>
              <span className="text-(length:--fs-16) font-semibold tabular-nums" style={{ color: tone }}>{eur.format(sellPerSqm)}</span>
            </div>
            {marginPct > 0 && (
              <p className="mt-1 text-(length:--fs-11) text-muted-foreground tabular-nums">
                {eur.format(totalCost)} + {num(marginPct)}% = κέρδος {eur.format(sellPerSqm - totalCost)} ανά m²
              </p>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-dashed border-border bg-card p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-(length:--fs-12) font-semibold uppercase tracking-wide text-muted-foreground">{mode === 'composite' ? 'Στάδια' : 'Τι μπαίνει στην προσφορά'}</h2>
            {mode !== 'composite' && (
              <label htmlFor="recipe-detail" className="flex cursor-pointer items-center gap-1.5 text-(length:--fs-11) text-muted-foreground">
                <Checkbox id="recipe-detail" checked={offerDetail} disabled={readOnly} onCheckedChange={(v) => setOfferDetail(v === true)} />
                <span>Αναλυτικά</span>
              </label>
            )}
          </div>
          <ul className="space-y-1 text-(length:--fs-12)">
            {mode === 'composite' ? (
              stages.length
                ? stages.map((s, i) => <li key={s.id} className="flex justify-between gap-2"><span className="min-w-0 truncate">{i + 1}. {s.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{eur.format(s.cost.total)}/m²</span></li>)
                : <li className="text-muted-foreground">Δεν υπάρχουν στάδια ακόμη.</li>
            ) : !offerDetail ? (
              <li className="flex justify-between gap-2">
                <span className="min-w-0 truncate">Τοποθέτηση — {name.trim() || RECIPE_KIND_META[kind].label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{eur.format(sellPerSqm)}/m²</span>
              </li>
            ) : (<>
              <li className="flex justify-between gap-2"><span className="min-w-0 truncate">{main?.name ?? `${RECIPE_KIND_META[kind].label} (κύριο υλικό)`}</span><span className="shrink-0 tabular-nums text-muted-foreground">{eur.format(cost.material)}/m²</span></li>
              {calcLines.map((l, i) => <li key={i} className="flex justify-between gap-2"><span className="min-w-0 truncate">{l.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{eur.format(lineCostPerSqm(l))}/m²</span></li>)}
              <li className="flex justify-between gap-2"><span className="min-w-0 truncate">{laborItem?.name ?? 'Εργασία τοποθέτησης'}</span><span className="shrink-0 tabular-nums text-muted-foreground">{eur.format(cost.labor)}/m²</span></li>
            </>)}
          </ul>
          {mode !== 'composite' && !offerDetail && (
            <p className="mt-2 text-(length:--fs-11) text-muted-foreground">Ο πελάτης βλέπει μόνο αυτή τη γραμμή — η σύνθεση μένει εσωτερική.</p>
          )}
          {mode !== 'composite' && noPrice.length > 0 && (
            <p className="mt-2 flex items-start gap-1 text-(length:--fs-11) text-amber-700">
              <FiAlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span>Χωρίς τιμή: {noPrice.join(' · ')}. Το κόστος βγαίνει μικρότερο από το πραγματικό.</span>
            </p>
          )}
          {mode !== 'composite' && !laborItem && safe(laborN) > 0 && <p className="mt-2 flex items-start gap-1 text-(length:--fs-11) text-amber-700"><FiAlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden /> Τα εργατικά δεν θα περάσουν στον προϋπολογισμό χωρίς υπηρεσία.</p>}
        </section>

        {!readOnly && serverError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-(length:--fs-12) text-destructive">{serverError}</p>}
        {!readOnly && valid && <p className="flex items-center gap-1.5 text-(length:--fs-12) text-emerald-700"><FiCheckCircle className="size-3.5" aria-hidden /> Η συνταγή είναι έτοιμη για αποθήκευση.</p>}
      </aside>
    </form>
  );
}
