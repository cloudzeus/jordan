'use client';

import * as React from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { type ColumnDef } from '@tanstack/react-table';
import { FiRefreshCw, FiGlobe, FiUsers, FiFileText, FiMoreVertical, FiEdit3, FiShield, FiEye, FiFolder, FiFilePlus, FiRepeat, FiMessageSquare, FiClock, FiMap, FiUserPlus, FiTrash2, FiBriefcase } from 'react-icons/fi';
import dynamic from 'next/dynamic';

const FloorPlanDialog = dynamic(() => import('@/components/admin/floorplan/floor-plan-dialog').then((m) => m.FloorPlanDialog), { ssr: false });
// Βαρύς διάλογος (ΑΑΔΕ, ΚΑΔ, VIES, εμπορικές κατηγορίες) — φορτώνεται μόνο όταν ανοίξει.
const CreateTraderDialog = dynamic(() => import('@/components/admin/create-trader-dialog').then((m) => m.CreateTraderDialog), { ssr: false });
const ProspectDialog = dynamic(() => import('@/components/admin/prospect-dialog').then((m) => m.ProspectDialog), { ssr: false });
const PartnerDialogs = dynamic(() => import('@/components/admin/partners/partner-row-actions').then((m) => m.PartnerDialogs), { ssr: false });
const PartnerFormDialog = dynamic(() => import('@/components/admin/partners/partner-dialogs').then((m) => m.PartnerFormDialog), { ssr: false });
const PartnerExpandPanel = dynamic(() => import('@/components/admin/partners/partner-expand-panel').then((m) => m.PartnerExpandPanel), { ssr: false });
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TraderEditDialog, type TraderDialogMode } from '@/components/admin/trader-edit-dialog';
import { TraderConvertDialog } from '@/components/admin/trader-convert-dialog';
import { MessageDialog } from '@/components/admin/message-dialog';
import { CONVERSION_BY_SODTYPE } from '@/lib/trader-convert';
import { isValidAfm } from '@/lib/ocr/validate';
import type { TraderKindName } from '@/lib/ocr/posting-target';
import { RARE_ROLES, hasSoftoneCard, ROLE_BY_SODTYPE, type ContactRow, type ContactRole } from '@/lib/contacts';
import { TraderExpandPanel, openTraderTab } from '@/components/admin/trader-expand-panel';
import { PartnerMenuItems, type PartnerMode } from '@/components/admin/partners/partner-row-actions';
import { PartnerOptionsContext } from '@/components/admin/partners/partner-dialogs';
import { confirmAction } from '@/components/ui/confirm-dialog';
import { deleteProspectAction } from '@/app/admin/traders/prospect-actions';
import { STATUS_LABEL, type ContractStatus } from '@/lib/contracts/core';
import type { PartnerLinkOptions, PartnerListRow } from '@/lib/partners';
import type { ProspectRow } from '@/lib/prospects';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TagChip } from '@/components/ui/tag-chip';
import { syncErrorMessage } from '@/lib/softone-sync/sync-error';

export type TraderRecord = {
  trdr: number;
  sodtype: number;
  kind: string;
  code: string;
  name: string;
  afm: string | null;
  doy: string | null;
  profession: string | null;
  address: string | null;
  district: string | null;
  zip: string | null;
  city: string | null;
  phone: string | null;
  phone2: string | null;
  fax: string | null;
  email: string | null;
  webpage: string | null;
  /** Σκαναρισμένα παραστατικά από αυτόν (συνδεδεμένα ή με τον ίδιο ΑΦΜ). */
  docCount?: number;
};

/**
 * Οι ρόλοι του πελατολογίου. `label` στον πληθυντικό για το πλακίδιο, `one` στον ενικό για το
 * chip της γραμμής. Τα χρώματα είναι γραμμένα inline (DG palette) ώστε ο Tailwind JIT να μην
 * τα καθαρίσει ποτέ.
 */
const ROLE_META: Record<ContactRole, { label: string; one: string; color: string; soft: string; ink: string }> = {
  customer: { label: 'Πελάτες',        one: 'Πελάτης',        color: '#0078D4', soft: '#EAF4FC', ink: '#0B4F8A' },
  supplier: { label: 'Προμηθευτές',    one: 'Προμηθευτής',    color: '#047857', soft: '#E8F7F0', ink: '#065F46' },
  prospect: { label: 'Δυνητικοί',      one: 'Δυνητικός',      color: '#B45309', soft: '#FFF4E5', ink: '#92400E' },
  partner:  { label: 'Συνεργάτες',     one: 'Συνεργάτης',     color: '#9333EA', soft: '#F6EEFF', ink: '#6B21A8' },
  debtor:   { label: 'Χρεώστες',       one: 'Χρεώστης',       color: '#6D28D9', soft: '#F3EEFF', ink: '#5B21B6' },
  creditor: { label: 'Πιστωτές',       one: 'Πιστωτής',       color: '#C2410C', soft: '#FFF1E6', ink: '#9A3412' },
  cash:     { label: 'Χρημ. λογ/σμοί', one: 'Χρημ. λογ/σμός', color: '#0F766E', soft: '#E6F6F4', ink: '#115E59' },
};
/** Στην πρώτη σειρά μόνο όσοι ρόλοι δουλεύονται· οι υπόλοιποι μαζεύονται σε ένα ήσυχο πλακίδιο. */
const MAIN_ROLES: ContactRole[] = ['customer', 'supplier', 'prospect', 'partner'];
const RARE = { label: 'Λοιπά SoftOne', one: 'Λοιπά', color: '#5C5C5C', soft: '#F3F2F1' };
type Filter = ContactRole | 'rare';

/** Chip ρόλου — η κοινή γλώσσα chip της εφαρμογής (βλ. components/ui/tag-chip). */
function RoleChip({ role, onClick }: { role: ContactRole; onClick?: () => void }) {
  const m = ROLE_META[role];
  return <TagChip color={m.color} onClick={onClick} title={onClick ? `Μόνο ${m.label}` : undefined}>{m.one}</TagChip>;
}
/**
 * Μαζικές ενέργειες. Όλες δουλεύουν πάνω στις γραμμές που έχει ήδη ο πίνακας — καμία κλήση στο
 * SoftOne, άρα καμία αναμονή. Χωρίς επιλογή πέφτουν σε ΟΛΕΣ τις γραμμές του τρέχοντος φίλτρου,
 * που είναι και η συνηθισμένη δουλειά («κατέβασέ μου τους προμηθευτές»).
 */
const CSV_COLS: [string, (c: ContactRow) => string][] = [
  ['Κωδικός', (c) => c.code],
  ['Επωνυμία', (c) => c.name],
  ['Ρόλοι', (c) => c.roles.map((r) => ROLE_META[r].one).join(' + ')],
  ['Α.Φ.Μ.', (c) => c.afm ?? ''],
  ['Δ.Ο.Υ.', (c) => c.doy ?? ''],
  ['Δραστηριότητα', (c) => c.note ?? c.profession ?? ''],
  ['Διεύθυνση', (c) => c.address ?? ''],
  ['Πόλη', (c) => c.city ?? ''],
  ['Τ.Κ.', (c) => c.zip ?? ''],
  ['Τηλέφωνο', (c) => c.phone ?? ''],
  ['Τηλέφωνο 2', (c) => c.phone2 ?? ''],
  ['Email', (c) => c.email ?? ''],
  ['Ιστοσελίδα', (c) => c.webpage ?? ''],
];

function ContactsBulkActions({ rows, allRows, clear }: { rows: ContactRow[]; allRows: ContactRow[]; clear: () => void }) {
  const target = rows.length > 0 ? rows : allRows;
  const n = target.length.toLocaleString('el-GR');

  /** Ερωτηματικό και BOM: έτσι το ανοίγει το Excel σε ελληνικά Windows χωρίς «σπασμένους» χαρακτήρες. */
  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const body = [CSV_COLS.map(([h]) => esc(h)).join(';'), ...target.map((c) => CSV_COLS.map(([, get]) => esc(get(c))).join(';'))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' }));
    a.download = `pelatologio-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Κατέβηκε αρχείο με ${n} επαφές.`);
  };

  const copy = async (what: 'email' | 'phone') => {
    const label = what === 'email' ? 'διευθύνσεις' : 'τηλέφωνα';
    const vals = [...new Set(target.map((c) => (what === 'email' ? c.email : c.phone)).filter((v): v is string => !!v?.trim()).map((v) => v.trim()))];
    if (vals.length === 0) { toast.info(`Καμία από τις ${n} επαφές δεν έχει ${label}.`); return; }
    try {
      await navigator.clipboard.writeText(vals.join(', '));
      const missing = target.length - vals.length;
      toast.success(`Αντιγράφηκαν ${vals.length} ${label}${missing > 0 ? ` · ${missing} επαφές δεν είχαν` : ''}`);
    } catch { toast.error('Ο browser δεν επέτρεψε την αντιγραφή.'); }
  };

  return (
    <div className="flex items-center gap-2">
      <Select
        value=""
        onValueChange={(v) => {
          if (v === 'csv') exportCsv();
          if (v === 'email' || v === 'phone') void copy(v);
        }}
      >
        <SelectTrigger size="sm" className="w-[15rem] text-(length:--fs-12)" aria-label="Μαζικές ενέργειες">
          <SelectValue placeholder={rows.length > 0 ? `Μαζικές ενέργειες (${rows.length})` : 'Μαζικές ενέργειες (όλες)'} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="csv" className="text-(length:--fs-12)">Εξαγωγή σε CSV ({n})</SelectItem>
          <SelectItem value="email" className="text-(length:--fs-12)">Αντιγραφή email ({n})</SelectItem>
          <SelectItem value="phone" className="text-(length:--fs-12)">Αντιγραφή τηλεφώνων ({n})</SelectItem>
        </SelectContent>
      </Select>
      {rows.length > 0 && (
        <Button variant="ghost" size="sm" onClick={clear} className="text-(length:--fs-12)">Καθάρισμα</Button>
      )}
    </div>
  );
}

const DASH = <span className="text-muted-foreground/40">—</span>;
const muted = (v: string | null, mono = false) =>
  v ? <span className={cn('text-(length:--fs-12) text-muted-foreground', mono && 'font-mono tabular-nums')}>{v}</span> : DASH;
const normalizeUrl = (w: string) => (/^https?:\/\//i.test(w) ? w : `https://${w}`);
/** Ξένος ΑΦΜ = πρόθεμα χώρας (εκτός EL/GR). */
const foreignAfm = (afm: string | null) => !!afm && /^[A-Z]{2,3}\d/i.test(afm.replace(/[\s.-]/g, '')) && !/^(EL|GR)/i.test(afm.trim());
/** Τύποι που τροποποιούνται (προμηθευτές, πελάτες, χρεώστες, πιστωτές). */
const EDITABLE = new Set([12, 13, 15, 16]);

/**
 * Επιλεγμένο πλακίδιο → τύπος της νέας καρτέλας SoftOne. Ο «χρηματικός λογαριασμός» λείπει
 * επίτηδες (δεν είναι καρτέλα με ΑΦΜ), όπως και οι τοπικοί ρόλοι: δυνητικός και συνεργάτης
 * δεν φτιάχνουν καρτέλα. Χωρίς επιλογή, προεπιλογή ο πελάτης — ο πολυπληθέστερος.
 */
const CREATE_KIND_BY_ROLE: Partial<Record<ContactRole, TraderKindName>> = {
  customer: 'customer', supplier: 'supplier', debtor: 'debtor', creditor: 'creditor',
};

export function TradersView({
  rows,
  canManage,
  canFiles = false,
  canOffer = false,
  canPartners = false,
  partnerOptions = { customers: [], projects: [] },
  lastSync,
}: {
  rows: ContactRow[];
  canManage: boolean;
  /** partners.manage: οι ενέργειες του συνεργάτη μέσα στη γραμμή. */
  canPartners?: boolean;
  /** Πελάτες και έργα για τους διαλόγους σύνδεσης του συνεργάτη. */
  partnerOptions?: PartnerLinkOptions;
  /** projects.manage: «Νέα προσφορά…» στους πελάτες (wizard με ή χωρίς χαρτογράφηση κάτοψης). */
  canOffer?: boolean;
  /** files.read: καρτέλα «Αρχεία» + ενέργεια «Αρχεία & φάκελοι» */
  canFiles?: boolean;
  lastSync: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [busy, setBusy] = React.useState(false);
  /** Ανοιχτό παράθυρο τροποποίησης/εξακρίβωσης. */
  const [dialog, setDialog] = React.useState<{ trdr: number; mode: TraderDialogMode } | null>(null);
  /** Wizard «Νέα προσφορά» — μένει στη θέση του μετά το κλείσιμο, ώστε το εργαλείο κάτοψης να κρατά την κατάσταση. */
  const [planFor, setPlanFor] = React.useState<{ trdr: number; label: string } | null>(null);
  /** Καρτέλα για «Μετατροπή σε προμηθευτή/πιστωτή» (νέα καρτέλα του άλλου τύπου). */
  const [converting, setConverting] = React.useState<number | null>(null);
  const [messaging, setMessaging] = React.useState<{ trdr: number; label: string } | null>(null);
  /** Ανοιχτός διάλογος «Νέος συναλλασσόμενος» — η τιμή είναι ο επιλεγμένος τύπος. */
  const [creating, setCreating] = React.useState<TraderKindName | null>(null);
  /** Δυνητικός: στοιχεία (νέος όταν `row` είναι null) και διαστασιολόγηση κάτοψης. */
  const [prospectEdit, setProspectEdit] = React.useState<{ row: ProspectRow | null } | null>(null);
  const [prospectPlan, setProspectPlan] = React.useState<ProspectRow | null>(null);
  /** Συνεργάτης: ποια εγγραφή και ποιος διάλογος· `newPartner` για καινούργιο. */
  const [partnerMode, setPartnerMode] = React.useState<{ row: PartnerListRow; mode: PartnerMode } | null>(null);
  const [newPartner, setNewPartner] = React.useState(false);

  const removeProspect = React.useCallback(async (p: ProspectRow) => {
    const ok = await confirmAction({
      title: `Διαγραφή του δυνητικού πελάτη «${p.name}»;`,
      message: p.contracts.length
        ? `Έχει ${p.contracts.length} προσφορά/ές — θα διαγραφούν μαζί του.`
        : 'Η εγγραφή είναι μόνο τοπική· το SoftOne δεν αγγίζεται.',
      confirmLabel: 'Διαγραφή', destructive: true,
    });
    if (!ok) return;
    const r = await deleteProspectAction(p.id);
    if (r.ok) { toast.success('Ο δυνητικός πελάτης διαγράφηκε'); router.refresh(); } else toast.error(r.message);
  }, [router]);

  /**
   * Μετρητές ΑΝΑ ΡΟΛΟ. Μια γραμμή μπορεί να έχει δύο ρόλους, άρα το άθροισμα των πλακιδίων
   * ξεπερνά το σύνολο των γραμμών — σωστό, και δεν χρειάζεται εξήγηση στην οθόνη.
   */
  const counts = React.useMemo(() => {
    const m = new Map<Filter, number>();
    for (const r of rows) {
      for (const role of r.roles) m.set(role, (m.get(role) ?? 0) + 1);
      if (r.roles.some((x) => RARE_ROLES.has(x))) m.set('rare', (m.get('rare') ?? 0) + 1);
    }
    return m;
  }, [rows]);
  const tiles = React.useMemo(
    () => MAIN_ROLES.filter((r) => (counts.get(r) ?? 0) > 0).map((r) => ({ key: r as Filter, ...ROLE_META[r], count: counts.get(r) ?? 0 })),
    [counts],
  );

  /**
   * `?type=` κρατά το όνομά του: ο βοηθός και το wiki δίνουν ήδη `?type=13`. Αριθμός =
   * SODTYPE παλιού συνδέσμου και μεταφράζεται σε ρόλο· αλλιώς όνομα ρόλου ή `rare`.
   */
  const raw = search.get('type');
  const activeType: Filter | null = React.useMemo(() => {
    if (!raw) return null;
    if (raw === 'rare') return 'rare';
    const n = Number(raw);
    if (Number.isFinite(n) && ROLE_BY_SODTYPE[n]) return ROLE_BY_SODTYPE[n];
    return raw in ROLE_META ? (raw as ContactRole) : null;
  }, [raw]);
  const selectType = (t: Filter | null) => {
    const p = new URLSearchParams(search.toString());
    if (t == null || t === activeType) p.delete('type'); else p.set('type', t);
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  /** Δεύτερο φίλτρο, ΜΟΝΟ στους συνεργάτες: η κατηγορία τους. Καθαρίζει μόλις αλλάξει πλακίδιο. */
  const [category, setCategory] = React.useState<string | null>(null);
  const partnerCategories = React.useMemo(() => {
    const m = new Map<string, { name: string; color: string | null; count: number }>();
    for (const r of rows) {
      const c = r.partner;
      if (!c?.categoryId || !c.categoryName) continue;
      const e = m.get(c.categoryId);
      if (e) e.count += 1;
      else m.set(c.categoryId, { name: c.categoryName, color: c.categoryColor, count: 1 });
    }
    return [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => a.name.localeCompare(b.name, 'el'));
  }, [rows]);

  const visible = React.useMemo(() => {
    const base = activeType == null ? rows
      : activeType === 'rare' ? rows.filter((r) => r.roles.some((x) => RARE_ROLES.has(x)))
        : rows.filter((r) => r.roles.includes(activeType));
    if (activeType !== 'partner' || !category) return base;
    return base.filter((r) => r.partner?.categoryId === category);
  }, [rows, activeType, category]);
  const active = activeType == null ? null : activeType === 'rare' ? RARE : ROLE_META[activeType];
  // Το φίλτρο κατηγορίας αφορά μόνο τους συνεργάτες — δεν επιβιώνει σε άλλο πλακίδιο.
  if (activeType !== 'partner' && category) setCategory(null);

  const sync = async () => {
    setBusy(true);
    const res = await fetch('/api/admin/metadata/sync-traders-softone', { method: 'POST' });
    setBusy(false);
    if (res.ok) {
      const d = await res.json();
      toast.success(`Συγχρονίστηκαν ${d.total.toLocaleString('el-GR')} συναλλασσόμενοι`);
      router.refresh();
    } else {
      const e = await res.json().catch(() => ({}));
      toast.error(syncErrorMessage(e, 'Αποτυχία συγχρονισμού'));
    }
  };

  const columns = React.useMemo<ColumnDef<ContactRow>[]>(() => {
    const cols: ColumnDef<ContactRow>[] = [
      {
        id: 'actions', header: '', size: 44, enableSorting: false, enableHiding: false,
        cell: ({ row }) => {
          const c = row.original;
          const card = hasSoftoneCard(c);
          const greek = card && isValidAfm(c.afm ?? '');
          const foreign = card && foreignAfm(c.afm);
          const editable = canManage && EDITABLE.has(c.sodtype);
          // Χωρίς TRDR δεν υπάρχει τίποτα να ρωτηθεί στο SoftOne. Οι εντολές μένουν ΟΡΑΤΕΣ με
          // τον λόγο δίπλα, ώστε να μη φαίνεται ότι χάθηκαν.
          const noCard = card ? undefined : <span className="ml-auto text-(length:--fs-10) text-muted-foreground">χωρίς καρτέλα</span>;
          return (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Ενέργειες για ${c.name}`}
              >
                <FiMoreVertical aria-hidden className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <DropdownMenuLabel className="truncate text-(length:--fs-11) font-normal text-muted-foreground">{c.code} · {c.name}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!card} onSelect={() => setMessaging({ trdr: c.trdr, label: `${c.code} · ${c.name}` })} className="text-(length:--fs-13)">
                  <FiMessageSquare aria-hidden className="mr-2 size-3.5" /> Επικοινωνία…{noCard}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!card} onSelect={() => { openTraderTab(c.trdr, 'history'); row.toggleExpanded(true); }} className="text-(length:--fs-13)">
                  <FiClock aria-hidden className="mr-2 size-3.5" /> Ιστορικό επικοινωνίας{noCard}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!card} onSelect={() => setDialog({ trdr: c.trdr, mode: 'edit' })} className="text-(length:--fs-13)">
                  {editable ? <><FiEdit3 aria-hidden className="mr-2 size-3.5" /> Τροποποίηση</> : <><FiEye aria-hidden className="mr-2 size-3.5" /> Προβολή καρτέλας</>}{noCard}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!greek} onSelect={() => setDialog({ trdr: c.trdr, mode: 'aade' })} className="text-(length:--fs-13)">
                  <FiShield aria-hidden className="mr-2 size-3.5" /> Εξακρίβωση ΑΑΔΕ
                  {!greek && <span className="ml-auto text-(length:--fs-10) text-muted-foreground">όχι ελληνικός ΑΦΜ</span>}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!foreign} onSelect={() => setDialog({ trdr: c.trdr, mode: 'vies' })} className="text-(length:--fs-13)">
                  <FiGlobe aria-hidden className="mr-2 size-3.5" /> Εξακρίβωση VIES
                  {!foreign && <span className="ml-auto text-(length:--fs-10) text-muted-foreground">όχι ξένος ΑΦΜ</span>}
                </DropdownMenuItem>
                {canManage && CONVERSION_BY_SODTYPE[c.sodtype] && (
                  <DropdownMenuItem onSelect={() => setConverting(c.trdr)} className="text-(length:--fs-13)">
                    <FiRepeat aria-hidden className="mr-2 size-3.5" /> Μετατροπή σε {CONVERSION_BY_SODTYPE[c.sodtype].toAcc}
                  </DropdownMenuItem>
                )}
                {canOffer && c.sodtype === 13 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => router.push(`/admin/projects/contracts/new?trdr=${c.trdr}`)} className="text-(length:--fs-13)">
                      <FiFilePlus aria-hidden className="mr-2 size-3.5" style={{ color: '#0E7490' }} /> Νέα προσφορά…
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setPlanFor({ trdr: c.trdr, label: `${c.code} · ${c.name}` })} className="text-(length:--fs-13)">
                      <FiMap aria-hidden className="mr-2 size-3.5" style={{ color: '#7C3AED' }} /> Προσθήκη κάτοψης…
                    </DropdownMenuItem>
                  </>
                )}
                {canOffer && c.prospect && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-(length:--fs-10) font-normal uppercase tracking-wide text-muted-foreground">Δυνητικός πελάτης</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => setProspectEdit({ row: c.prospect! })} className="text-(length:--fs-13)">
                      <FiEdit3 aria-hidden className="mr-2 size-3.5" style={{ color: '#B45309' }} /> Στοιχεία δυνητικού
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => router.push(c.prospect!.trdr ? `/admin/projects/contracts/new?trdr=${c.prospect!.trdr}` : `/admin/projects/contracts/new?prospect=${c.prospect!.id}`)} className="text-(length:--fs-13)">
                      <FiFilePlus aria-hidden className="mr-2 size-3.5" style={{ color: '#0E7490' }} /> Νέα προσφορά…
                    </DropdownMenuItem>
                    {!c.prospect.trdr && (
                      <DropdownMenuItem onSelect={() => setProspectPlan(c.prospect!)} className="text-(length:--fs-13)">
                        <FiMap aria-hidden className="mr-2 size-3.5" style={{ color: '#7C3AED' }} /> Διαστασιολόγηση κάτοψης…
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => void removeProspect(c.prospect!)} className="text-(length:--fs-13) text-destructive focus:text-destructive">
                      <FiTrash2 aria-hidden className="mr-2 size-3.5" /> Διαγραφή δυνητικού
                    </DropdownMenuItem>
                  </>
                )}
                {c.partner && <PartnerMenuItems row={c.partner} canManage={canPartners} onMode={(mode) => setPartnerMode({ row: c.partner!, mode })} />}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => row.toggleExpanded(true)} className="text-(length:--fs-13)">
                  <FiFileText aria-hidden className="mr-2 size-3.5" /> {card ? 'Καρτέλα & κινήσεις' : 'Στοιχεία'}{card && (c.docCount ?? 0) > 0 ? ` · ${c.docCount} σκαναρίσματα` : ''}
                </DropdownMenuItem>
                {canFiles && card && (
                  <DropdownMenuItem onSelect={() => { openTraderTab(c.trdr, 'files'); row.toggleExpanded(true); }} className="text-(length:--fs-13)">
                    <FiFolder aria-hidden className="mr-2 size-3.5" /> Αρχεία & φάκελοι
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
      {
        accessorKey: 'code', header: 'Κωδικός', size: 110,
        cell: ({ row }) => row.original.code
          ? <span className="font-mono text-(length:--fs-12) tabular-nums text-muted-foreground">{row.original.code}</span>
          : (
            <TagChip color="#5C5C5C" dashed title="Τοπική εγγραφή — δεν έχει καρτέλα στο SoftOne">Χωρίς καρτέλα</TagChip>
          ),
      },
      {
        accessorKey: 'name', header: 'Επωνυμία', size: 300,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate text-(length:--fs-12) font-medium text-foreground">{row.original.name || '—'}</div>
            {(row.original.note || row.original.profession) && (
              <div className="truncate text-(length:--fs-10) text-muted-foreground">{row.original.note || row.original.profession}</div>
            )}
          </div>
        ),
      },
      {
        id: 'docs', accessorFn: (r) => r.docCount ?? 0, header: 'Παραστατικά', size: 110,
        cell: ({ row }) => {
          const n = row.original.docCount ?? 0;
          return n > 0 ? (
            <button
              type="button" onClick={() => row.toggleExpanded()} aria-expanded={row.getIsExpanded()}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full bg-sisyphus-50 px-2 text-(length:--fs-11) font-semibold tabular-nums text-sisyphus-700 hover:bg-sisyphus-100 dark:bg-sisyphus-500/15 dark:text-sisyphus-300"
              title="Τα σκαναρισμένα παραστατικά του"
            >
              <FiFileText aria-hidden className="size-3" /> {n}
            </button>
          ) : DASH;
        },
      },
    ];
    cols.push({
      id: 'roles', header: 'Ρόλοι', size: 170, enableSorting: false,
      // Το accessorFn δίνει στην καθολική αναζήτηση κείμενο να πιάσει («προμηθευτ…»).
      accessorFn: (r) => r.roles.map((x) => ROLE_META[x].one).join(' '),
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1">
          {row.original.roles.map((r) => <RoleChip key={r} role={r} onClick={() => selectType(r)} />)}
        </div>
      ),
    });
    cols.push(
      { accessorKey: 'afm', header: 'Α.Φ.Μ.', size: 110, cell: ({ row }) => muted(row.original.afm, true) },
      { accessorKey: 'doy', header: 'Δ.Ο.Υ.', size: 130, cell: ({ row }) => muted(row.original.doy) },
      {
        accessorKey: 'address', header: 'Διεύθυνση', size: 220,
        cell: ({ row }) => {
          const c = row.original;
          const sub = [c.zip, c.city].filter(Boolean).join(' ');
          return (
            <div className="min-w-0">
              <div className="truncate text-(length:--fs-12) text-foreground">{c.address || '—'}</div>
              {sub && <div className="truncate text-(length:--fs-10) text-muted-foreground">{sub}</div>}
            </div>
          );
        },
      },
      {
        accessorKey: 'phone', header: 'Τηλέφωνα', size: 150,
        cell: ({ row }) => {
          const c = row.original;
          if (!c.phone && !c.phone2) return DASH;
          return (
            <div className="font-mono text-(length:--fs-12) tabular-nums">
              <div>{c.phone || ''}</div>
              {c.phone2 && <div className="text-(length:--fs-10) text-muted-foreground">{c.phone2}</div>}
            </div>
          );
        },
      },
      {
        accessorKey: 'email', header: 'Email', size: 210,
        cell: ({ row }) => {
          const em = row.original.email?.split(';').filter(Boolean) ?? [];
          if (em.length === 0) return DASH;
          return (
            <div className="min-w-0">
              {em.slice(0, 2).map((e, i) => (
                <div key={i} className="truncate text-(length:--fs-12)">
                  <a href={`mailto:${e.trim()}`} className="text-sisyphus-600 hover:underline">{e.trim()}</a>
                </div>
              ))}
            </div>
          );
        },
      },
      {
        accessorKey: 'webpage', header: 'Web', size: 160,
        cell: ({ row }) => {
          const w = row.original.webpage;
          if (!w) return DASH;
          return (
            <a href={normalizeUrl(w)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-(length:--fs-12) text-sisyphus-600 hover:underline">
              <FiGlobe className="h-3 w-3 shrink-0" /> <span className="truncate">{w}</span>
            </a>
          );
        },
      },
      { accessorKey: 'district', header: 'Περιοχή', size: 140, enableHiding: true, cell: ({ row }) => muted(row.original.district) },
      { accessorKey: 'fax', header: 'Fax', size: 130, enableHiding: true, cell: ({ row }) => muted(row.original.fax, true) },
    );
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeType, canManage, canOffer, canPartners, removeProspect, router]);

  const toolbar = canManage ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        onClick={() => setCreating(CREATE_KIND_BY_ROLE[activeType as ContactRole] ?? 'customer')}
      >
        <FiUserPlus className="mr-1.5 h-3.5 w-3.5" /> Νέος συναλλασσόμενος
      </Button>
      {canOffer && (
        <Button variant="secondary" size="sm" onClick={() => setProspectEdit({ row: null })}>
          <FiUserPlus className="mr-1.5 h-3.5 w-3.5" style={{ color: '#B45309' }} /> Νέος δυνητικός
        </Button>
      )}
      {canPartners && (
        <Button variant="secondary" size="sm" onClick={() => setNewPartner(true)}>
          <FiBriefcase className="mr-1.5 h-3.5 w-3.5" style={{ color: '#9333EA' }} /> Νέος συνεργάτης
        </Button>
      )}
      <Button variant="secondary" size="sm" onClick={sync} disabled={busy}>
        <FiRefreshCw className={cn('mr-1.5 h-3.5 w-3.5', busy && 'animate-spin')} />
        {busy ? 'Συγχρονισμός…' : 'Συγχρονισμός από SoftOne'}
      </Button>
    </div>
  ) : undefined;

  return (
    <PartnerOptionsContext.Provider value={partnerOptions}>
    <div className="space-y-4 rounded-lg bg-neutral-8 p-3 sm:p-4">
      {/* Type tiles — click filters, click again clears */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile active={activeType == null} onClick={() => selectType(null)} label="Όλοι" count={rows.length} color="#1A1A1A" soft="#F3F2F1" icon />
        {tiles.map((t) => (
          <Tile key={t.key} active={activeType === t.key} onClick={() => selectType(t.key)} label={t.label} count={t.count} color={t.color} soft={t.soft} />
        ))}
        {(counts.get('rare') ?? 0) > 0 && (
          <Tile
            active={activeType === 'rare'} onClick={() => selectType('rare')} label={RARE.label}
            count={counts.get('rare') ?? 0} color={RARE.color} soft={RARE.soft}
            hint="χρεώστες, πιστωτές, χρημ. λογ/σμοί"
          />
        )}
      </div>

      {activeType === 'partner' && partnerCategories.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-(length:--fs-11) font-semibold uppercase tracking-wide text-muted-foreground">Κατηγορία</span>
          <CatChip active={category == null} onClick={() => setCategory(null)} label="Όλες" count={partnerCategories.reduce((s, c) => s + c.count, 0)} color="#404040" />
          {partnerCategories.map((c) => (
            <CatChip key={c.id} active={category === c.id} onClick={() => setCategory(category === c.id ? null : c.id)} label={c.name} count={c.count} color={c.color ?? '#737373'} />
          ))}
        </div>
      )}

      <div className="rounded-md border border-border bg-white shadow-fluent-2">
        <div className="flex flex-wrap items-center gap-3 border-b border-border bg-neutral-4 px-3 py-2.5">
          <h2 className="text-(length:--fs-14) font-semibold text-foreground" style={active ? { color: active.color } : undefined}>
            {active ? active.label : 'Όλες οι επαφές'}
          </h2>
          <span className="rounded-full bg-sisyphus-50 px-2 py-0.5 text-(length:--fs-11) font-semibold tabular-nums text-sisyphus-700">
            {visible.length.toLocaleString('el-GR')}
          </span>
          {lastSync && (
            <span className="ml-auto text-(length:--fs-11) text-muted-foreground">
              Τελευταίος συγχρονισμός: {new Date(lastSync).toLocaleString('el-GR')}
            </span>
          )}
        </div>
        <div className="p-3">
          <DataTable
        /* ΣΕΙΡΑ ΘΥΣΙΑΣ: πρώτη η λιγότερο χρήσιμη. Κρύβονται όσες χρειαστεί ώστε ο πίνακας να
           ΧΩΡΑΕΙ — ποτέ οριζόντιο scroll. Το «Στήλες» υπερισχύει. */
        growColumnId="name"
        responsiveHide={['webpage', 'fax', 'district', 'email', 'address', 'phone', 'doy', 'docs', 'afm', 'code']}
            key={activeType ?? 'all'}
            filterAllColumns
            columns={columns}
            data={visible}
            searchKey="name"
            searchPlaceholder="Όνομα, ΑΦΜ, τηλέφωνο, email, κωδικός ή ρόλος"
            persistKey="admin.contacts.table.v1"
            // Στοιχεία (ΑΑΔΕ/VIES) · Καρτέλα · Έργα · Παραγγελίες · Σκαναρίσματα.
            expandable={(r) => (
              <>
                {hasSoftoneCard(r)
                  ? <TraderExpandPanel trader={r} canManage={canManage} canFiles={canFiles} onAction={(mode) => setDialog({ trdr: r.trdr, mode })} />
                  /* Ο συνεργάτης έχει δικό του, πλουσιότερο πάνελ — δεν επαναλαμβάνουμε τα ίδια στοιχεία από πάνω. */
                  : r.partner ? null : <LocalContactPanel row={r} />}
                {r.prospect && <ProspectOffers row={r.prospect} />}
                {r.partner && <PartnerExpandPanel row={r.partner} canManage={canPartners} />}
              </>
            )}
            toolbar={toolbar}
            enableSelection
            /* Η κεφαλίδα πιάνει και τις 430, όχι μόνο τη σελίδα: οι ενέργειες εδώ είναι ακίνδυνες
               (εξαγωγή, αντιγραφή) και η συνηθισμένη δουλειά αφορά όλη τη λίστα. */
            selectAllRows
            selectionToolbar={({ rows: sel, clear }) => <ContactsBulkActions rows={sel} allRows={visible} clear={clear} />}
          />
        </div>
      </div>
      {dialog && (
        <TraderEditDialog
          key={`${dialog.trdr}-${dialog.mode}`} trdr={dialog.trdr} mode={dialog.mode} canManage={canManage}
          open onOpenChange={(o) => { if (!o) setDialog(null); }}
        />
      )}
      {planFor && (
        <FloorPlanDialog
          key={planFor.trdr} owner={{ trdr: planFor.trdr }} projectLabel={planFor.label}
          open onOpenChange={(o) => { if (!o) setPlanFor(null); }}
          canSave={canFiles} canOffer={canManage}
        />
      )}
      {converting != null && (
        <TraderConvertDialog key={converting} trdr={converting} open onOpenChange={(o) => { if (!o) setConverting(null); }} />
      )}
      {messaging && (
        <MessageDialog open onOpenChange={(o) => { if (!o) setMessaging(null); }} trdr={messaging.trdr} label={messaging.label} />
      )}
      {prospectEdit && (
        <ProspectDialog
          open initial={prospectEdit.row} onOpenChange={(o) => { if (!o) setProspectEdit(null); }}
          onSaved={() => { setProspectEdit(null); router.refresh(); }}
        />
      )}
      {prospectPlan && (
        <FloorPlanDialog
          key={`prospect-${prospectPlan.id}`} owner={{ prospect: prospectPlan.id }} projectLabel={prospectPlan.name}
          open onOpenChange={(o) => { if (!o) { setProspectPlan(null); router.refresh(); } }}
          canSave={canFiles} canOffer={canOffer}
        />
      )}
      {partnerMode && (
        <PartnerDialogs row={partnerMode.row} mode={partnerMode.mode} onClose={() => setPartnerMode(null)} />
      )}
      {newPartner && (
        <PartnerFormDialog open partnerId={null} onOpenChange={(o) => { if (!o) { setNewPartner(false); router.refresh(); } }} />
      )}
      {creating && (
        <CreateTraderDialog
          open afm="" kind={creating} onKindChange={setCreating}
          onOpenChange={(o) => { if (!o) setCreating(null); }}
          onCreated={() => router.refresh()}
        />
      )}
    </div>
    </PartnerOptionsContext.Provider>
  );
}

function Tile({
  active, onClick, label, count, color, soft, icon, hint,
}: { active: boolean; onClick: () => void; label: string; count: number; color: string; soft: string; icon?: boolean; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'relative flex min-h-[72px] cursor-pointer flex-col justify-between overflow-hidden rounded-md border bg-white p-2.5 text-left cx-transition',
        'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'border-transparent shadow-fluent-4' : 'border-border shadow-fluent-2 hover:shadow-fluent-4',
      )}
      style={active ? { boxShadow: `0 0 0 2px ${color}`, backgroundColor: soft } : undefined}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: color }} />
      <span className="flex items-center gap-1.5 pl-1.5 text-(length:--fs-11) font-semibold uppercase tracking-wide" style={{ color }}>
        {icon && <FiUsers className="size-3" />}{label}
      </span>
      <span className="pl-1.5 text-(length:--fs-20) font-semibold leading-none tabular-nums text-foreground">{count.toLocaleString('el-GR')}</span>
      {hint && <span className="pl-1.5 text-(length:--fs-9) text-muted-foreground">{hint}</span>}
    </button>
  );
}

/**
 * Ανοιγμένη γραμμή ΧΩΡΙΣ καρτέλα SoftOne (δυνητικός, συνεργάτης). Δεν υπάρχει TRDR, άρα ούτε
 * κινήσεις, ούτε σκαναρίσματα — μόνο τα στοιχεία που κρατά το τοπικό μητρώο, και ο δρόμος προς
 * τη σελίδα του.
 */
function LocalContactPanel({ row }: { row: ContactRow }) {
  const f = (label: string, v: string | null) => v
    ? <div key={label}><dt className="text-(length:--fs-10) text-muted-foreground">{label}</dt><dd className="text-(length:--fs-12) text-foreground">{v}</dd></div>
    : null;
  return (
    <div className="space-y-3 p-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {f('Α.Φ.Μ.', row.afm)}{f('Δ.Ο.Υ.', row.doy)}{f('Ιδιότητα', row.profession)}
        {f('Τηλέφωνο', row.phone)}{f('Κινητό', row.phone2)}{f('Email', row.email)}
        {f('Διεύθυνση', row.address)}{f('Τ.Κ.', row.zip)}{f('Πόλη', row.city)}
      </dl>
      <p className="text-(length:--fs-11) text-muted-foreground">
        Τοπική εγγραφή — δεν έχει καρτέλα στο SoftOne, οπότε δεν υπάρχουν κινήσεις ή παραστατικά.
        Οι ενέργειές της είναι στο μενού ⋮ της γραμμής.
      </p>
    </div>
  );
}

function CatChip({ active, onClick, label, count, color }: { active: boolean; onClick: () => void; label: string; count: number; color: string }) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={active}
      className={cn('cursor-pointer rounded-full border px-2.5 py-1 text-(length:--fs-12) transition-colors', !active && 'border-border text-muted-foreground hover:bg-muted')}
      style={active ? { borderColor: `${color}66`, backgroundColor: `${color}14`, color, fontWeight: 600 } : undefined}
    >
      {label} <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );
}

/** Οι προσφορές ενός δυνητικού πελάτη — ό,τι έδειχνε η παλιά σελίδα του, μέσα στη γραμμή. */
function ProspectOffers({ row }: { row: ProspectRow }) {
  return (
    <div className="border-t border-border p-3">
      <h3 className="mb-2 text-(length:--fs-11) font-semibold uppercase tracking-wide" style={{ color: '#B45309' }}>
        Προσφορές{row.customerCode ? ` · έγινε πελάτης ${row.customerCode}` : ''}
      </h3>
      {row.contracts.length === 0
        ? <p className="text-(length:--fs-12) text-muted-foreground">Καμία προσφορά ακόμη.</p>
        : (
          <ul className="flex flex-wrap gap-1.5">
            {row.contracts.map((c) => (
              <li key={c.id}>
                <a href={`/admin/projects/contracts/${c.id}`} title={c.title}
                  className="inline-flex max-w-70 items-center gap-1.5 rounded-md border border-border px-2 py-1 text-(length:--fs-11) hover:bg-muted">
                  <FiFileText aria-hidden className="size-3 shrink-0 text-muted-foreground" />
                  <span className="font-mono tabular-nums text-muted-foreground">{c.ref}</span>
                  <span className="truncate">{c.title}</span>
                  <span className="shrink-0 text-muted-foreground">{STATUS_LABEL[c.status as ContractStatus]}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      {row.notes && <p className="mt-2 text-(length:--fs-11) text-muted-foreground">{row.notes}</p>}
    </div>
  );
}
