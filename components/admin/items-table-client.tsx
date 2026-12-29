'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { type ColumnDef } from '@tanstack/react-table';
import { FiRefreshCw, FiEdit2, FiSlash, FiHash, FiAlertTriangle, FiMoreVertical, FiEdit3, FiCopy, FiTool, FiGlobe } from 'react-icons/fi';
import { ItemWebResearchDialog } from '@/components/admin/item-web-research-dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ItemEditDialog } from '@/components/admin/item-edit-dialog';
import { ItemExpandPanel } from '@/components/admin/item-expand-panel';
import { InstallGuideDialog } from '@/components/admin/item-media/install-guide-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { TagChip } from '@/components/ui/tag-chip';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FormSection, RowHint, fieldCls } from '@/components/admin/form-kit';
import { DataTable } from '@/components/ui/data-table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { syncErrorMessage } from '@/lib/softone-sync/sync-error';

import { MultiSelectCombo, type MultiGroup } from '@/components/ui/multi-select-combo';
import { filterByItemGroups, itemGroupColor, itemGroupFilterOptions } from '@/lib/item-groups';
import { SOURCE_LABEL, kgPerUnit, m3PerUnit, type LoadSource, type ShippingItem } from '@/lib/shipping-load';

/** Ομάδα του είδους (πρόταση ή ανατεθειμένη) — lib/item-groups.ts. */
export type ItemGroupTag = { key: string; name: string; path: string; status: string; review: boolean };

export type ItemRecord = {
  mtrl: number;
  code: string;
  code1: string | null;
  code2: string | null;
  name: string;
  name2: string | null;
  price: number | null;
  isService: boolean;
  isActive?: boolean;
  /** Μικρογραφία της κύριας φωτογραφίας (ItemMedia) — αν υπάρχει. */
  thumbUrl?: string | null;
  /** Υπόλοιπα ανά αποθήκη (καθρέφτης SoftoneStock) — μόνο είδη. */
  stock?: Record<string, number>;
  /** Ομάδα κατηγοριοποίησης (ιεραρχία ομάδων) — null αν δεν υπάρχει πρόταση. */
  group?: ItemGroupTag | null;
  /** Τελευταία αγορά από τα παραστατικά του SoftOne: κόστος μονάδας και προμηθευτής. */
  lastBuy?: { cost: number; date: string; fincode: string; supplier: string | null } | null;
};

/** Μικρό badge ομάδας: χρώμα του κλάδου· διακεκομμένο περίγραμμα όσο είναι μόνο πρόταση. */
function GroupBadge({ g }: { g: ItemGroupTag }) {
  const applied = g.status === 'APPLIED';
  return (
    <TagChip
      color={itemGroupColor(g.key)} strong={applied} dashed={!applied}
      title={`${g.path}${applied ? '' : ' · πρόταση (δεν έχει περάσει στο SoftOne)'}${g.review ? ' · θέλει έλεγχο' : ''}`}
    >
      {g.name}
    </TagChip>
  );
}

const qtyFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 });
/** Ποσότητα: 0 αχνό, αρνητικό κόκκινο με σύμβολο (όχι μόνο χρώμα). */
function Qty({ v, strong }: { v: number; strong?: boolean }) {
  if (v === 0) return <span className="block text-right tabular-nums text-muted-foreground">0</span>;
  return (
    <span className={cn('block text-right tabular-nums', v < 0 ? 'font-semibold text-destructive' : strong ? 'font-semibold text-foreground' : 'text-foreground')}>
      {qtyFmt.format(v)}
    </span>
  );
}

/**
 * Διόρθωση ΥΠΑΡΧΟΥΣΑΣ εγγραφής στο SoftOne: νέος κωδικός ή αδρανοποίηση. Ποτέ διαγραφή — η
 * αδρανοποίηση αναιρείται από το SoftOne, η διαγραφή όχι.
 */
function ItemActions({ row, onDone }: { row: ItemRecord; onDone: () => void }) {
  const [mode, setMode] = React.useState<'code' | 'deactivate' | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [guide, setGuide] = React.useState(false);
  const [research, setResearch] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const openCode = async () => {
    setMode('code');
    setCode('');
    // Πρόταση από την αρίθμηση της εγκατάστασης — ο χρήστης μπορεί να γράψει άλλον.
    const r = await fetch(`/api/admin/ocr/new-items/next-code?kind=${row.isService ? 'service' : 'product'}`).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    if (d?.code) setCode((c) => c || String(d.code));
  };

  const submit = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/softone/items/${row.mtrl}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'code' ? { code } : { deactivate: true }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d.message ?? 'Η ενημέρωση απέτυχε.'); return; }
      toast.success(mode === 'code'
        ? `Νέος κωδικός ${d.after.code} (ήταν ${d.before.code}) — επαληθεύτηκε στο SoftOne.`
        : `Η εγγραφή ${d.before.code} αδρανοποιήθηκε στο SoftOne.`);
      setMode(null);
      onDone();
    } catch {
      toast.error('Σφάλμα δικτύου — δεν έγινε καμία αλλαγή.');
    } finally { setBusy(false); }
  };

  return (
    <div className="flex justify-end gap-1">
      {/* Οι ενέργειες διαχείρισης ζουν ΠΑΝΤΑ σε dropdown (κανόνας του project). */}
      <DropdownMenu>
        <DropdownMenuTrigger
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
          aria-label={`Ενέργειες για ${row.code}`}
        >
          <FiMoreVertical className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="truncate text-(length:--fs-11) font-semibold text-muted-foreground">{row.code} · {row.name}</DropdownMenuLabel>
          <DropdownMenuItem className="cursor-pointer gap-2 text-(length:--fs-12)" onSelect={() => setEditing(true)}>
            <FiEdit3 className="size-3.5" aria-hidden /> Επεξεργασία στοιχείων
          </DropdownMenuItem>
          {!row.isService && <DropdownMenuItem className="cursor-pointer gap-2 text-(length:--fs-12)" onSelect={() => setResearch(true)}>
            <FiGlobe className="size-3.5" aria-hidden /> Χαρακτηριστικά & φωτογραφίες web
          </DropdownMenuItem>}
          <DropdownMenuItem className="cursor-pointer gap-2 text-(length:--fs-12)" onSelect={() => setGuide(true)}>
            <FiTool className="size-3.5 text-amber-700 dark:text-amber-400" aria-hidden /> Οδηγίες εγκατάστασης
          </DropdownMenuItem>
          <DropdownMenuItem className="cursor-pointer gap-2 text-(length:--fs-12)" onSelect={() => void openCode()}>
            <FiEdit2 className="size-3.5" aria-hidden /> Αλλαγή κωδικού
          </DropdownMenuItem>
          <DropdownMenuItem
            className="cursor-pointer gap-2 text-(length:--fs-12)"
            onSelect={() => { navigator.clipboard.writeText(row.code).then(() => toast.success(`Αντιγράφηκε ο κωδικός ${row.code}`), () => toast.error('Δεν επετράπη η αντιγραφή')); }}
          >
            <FiCopy className="size-3.5" aria-hidden /> Αντιγραφή κωδικού
          </DropdownMenuItem>
          {row.isActive !== false && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" className="cursor-pointer gap-2 text-(length:--fs-12)" onSelect={() => setMode('deactivate')}>
                <FiSlash className="size-3.5" aria-hidden /> Αδρανοποίηση
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ItemEditDialog mtrl={editing ? row.mtrl : null} open={editing} onOpenChange={setEditing} onSaved={onDone} />
      {research && <ItemWebResearchDialog row={row} onClose={() => setResearch(false)} onSaved={onDone} />}
      {guide && <InstallGuideDialog mtrl={row.mtrl} open={guide} onOpenChange={setGuide} canManage />}
      <Dialog open={mode !== null} onOpenChange={(o) => { if (!o && !busy) setMode(null); }}>
        <DialogContent className="w-[95vw] gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogHeader className="flex-row items-center gap-3 border-b border-border px-4 py-2.5 pr-12">
            <span aria-hidden className={cn('grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4',
              mode === 'deactivate' ? 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300' : 'bg-sisyphus-50 text-sisyphus-600 dark:bg-sisyphus-500/15')}>
              {mode === 'deactivate' ? <FiSlash /> : <FiEdit2 />}
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-(length:--fs-15)">{mode === 'code' ? 'Αλλαγή κωδικού' : 'Αδρανοποίηση εγγραφής'}</DialogTitle>
              <DialogDescription className="truncate text-(length:--fs-11)" title={`${row.code} — ${row.name}`}>
                {row.code} — {row.name}
              </DialogDescription>
            </div>
          </DialogHeader>
          <div className="space-y-3 bg-muted/20 px-4 py-3">
            {mode === 'code' ? (
              <FormSection tone="amber" icon={<FiHash />} title="Κωδικός">
                <div className="grid grid-cols-12 gap-x-3 gap-y-2">
                  <Field label="Τρέχων" className="col-span-5">
                    <div className={cn(fieldCls, 'flex items-center truncate rounded-lg border border-border bg-muted/50 px-2.5 font-mono text-muted-foreground')}>{row.code || '—'}</div>
                  </Field>
                  <Field label="Νέος κωδικός" required htmlFor={`item-code-${row.mtrl}`} className="col-span-7">
                    <Input id={`item-code-${row.mtrl}`} value={code} onChange={(e) => setCode(e.target.value)} autoFocus
                      className={cn(fieldCls, 'font-mono')} />
                  </Field>
                </div>
                <RowHint>Ελέγχεται η μάσκα και η μοναδικότητα σε όλο το μητρώο. Οι γραμμές παραστατικών μένουν συνδεδεμένες.</RowHint>
              </FormSection>
            ) : (
              <div role="note" className="flex gap-2.5 rounded-lg border border-red-500/25 bg-red-50/60 px-3 py-2.5 dark:bg-red-500/10">
                <FiAlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-300" />
                <p className="text-(length:--fs-13) text-foreground">
                  Η εγγραφή θα γίνει <strong>ανενεργή</strong> στο SoftOne και δεν θα προτείνεται για νέες γραμμές. Δεν διαγράφεται:
                  αν χρειαστεί, ενεργοποιείται ξανά από το SoftOne.
                </p>
              </div>
            )}
          </div>
          <DialogFooter className="mx-0 mb-0 gap-2 border-t border-border bg-card px-4 py-2.5">
            <Button variant="outline" onClick={() => setMode(null)} disabled={busy}>Άκυρο</Button>
            <Button onClick={submit} disabled={busy || (mode === 'code' && !code.trim())}
              variant={mode === 'deactivate' ? 'destructive' : 'default'}>
              {busy ? 'Αποστολή…' : mode === 'code' ? 'Αλλαγή στο SoftOne' : 'Αδρανοποίηση'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const DASH = <span className="text-muted-foreground/40">—</span>;
const mono = (v: string | null) =>
  v ? <span className="font-mono text-(length:--fs-12) tabular-nums text-muted-foreground">{v}</span> : DASH;

function fmtPrice(n: number | null) {
  if (n == null || n === 0) return DASH;
  return <span className="tabular-nums">{new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' }).format(n)}</span>;
}

/**
 * Μαζικές ενέργειες στις επιλεγμένες γραμμές. Γράφει ΜΙΑ-ΜΙΑ μέσω του ίδιου endpoint με τη
 * μεμονωμένη αδρανοποίηση, ώστε κάθε εγγραφή να επαληθεύεται ζωντανά στο SoftOne — ποτέ διαγραφή.
 */
function ItemsBulkActions({ rows, allRows, variant, clear, onDone }: {
  rows: ItemRecord[];
  /** Ό,τι δείχνει ο πίνακας με τα τρέχοντα φίλτρα — η εξαγωγή πέφτει εδώ όταν δεν υπάρχει επιλογή. */
  allRows: ItemRecord[];
  variant: 'products' | 'services';
  clear: () => void;
  onDone: () => void;
}) {
  const [confirming, setConfirming] = React.useState(false);
  const [done, setDone] = React.useState<number | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const eligible = rows.filter((r) => r.isActive !== false);
  const exportRows = rows.length > 0 ? rows : allRows;

  // Απογραφή: το φύλλο φτιάχνεται στον server (ίδια δεδομένα με τη λίστα) και κατεβαίνει εδώ.
  const exportXlsx = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/admin/items/stocktake', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: variant, mtrls: exportRows.map((r) => r.mtrl) }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.message ?? 'Η εξαγωγή απέτυχε.');
        return;
      }
      const blob = await res.blob();
      const name = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('Content-Disposition') ?? '')?.[1];
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name ? decodeURIComponent(name) : 'apografi.xlsx';
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success(`Κατέβηκε φύλλο απογραφής με ${exportRows.length.toLocaleString('el-GR')} γραμμές.`);
    } catch {
      toast.error('Σφάλμα δικτύου — το αρχείο δεν κατέβηκε.');
    } finally { setExporting(false); }
  };

  const run = async () => {
    setDone(0);
    let ok = 0;
    let already = 0;
    const fails: string[] = [];
    for (const r of eligible) {
      const res = await fetch(`/api/admin/softone/items/${r.mtrl}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deactivate: true }),
      }).catch(() => null);
      const d = res ? await res.json().catch(() => ({})) : {};
      if (res?.ok) ok++;
      else if (d.error === 'already_inactive') already++;
      else fails.push(`${r.code}: ${d.message ?? 'σφάλμα δικτύου'}`);
      setDone((n) => (n ?? 0) + 1);
    }
    setDone(null);
    setConfirming(false);
    if (ok > 0) toast.success(`Αδρανοποιήθηκαν ${ok} εγγραφές στο SoftOne${already ? ` · ${already} ήταν ήδη ανενεργές` : ''}`);
    else if (already > 0 && fails.length === 0) toast.info(`Όλες οι επιλεγμένες (${already}) ήταν ήδη ανενεργές.`);
    if (fails.length > 0) {
      toast.error(`${fails.length} δεν αδρανοποιήθηκαν`, { description: fails.slice(0, 5).join(' · ') });
    }
    clear();
    onDone();
  };

  const busy = done !== null;
  return (
    <>
      <Select
        value=""
        onValueChange={(v) => {
          if (v === 'deactivate') setConfirming(true);
          if (v === 'export') void exportXlsx();
        }}
      >
        <SelectTrigger size="sm" className="w-[16rem] text-(length:--fs-12)" aria-label="Μαζικές ενέργειες" disabled={exporting}>
          <SelectValue placeholder={exporting ? 'Εξαγωγή…' : `Μαζικές ενέργειες${rows.length > 0 ? ` (${rows.length})` : ''}`} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="export" className="text-(length:--fs-12)">
            Εξαγωγή σε Excel για απογραφή ({exportRows.length.toLocaleString('el-GR')})
          </SelectItem>
          <SelectItem value="deactivate" disabled={eligible.length === 0} className="text-(length:--fs-12)">
            Αδρανοποίηση στο SoftOne{rows.length === 0 ? ' (διάλεξε γραμμές)' : ''}
          </SelectItem>
        </SelectContent>
      </Select>

      <Dialog open={confirming} onOpenChange={(o) => { if (!busy) setConfirming(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Αδρανοποίηση {eligible.length} εγγραφών</DialogTitle>
            <DialogDescription>
              Οι εγγραφές γίνονται ανενεργές στο SoftOne — δεν διαγράφονται και η ενέργεια αναιρείται από το SoftOne.
              {rows.length !== eligible.length && ` ${rows.length - eligible.length} από τις επιλεγμένες είναι ήδη ανενεργές και παραλείπονται.`}
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-48 overflow-y-auto rounded-md border border-border p-2 text-(length:--fs-12)">
            {eligible.slice(0, 50).map((r) => (
              <li key={r.mtrl} className="truncate"><span className="font-mono tabular-nums text-muted-foreground">{r.code}</span> · {r.name}</li>
            ))}
            {eligible.length > 50 && <li className="text-muted-foreground">…και άλλες {eligible.length - 50}</li>}
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>Άκυρο</Button>
            <Button variant="destructive" onClick={() => void run()} disabled={busy || eligible.length === 0}>
              {busy ? `Αδρανοποίηση… ${done} από ${eligible.length}` : 'Αδρανοποίηση'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Τα στοιχεία μεταφοράς μιας γραμμής, στη μορφή που θέλει ο υπολογισμός φορτίου. */
const shipOf = (r: { name: string; unitName?: string | null; weight?: number | null; grossWeight?: number | null; volume?: number | null; dim1?: number | null; dim2?: number | null; dim3?: number | null }): ShippingItem => ({
  name: r.name, unit: r.unitName ?? null,
  weight: r.weight ?? null, grossWeight: r.grossWeight ?? null, volume: r.volume ?? null,
  dim1: r.dim1 ?? null, dim2: r.dim2 ?? null, dim3: r.dim3 ?? null,
});
/** Μπορεί αυτό το είδος να μπει σε προσφορά μεταφορικών; Θέλει και κιλά και κυβικά. */
const shipOk = (r: Parameters<typeof shipOf>[0]) => kgPerUnit(shipOf(r)) != null && m3PerUnit(shipOf(r)) != null;

/** Αριθμός με υπόμνημα από πού βγήκε· «—» όταν δεν τον ξέρουμε, που δεν σημαίνει μηδέν. */
function ShipCell({ v, digits }: { v: { value: number; source: LoadSource } | null; digits: number }) {
  if (!v) return <span className="text-muted-foreground/60">—</span>;
  return (
    <span className="tabular-nums" title={SOURCE_LABEL[v.source]}>
      {v.value.toLocaleString('el-GR', { maximumFractionDigits: digits })}
      {v.source === 'unit' && <span className="ml-0.5 text-muted-foreground/70" aria-hidden>*</span>}
    </span>
  );
}

export function ItemsTableClient({
  rows,
  variant,
  canManage,
  lastSync,
  warehouses = [],
}: {
  rows: ItemRecord[];
  variant: 'products' | 'services';
  canManage: boolean;
  lastSync: string | null;
  /** Μία στήλη υπολοίπου ανά αποθήκη + «Σύνολο» (μόνο στα είδη). */
  warehouses?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  // Φίλτρο κατηγοριών (multi-select): φύλλα του δέντρου ομάδων + «Χωρίς κατηγορία».
  const [groupFilter, setGroupFilter] = React.useState<string[]>([]);
  /** Τα αδρανοποιημένα μένουν έξω: είναι ιστορικό, όχι δουλειά της ημέρας. */
  const [showInactive, setShowInactive] = React.useState(false);
  /** Μόνο όσα δεν δίνουν κιλά ή κυβικά — αυτά μπλοκάρουν τις προσφορές μεταφορικών. */
  const [onlyNoShipping, setOnlyNoShipping] = React.useState(false);
  const kind = variant === 'services' ? 'service' : 'item';
  const groupOptions = React.useMemo<MultiGroup[]>(() => itemGroupFilterOptions(rows, kind), [rows, kind]);
  const inactiveCount = React.useMemo(() => rows.filter((r) => r.isActive === false).length, [rows]);
  const noShippingCount = React.useMemo(
    () => (variant === 'products' ? rows.filter((r) => r.isActive !== false && !shipOk(r)).length : 0),
    [rows, variant],
  );
  const shownRows = React.useMemo(() => {
    const byGroup = filterByItemGroups(rows, groupFilter);
    const byActive = showInactive ? byGroup : byGroup.filter((r) => r.isActive !== false);
    return onlyNoShipping ? byActive.filter((r) => !shipOk(r)) : byActive;
  }, [rows, groupFilter, showInactive, onlyNoShipping]);

  const sync = async () => {
    setBusy(true);
    const res = await fetch('/api/admin/metadata/sync-items-softone', { method: 'POST' });
    // Στα είδη ανανεώνονται μαζί και τα υπόλοιπα αποθηκών — αλλιώς οι στήλες δείχνουν παλιές ποσότητες.
    const stock = res.ok && variant === 'products'
      ? await fetch('/api/admin/metadata/sync-stock-softone', { method: 'POST' }).then((r) => r.json().then((b) => ({ ok: r.ok, b }))).catch(() => null)
      : null;
    setBusy(false);
    if (res.ok) {
      const d = await res.json();
      const extra = stock?.ok ? ` · υπόλοιπα για ${Number(stock.b.items ?? 0).toLocaleString('el-GR')} είδη` : stock ? ' · τα υπόλοιπα δεν ανανεώθηκαν' : '';
      toast.success(`Συγχρονίστηκαν ${d.products.toLocaleString('el-GR')} είδη + ${d.services.toLocaleString('el-GR')} υπηρεσίες${extra}`);
      router.refresh();
    } else {
      const e = await res.json().catch(() => ({}));
      toast.error(syncErrorMessage(e, 'Αποτυχία συγχρονισμού'));
    }
  };

  const columns = React.useMemo<ColumnDef<ItemRecord>[]>(() => {
    const base: ColumnDef<ItemRecord>[] = [
      {
        accessorKey: 'code', header: 'Κωδικός', size: 130,
        cell: ({ row }) => <span className="font-mono text-(length:--fs-12) tabular-nums text-foreground">{row.original.code || '—'}</span>,
      },
      {
        accessorKey: 'name', header: 'Περιγραφή', size: 320,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            {row.original.thumbUrl
              ? <img src={row.original.thumbUrl} alt="" loading="lazy" className="size-7 shrink-0 rounded border border-border object-cover" />
              : <span aria-hidden className="size-7 shrink-0 rounded border border-dashed border-border bg-muted/40" />}
          <div className="min-w-0">
            <div className="font-medium text-foreground text-(length:--fs-12) truncate">
              {row.original.name || '—'}
              {row.original.isActive === false && <TagChip color="#5C5C5C" dashed className="ml-1.5 align-middle">Ανενεργό</TagChip>}
            </div>
            {row.original.name2 && <div className="text-(length:--fs-10) text-muted-foreground truncate">{row.original.name2}</div>}
            {row.original.group && <div className="mt-0.5 flex min-w-0"><GroupBadge g={row.original.group} /></div>}
          </div>
          </div>
        ),
      },
    ];
    // EAN + factory code only matter for products.
    if (variant === 'products') {
      base.push(
        { accessorKey: 'code1', header: 'Barcode / EAN', size: 150, cell: ({ row }) => mono(row.original.code1) },
        { accessorKey: 'code2', header: 'Κωδ. εργοστασίου', size: 160, cell: ({ row }) => mono(row.original.code2) },
      );
    }
    if (variant === 'products' && warehouses.length > 0) {
      for (const w of warehouses) {
        base.push({
          id: `wh_${w.id}`, header: () => <span className="truncate" title={w.name}>{w.name}</span>, size: 110,
          meta: { align: 'right' },
          accessorFn: (r) => r.stock?.[w.id] ?? 0,
          cell: ({ row }) => <Qty v={row.original.stock?.[w.id] ?? 0} />,
        });
      }
      base.push({
        id: 'stockTotal', header: 'Σύνολο', size: 100, meta: { align: 'right' },
        accessorFn: (r) => Object.values(r.stock ?? {}).reduce((a, b) => a + b, 0),
        cell: ({ row }) => <Qty v={Object.values(row.original.stock ?? {}).reduce((a, b) => a + b, 0)} strong />,
      });
    }
    // Μεταφορικά: τι ζυγίζει και τι πιάνει μία μονάδα. Κενό = δεν το ξέρουμε (το μητρώο είναι
    // σχεδόν άδειο εδώ) — το «—» δεν σημαίνει μηδέν.
    if (variant === 'products') {
      base.push(
        {
          id: 'shipKg', header: 'kg / μον.', size: 95, meta: { align: 'right' },
          accessorFn: (r) => kgPerUnit(shipOf(r))?.value ?? -1,
          cell: ({ row }) => <ShipCell v={kgPerUnit(shipOf(row.original))} digits={3} />,
        },
        {
          id: 'shipM3', header: 'm³ / μον.', size: 95, meta: { align: 'right' },
          accessorFn: (r) => m3PerUnit(shipOf(r))?.value ?? -1,
          cell: ({ row }) => <ShipCell v={m3PerUnit(shipOf(row.original))} digits={4} />,
        },
      );
    }
    base.push({
      accessorKey: 'price', header: 'Τιμή λιανικής', size: 130, meta: { align: 'right' },
      cell: ({ row }) => fmtPrice(row.original.price),
    });
    // Τελευταία αγορά: το κόστος που μετράει για την κοστολόγηση, και από ποιον το πήραμε.
    base.push(
      {
        id: 'lastBuyCost', header: 'Τελ. τιμή αγοράς', size: 135, meta: { align: 'right' },
        accessorFn: (r) => r.lastBuy?.cost ?? null,
        cell: ({ row }) => {
          const lb = row.original.lastBuy;
          if (!lb) return DASH;
          return (
            <span title={`${lb.fincode} · ${new Date(lb.date).toLocaleDateString('el-GR')}`} className="block text-right">
              <span className="tabular-nums">{new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' }).format(lb.cost)}</span>
              <span className="block text-(length:--fs-10) tabular-nums text-muted-foreground">{new Date(lb.date).toLocaleDateString('el-GR')}</span>
            </span>
          );
        },
      },
      {
        id: 'lastBuySupplier', header: 'Προμηθευτής τελ. αγοράς', size: 190,
        accessorFn: (r) => r.lastBuy?.supplier ?? '',
        cell: ({ row }) => {
          const sup = row.original.lastBuy?.supplier;
          return sup ? <span className="block truncate text-(length:--fs-12)" title={sup}>{sup}</span> : DASH;
        },
      },
    );
    if (canManage) {
      base.push({
        id: 'actions', header: () => <span className="sr-only">Ενέργειες</span>, size: 48, enableSorting: false,
        cell: ({ row }) => <ItemActions row={row.original} onDone={() => router.refresh()} />,
      });
    }
    return base;
  }, [variant, canManage, router, warehouses]);

  // Μπάρα: φίλτρο κατηγοριών δίπλα στην αναζήτηση, πλήθος όταν υπάρχει φίλτρο, συγχρονισμός στο τέλος.
  const toolbar = (
    <>
      {groupOptions.length > 0 && (
        <MultiSelectCombo id={`items-groups-${variant}`} label="Κατηγορία" groups={groupOptions} value={groupFilter} onChange={setGroupFilter} placeholder="Όλες" className="max-w-[18rem]" />
      )}
      {groupFilter.length > 0 && (
        <span className="text-(length:--fs-12) tabular-nums text-muted-foreground">
          {shownRows.length.toLocaleString('el-GR')} από {rows.length.toLocaleString('el-GR')}
        </span>
      )}
      {inactiveCount > 0 && (
        <label className="flex cursor-pointer items-center gap-1.5 text-(length:--fs-12) text-muted-foreground">
          <Checkbox checked={showInactive} onCheckedChange={(v) => setShowInactive(!!v)} aria-label="Εμφάνιση και των ανενεργών" />
          Και τα ανενεργά <span className="tabular-nums">({inactiveCount.toLocaleString('el-GR')})</span>
        </label>
      )}
      {variant === 'products' && noShippingCount > 0 && (
        <label className="flex cursor-pointer items-center gap-1.5 text-(length:--fs-12) text-muted-foreground" title="Είδη που δεν δίνουν κιλά ή κυβικά — χωρίς αυτά δεν βγαίνει προσφορά μεταφορικών">
          <Checkbox checked={onlyNoShipping} onCheckedChange={(v) => setOnlyNoShipping(!!v)} aria-label="Μόνο όσα δεν έχουν στοιχεία μεταφοράς" />
          Χωρίς μεταφορικά <span className="tabular-nums">({noShippingCount.toLocaleString('el-GR')})</span>
        </label>
      )}
      {canManage && (
        <Button variant="secondary" size="sm" onClick={sync} disabled={busy} title="Συγχρονισμός ειδών και υπολοίπων από SoftOne">
          <FiRefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} />
          <span className="hidden md:inline">{busy ? 'Συγχρονισμός…' : 'Συγχρονισμός'}</span>
        </Button>
      )}
    </>
  );

  return (
    <div className="space-y-2">
      <DataTable
        columns={columns}
        data={shownRows}
        searchKey="name"
        searchPlaceholder="Αναζήτηση (κωδικός, EAN, εργοστασίου, περιγραφή…)"
        persistKey={`admin.${variant}.table.v1`}
        /* Χωρίς οριζόντιο scroll: με τις στήλες αποθηκών ο πίνακας δεν χωράει σε laptop. Σειρά
           θυσίας από τη λιγότερο προς την περισσότερο χρήσιμη στη δουλειά. */
        responsiveHide={['code2', 'code1', 'lastBuySupplier', 'lastBuyCost']}
        /* Τα μεταφορικά αφορούν λίγους και θα έστενευαν την περιγραφή σε κάθε οθόνη: κρυφά από
           προεπιλογή, ανοίγουν από το μενού «Στήλες» όταν κάποιος τα συμπληρώνει. */
        initialColumnVisibility={variant === 'products' ? { shipKg: false, shipM3: false } : undefined}
        growColumnId="name"
        toolbar={toolbar}
        enableSelection={canManage}
        selectionToolbar={({ rows: sel, clear }) => (
          <ItemsBulkActions rows={sel} allRows={shownRows} variant={variant} clear={clear} onDone={() => router.refresh()} />
        )}
        // Ανοιγμένη γραμμή: Info (υπόλοιπα, στοιχεία) · Media · Αγορές.
        expandable={(r) => <ItemExpandPanel mtrl={r.mtrl} canManage={canManage} isService={r.isService} />}
        pageSize={50}
      />
      {lastSync && (
        <p className="text-(length:--fs-11) text-muted-foreground">
          Τελευταίος συγχρονισμός: {new Date(lastSync).toLocaleString('el-GR')}
        </p>
      )}
    </div>
  );
}
