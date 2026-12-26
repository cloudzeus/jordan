'use client';

// Βήμα 3 — Μία εργασία, όλη. Αριστερά τα υλικά και οι γραμμές της, δεξιά η ταυτότητά της: τι
// παραδίδεται, ποιο συνεργείο, πότε θέλουμε να γίνει. Από κάτω οι έλεγχοι: τι λείπει από αυτή την
// τοποθέτηση και τι περισσεύει σε σχέση με τα πρότυπα κατανάλωσης, με την πηγή τους.

import * as React from 'react';
import { toast } from 'sonner';
import {
  FiAlertTriangle, FiArrowLeft, FiCloud, FiExternalLink, FiLayers, FiLoader, FiPackage, FiPlus, FiSearch, FiTool, FiX,
} from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { eur } from '@/lib/contracts/core';
import { checkWork, type CheckNorm, type WorkCheck } from '@/lib/contracts/checks-core';
import { AREA_KIND_LABEL } from '@/lib/contracts/areas-core';
import { KNOWHOW_LABEL } from '@/lib/contracts/knowhow-core';
import { scopeInclude, type RecipeKind, type RecipeLineRole } from '@/lib/install-recipes-core';
import type { EditorArea } from './areas-section';
import type { EditorTask } from './schedule-section';
import { MicButton } from './pickers';

export type WorkLine = { uid: string; mtrl: number | null; name: string; qty: number; unit: string | null; net: number };

/** Οδηγία από επίσημη πηγή — ό,τι γυρίζει η αναζήτηση της εργασίας. */
type Finding = { topic: string; instruction: string; sourceUrl: string; sourceTitle: string; evidence: string };

const field = 'h-8 text-(length:--fs-12)';
const lbl = 'mb-0.5 block text-(length:--fs-11) text-muted-foreground';
const select = 'h-8 w-full rounded-md border border-input bg-background px-2 text-(length:--fs-12) disabled:opacity-60';
const textarea = 'w-full field-sizing-content min-h-[4.5rem] max-h-56 resize-y rounded-md border border-input bg-transparent px-2.5 py-1.5 text-(length:--fs-12) leading-relaxed outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70';

const CHECK_TONE: Record<WorkCheck['level'], string> = {
  MISSING: 'border-amber-200 bg-amber-50/70 text-amber-900',
  HIGH: 'border-rose-200 bg-rose-50/70 text-rose-900',
  LOW: 'border-sky-200 bg-sky-50/70 text-sky-900',
};

export function WorkPanel({
  work, area, areas, lines, linesNode, registryNode, parties, offerScope, contractId, readOnly, materialKind,
  onPatch, onBack, onAddFromRecipe, onAddFromRegistry, onAddFree, onAddSupervision,
}: {
  work: EditorTask;
  /** Το είδος της συνταγής, όταν η εργασία δείχνει σε μία — αλλιώς μαντεύεται από το όνομα του υλικού. */
  materialKind?: RecipeKind | null;
  area: EditorArea | null;
  areas: EditorArea[];
  lines: WorkLine[];
  /** Οι γραμμές όπως τις ζωγραφίζει ο επεξεργαστής (ίδιο row με τα υπόλοιπα βήματα). */
  linesNode: React.ReactNode;
  /** Η αναζήτηση μητρώου, ΜΕΣΑ στο κουτί: το κουμπί που την ανοίγει είναι εδώ, όχι στη σελίδα. */
  registryNode?: React.ReactNode;
  parties: { key: string; name: string }[];
  offerScope: string;
  contractId: string | null;
  readOnly?: boolean;
  onPatch: (patch: Partial<EditorTask>) => void;
  onBack: () => void;
  onAddFromRecipe: () => void;
  onAddFromRegistry: (kind: 'product' | 'service') => void;
  onAddFree: (kind: 'MATERIAL' | 'SERVICE') => void;
  onAddSupervision: () => void;
}) {
  const [norms, setNorms] = React.useState<CheckNorm[]>([]);
  const [roles, setRoles] = React.useState<Record<number, RecipeLineRole>>({});
  const [research, setResearch] = React.useState<{ busy: boolean; note: string; findings: Finding[] } | null>(null);
  const [query, setQuery] = React.useState('');
  // Τεχνογνωσία: ό,τι ξέρουμε ήδη για αυτό το υλικό και τον χώρο, από το ίδιο ευρετήριο με τον βοηθό.
  const [know, setKnow] = React.useState<{ id: string; title: string; body: string; url: string | null; kind: string }[]>([]);
  const [saving, setSaving] = React.useState<string | null>(null);
  const kind = materialKind ?? guessKind(work.material?.label ?? '');
  // Όλα τα ονόματα των γραμμών: η γνώση ταιριάζει με τα λόγια, όχι με τον κωδικό του είδους.
  const materialNames = lines.map((l) => l.name).join('|');
  const areaKind = area?.kind ?? 'INDOOR';
  // Κάθε αναζήτηση γνώσης είναι μία κλήση embedding (κοστίζει). Ψάχνουμε μόνο όταν η εργασία έχει
  // υλικό ή γραμμές — όχι σε κάθε πλήκτρο του ονόματος — και με άνετο debounce.
  const hasMaterial = !!work.material || lines.length > 0;
  React.useEffect(() => {
    if (!hasMaterial) { setKnow([]); return; }
    const q = new URLSearchParams({ name: work.name || '', materialKind: kind, areaKind, materials: materialNames });
    let ignore = false;
    const t = setTimeout(() => {
      fetch(`/api/admin/knowhow?${q}`).then((r) => r.json()).then((j) => { if (!ignore) setKnow(j.hits ?? []); }).catch(() => null);
    }, 900);
    return () => { ignore = true; clearTimeout(t); };
  }, [work.name, kind, areaKind, materialNames, hasMaterial]);

  /** Κρατάει μια γνώση και την ξαναζητά αμέσως, ώστε να φανεί και εδώ. */
  const keepKnowhow = async (body: {
    kind: 'DATASHEET' | 'OWNER'; title: string; body: string; sourceUrl?: string | null; sourceTitle?: string | null;
  }, busyKey: string) => {
    setSaving(busyKey);
    try {
      const r = await fetch('/api/admin/knowhow', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, materialKind: kind, areaKind, contractId, taskId: work.key }),
      });
      if (!r.ok) { toast.error('Η γνώση δεν αποθηκεύτηκε'); return; }
      toast.success('Κρατήθηκε στην τεχνογνωσία');
      const q = new URLSearchParams({ name: work.name || '', materialKind: kind, areaKind, materials: materialNames });
      await fetch(`/api/admin/knowhow?${q}`).then((x) => x.json()).then((j) => setKnow(j.hits ?? [])).catch(() => null);
    } finally { setSaving(null); }
  };

  const mtrls = React.useMemo(() => lines.map((l) => l.mtrl).filter((x): x is number => !!x), [lines]);
  const mtrlKey = mtrls.join(',');

  // Τα πρότυπα και οι ρόλοι των ειδών έρχονται από τον server — εκεί ζουν οι συνταγές.
  React.useEffect(() => {
    // Χωρίς είδη δεν υπάρχει τι να συγκριθεί· ό,τι έχει μείνει από πριν δεν ενοχλεί (ο έλεγχος
    // κοιτάζει μόνο ρόλους που υπάρχουν στις γραμμές).
    if (!mtrlKey) return;
    const c = new AbortController();
    fetch(`/api/admin/contracts/norms?kind=${kind}&mtrls=${encodeURIComponent(mtrlKey)}`, { signal: c.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { setNorms(j?.norms ?? []); setRoles(j?.roles ?? {}); })
      .catch(() => null);
    return () => c.abort();
  }, [mtrlKey, kind]);
  const checks = React.useMemo(() => checkWork({
    kind, areaKind: area?.kind ?? 'INDOOR', scope: offerScope,
    floorM2: area?.floorM2 ?? 0, wallsM2: area?.wallsM2 ?? 0,
    lines: lines.map((l) => ({ role: (l.mtrl ? roles[l.mtrl] : null) ?? 'OTHER', qty: l.qty, unit: l.unit })),
    norms,
  }), [kind, area?.kind, area?.floorM2, area?.wallsM2, offerScope, lines, roles, norms]);

  const net = lines.reduce((t, l) => t + l.net, 0);
  const inc = scopeInclude(offerScope);

  async function runResearch() {
    if (!contractId) { toast.error('Αποθήκευσε πρώτα την προσφορά — η αναζήτηση χρειάζεται την εργασία στη βάση'); return; }
    setResearch({ busy: true, note: '', findings: [] });
    try {
      const r = await fetch(`/api/admin/contracts/${contractId}/works/${work.key}/research`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.trim() || null }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.message ?? 'Η αναζήτηση απέτυχε');
      setResearch({ busy: false, note: j.note ?? '', findings: j.findings ?? [] });
      if (!j.findings?.length) toast.info('Καμία επίσημη οδηγία δεν βρέθηκε — δοκίμασε πιο συγκεκριμένο ερώτημα');
    } catch (e) {
      setResearch(null);
      toast.error(e instanceof Error ? e.message : 'Η αναζήτηση απέτυχε');
    }
  }

  const addDeliverable = (text: string) => {
    const v = text.trim();
    if (!v || work.deliverables.includes(v)) return;
    onPatch({ deliverables: [...work.deliverables, v.slice(0, 300)] });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={onBack}>
          <FiArrowLeft className="size-3.5" aria-hidden />Όλοι οι χώροι
        </Button>
        <span className="text-(length:--fs-12) text-muted-foreground">
          {area ? `${area.name || 'Χώρος'} · ${AREA_KIND_LABEL[area.kind]} · ${(area.floorM2 + area.wallsM2).toLocaleString('el-GR', { maximumFractionDigits: 1 })} m²` : 'Χωρίς χώρο'}
        </span>
        <span className="ml-auto text-(length:--fs-14) font-semibold tabular-nums">{eur(net)}</span>
      </div>

      {/* ── Η ταυτότητα της εργασίας: μία πυκνή γραμμή πεδίων σε όλο το πλάτος ── */}
      <div className="grid grid-cols-12 gap-x-3 gap-y-2 rounded-lg border border-border bg-muted/20 p-3">
        <div className="col-span-12 md:col-span-6">
          <Label htmlFor={`${work.key}-name`} className={lbl}>Τι γίνεται *</Label>
          <Input
            id={`${work.key}-name`} value={work.name} disabled={readOnly} maxLength={200}
            placeholder="π.χ. Τοποθέτηση πέτρας στην αυλή"
            onChange={(e) => onPatch({ name: e.target.value })} className={field}
          />
        </div>
        <div className="col-span-6 md:col-span-3">
          <Label htmlFor={`${work.key}-area`} className={lbl}>Χώρος</Label>
          <select
            id={`${work.key}-area`} value={work.areaKey ?? ''} disabled={readOnly}
            onChange={(e) => onPatch({ areaKey: e.target.value || null })}
            className={select}
          >
            <option value="">— Χωρίς χώρο —</option>
            {areas.map((a) => <option key={a.key} value={a.key}>{a.name || 'Χώρος χωρίς όνομα'}</option>)}
          </select>
        </div>
        {parties.length > 0 && (
          <>
            <div className="col-span-6 md:col-span-3">
              <Label htmlFor={`${work.key}-party`} className={lbl}>Συνεργείο</Label>
              <select
                id={`${work.key}-party`} value={work.partyKey ?? ''} disabled={readOnly}
                onChange={(e) => onPatch({ partyKey: e.target.value || null, crewFee: e.target.value ? work.crewFee : null })}
                className={select}
              >
                <option value="">— Δεν ανατέθηκε —</option>
                {parties.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
            </div>
            <div className="col-span-4 md:col-span-2">
              <Label htmlFor={`${work.key}-fee`} className={lbl}>Αμοιβή €</Label>
              <Input
                id={`${work.key}-fee`} inputMode="decimal" disabled={readOnly || !work.partyKey}
                value={work.crewFee == null ? '' : String(work.crewFee).replace('.', ',')}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(',', '.'));
                  onPatch({ crewFee: e.target.value.trim() === '' ? null : Number.isFinite(n) ? n : 0 });
                }}
                className={cn(field, 'tabular-nums')}
              />
            </div>
          </>
        )}
        <div className="col-span-4 md:col-span-2">
          <Label htmlFor={`${work.key}-from`} className={lbl}>Από</Label>
          <Input id={`${work.key}-from`} type="date" value={work.wantedFrom ?? ''} disabled={readOnly}
            onChange={(e) => onPatch({ wantedFrom: e.target.value || null })} className={field} />
        </div>
        <div className="col-span-4 md:col-span-2">
          <Label htmlFor={`${work.key}-to`} className={lbl}>Έως</Label>
          <Input id={`${work.key}-to`} type="date" value={work.wantedTo ?? ''} disabled={readOnly}
            onChange={(e) => onPatch({ wantedTo: e.target.value || null })} className={field} />
        </div>
        <label className="col-span-12 flex h-8 cursor-pointer items-center gap-2 self-end text-(length:--fs-12) md:col-span-3">
          <input
            type="checkbox" checked={work.weatherDependent} disabled={readOnly}
            onChange={(e) => onPatch({ weatherDependent: e.target.checked })}
            className="size-3.5 cursor-pointer accent-sky-600"
          />
          <FiCloud className="size-3.5 text-sky-600" aria-hidden />
          Θέλει καλό καιρό
        </label>

        <div className="col-span-12 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${work.key}-desc`} className={lbl}>Λεπτομέρειες για το συνεργείο</Label>
            {!readOnly && <MicButton onText={(t) => onPatch({ description: `${work.description ? `${work.description} ` : ''}${t}` })} />}
          </div>
          <textarea
            id={`${work.key}-desc`} value={work.description ?? ''} disabled={readOnly} maxLength={5000}
            placeholder="Τι ακριβώς, πού, με τι προσοχή — ό,τι θα έλεγες στο τηλέφωνο"
            onChange={(e) => onPatch({ description: e.target.value || null })} className={textarea}
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className={lbl}>Παραδοτέα</Label>
            {!readOnly && <MicButton onText={(t) => addDeliverable(t)} />}
          </div>
          {work.deliverables.length > 0 && (
            <ul className="mb-1 flex flex-wrap gap-1">
              {work.deliverables.map((d) => (
                <li key={d} className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-(length:--fs-11) ring-1 ring-inset ring-border">
                  {d}
                  {!readOnly && (
                    <button
                      type="button" aria-label={`Αφαίρεση «${d}»`} className="cursor-pointer text-muted-foreground hover:text-destructive"
                      onClick={() => onPatch({ deliverables: work.deliverables.filter((x) => x !== d) })}
                    >
                      <FiX className="size-3" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <Input
              placeholder="Πάτα Enter: π.χ. «Καθαρή επιφάνεια», «Αρμοί γεμάτοι»"
              className={field}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addDeliverable(e.currentTarget.value);
                e.currentTarget.value = '';
              }}
            />
          )}
        </div>
      </div>

      {/* ── Τα υλικά και οι γραμμές της εργασίας, σε όλο το πλάτος ── */}
      <div className="rounded-lg border border-border">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
          <span className="mr-auto text-(length:--fs-12) font-medium">Υλικά &amp; εργασία</span>
          {!readOnly && (
            <>
              <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={onAddFromRecipe}>
                <FiLayers className="size-3.5" aria-hidden />Από συνταγή
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={() => onAddFromRegistry('product')}>
                <FiPackage className="size-3.5" aria-hidden />Υλικό
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={() => onAddFromRegistry('service')}>
                <FiTool className="size-3.5" aria-hidden />Υπηρεσία
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={() => onAddFree('MATERIAL')}>
                <FiPlus className="size-3.5" aria-hidden />Ελεύθερη γραμμή
              </Button>
              {inc.labor && (
                <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 text-(length:--fs-12)" onClick={onAddSupervision}>
                  <FiPlus className="size-3.5" aria-hidden />Επίβλεψη
                </Button>
              )}
            </>
          )}
        </div>
        {registryNode && <div className="px-3 pt-3">{registryNode}</div>}
        {lines.length === 0
          ? <p className="py-6 text-center text-(length:--fs-12) text-muted-foreground">Διάλεξε συνταγή τοποθέτησης — φέρνει μαζί κόλλα, αρμόστοκο και αστάρι.</p>
          : <div className="px-3 pb-1">{linesNode}</div>}
      </div>

      {/* ── Οι έλεγχοι: τι λείπει, τι περισσεύει ── */}
      {checks.length > 0 && (
        <ul className="space-y-1">
          {checks.map((c, i) => (
            <li key={`${c.level}-${c.role}-${i}`} className={cn('flex items-start gap-2 rounded-lg border px-3 py-1.5 text-(length:--fs-12)', CHECK_TONE[c.level])}>
              <FiAlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span className="min-w-0">{c.text}</span>
            </li>
          ))}
        </ul>
      )}
      {checks.length === 0 && lines.length > 0 && area && area.floorM2 + area.wallsM2 > 0 && (
        <p className="text-(length:--fs-11) text-muted-foreground">Ο έλεγχος δεν βρήκε κάτι: υπάρχουν όλα τα υλικά που θέλει αυτή η τοποθέτηση, στις αναμενόμενες ποσότητες.</p>
      )}
      {area && area.floorM2 + area.wallsM2 === 0 && (
        <p className="text-(length:--fs-11) text-muted-foreground">Βάλε τετραγωνικά στον χώρο για να ελεγχθούν και οι ποσότητες.</p>
      )}

      {/* ── Τι ξέρουμε ήδη ── */}
      {(know.length > 0 || !readOnly) && (
        <div className="rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-(length:--fs-12) font-semibold">Τεχνογνωσία {know.length > 0 && <span className="font-normal text-muted-foreground">· {know.length} {know.length === 1 ? 'σχετική' : 'σχετικές'}</span>}</h4>
            {!readOnly && work.description?.trim() && (
              <Button
                type="button" size="sm" variant="ghost" className="h-7 text-(length:--fs-11)" disabled={saving === 'own'}
                onClick={() => void keepKnowhow({ kind: 'OWNER', title: work.name || 'Τεχνογνωσία', body: work.description!.trim() }, 'own')}
              >
                Κράτα τις λεπτομέρειες ως γνώση
              </Button>
            )}
          </div>
          {know.length === 0
            ? <p className="mt-1 text-(length:--fs-11) text-muted-foreground">Δεν έχουμε ακόμη γραμμένη γνώση γι' αυτό το υλικό και τον χώρο. Κράτα ό,τι μαθαίνεις — θα εμφανίζεται μόνο του στην επόμενη ίδια δουλειά.</p>
            : (
              <ul className="mt-2 space-y-1.5">
                {know.map((k) => (
                  <li key={k.id} className="rounded-md border border-border px-2.5 py-1.5">
                    <p className="text-(length:--fs-12) font-medium">{k.title} <span className="font-normal text-muted-foreground">· {KNOWHOW_LABEL[k.kind as keyof typeof KNOWHOW_LABEL] ?? k.kind}</span></p>
                    <p className="whitespace-pre-wrap text-(length:--fs-12)">{k.body}</p>
                    <div className="mt-1 flex items-center gap-2">
                      {k.url && (
                        <a href={k.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-(length:--fs-11) text-primary hover:underline">
                          <FiExternalLink className="size-3" aria-hidden />Πηγή
                        </a>
                      )}
                      {!readOnly && (
                        <Button
                          type="button" size="sm" variant="ghost" className="h-6 text-(length:--fs-11)"
                          onClick={() => onPatch({ description: `${work.description ? `${work.description}\n` : ''}${k.body}` })}
                        >
                          Στις λεπτομέρειες
                        </Button>
                      )}
                      {!readOnly && (
                        <Button
                          type="button" size="sm" variant="ghost" className="h-6 text-(length:--fs-11)"
                          onClick={() => onPatch({ deliverables: [...work.deliverables, k.title] })}
                        >
                          Στα παραδοτέα
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </div>
      )}

      {/* ── Τι λένε οι επίσημες πηγές ── */}
      <div className="rounded-lg border border-border p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Label htmlFor={`${work.key}-q`} className={lbl}>Τι λένε οι επίσημες οδηγίες</Label>
            <Input
              id={`${work.key}-q`} value={query} disabled={readOnly}
              placeholder="π.χ. κατανάλωση κόλλας, χρόνος αναμονής, θερμοκρασία εφαρμογής"
              onChange={(e) => setQuery(e.target.value)} className={field}
            />
          </div>
          <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5" disabled={readOnly || research?.busy} onClick={() => void runResearch()}>
            {research?.busy ? <FiLoader className="size-3.5 animate-spin" aria-hidden /> : <FiSearch className="size-3.5" aria-hidden />}
            Αναζήτηση
          </Button>
        </div>
        {research?.note && <p className="mt-2 text-(length:--fs-11) text-muted-foreground">{research.note}</p>}
        {research && research.findings.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {research.findings.map((f) => (
              <li key={`${f.sourceUrl}-${f.topic}`} className="rounded-md border border-border px-2.5 py-1.5">
                <p className="text-(length:--fs-12) font-medium">{f.topic}</p>
                <p className="text-(length:--fs-12)">{f.instruction}</p>
                <p className="mt-0.5 text-(length:--fs-11) text-muted-foreground">«{f.evidence}»</p>
                <div className="mt-1 flex items-center gap-2">
                  <a href={f.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-(length:--fs-11) text-primary hover:underline">
                    <FiExternalLink className="size-3" aria-hidden />{f.sourceTitle}
                  </a>
                  {!readOnly && (
                    <Button
                      type="button" size="sm" variant="ghost" className="h-6 text-(length:--fs-11)"
                      onClick={() => onPatch({ description: `${work.description ? `${work.description}\n` : ''}${f.instruction} (${f.sourceTitle})` })}
                    >
                      Στις λεπτομέρειες
                    </Button>
                  )}
                  {!readOnly && (
                    <Button
                      type="button" size="sm" variant="ghost" className="h-6 text-(length:--fs-11)"
                      disabled={saving === f.sourceUrl}
                      onClick={() => void keepKnowhow({ kind: 'DATASHEET', title: f.topic, body: `${f.instruction}\n\n«${f.evidence}»`, sourceUrl: f.sourceUrl, sourceTitle: f.sourceTitle }, f.sourceUrl)}
                    >
                      Κράτα το ως γνώση
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Τι είδους τοποθέτηση είναι, από το όνομα του υλικού — ο έλεγχος χρειάζεται είδος για να κρίνει. */
function guessKind(label: string): RecipeKind {
  const n = label.toLowerCase();
  if (/μωσα|mosaic/.test(n)) return 'MOSAIC';
  if (/πετρ|πέτρ|λιθ|λίθ|μαρμ|stone/.test(n)) return 'STONE';
  if (/τσιμεντοκον|μικροτσιμ|microcement/.test(n)) return 'CEMENT_MORTAR';
  return 'TILE';
}

export { guessKind };
