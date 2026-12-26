'use client';

import * as React from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { FiShoppingCart, FiTrendingUp, FiArchive, FiUsers, FiBriefcase, FiFileText, FiCalendar, FiAlertTriangle } from 'react-icons/fi';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable } from '@/components/ui/data-table';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { TagChip } from '@/components/ui/tag-chip';
import { Combobox } from '@/components/ui/combobox';
import { PendingAnalysisDialog } from '@/components/admin/pending-analysis-dialog';
import type { PendingAnalysis } from '@/lib/reports/pending-analysis-core';
import { ExpandableDocRow } from '@/components/admin/document-expand';
import {
  RESOLUTION_LABEL, SOLD_STATES, SOLD_STATE_LABEL, SOLD_STATE_TONE, totalsOf,
  type ProjectRemainder, type PurchaseToSalesReport as Report, type PurchaseToSalesRow,
  type ReportLine, type ResolutionKind, type SoldFilter,
} from '@/lib/reports/purchase-to-sales-core';
import { PRICE_SOURCE_LABEL, PRICE_SOURCE_TONE } from '@/lib/reports/pending-invoicing-core';
import { FAMILY_REASON_LABEL, type ItemFamily } from '@/lib/reports/item-families-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const qtyFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 });
const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('el-GR', { timeZone: 'UTC' }) : '—');
const DASH = <span className="text-muted-foreground/40">—</span>;

/** Τα χρώματα της οθόνης, σε ένα σημείο: κόκκινο = εκκρεμεί, πορτοκαλί = μισοτελειωμένο, πράσινο = οκ. */
const TONE = { bad: '#BE123C', warn: '#B45309', good: '#047857', info: '#0369A1' } as const;

/** Υπόλοιπο έργου: τίποτα τιμολογημένο = κόκκινο, μερικώς = πορτοκαλί. */
const remainderTone = (r: ProjectRemainder) => (r.invoicedQty <= 0 ? TONE.bad : TONE.warn);

const TH = 'px-1.5 sm:px-2 py-1.5 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap';
const TD = 'px-1.5 sm:px-2 py-1.5 text-(length:--fs-12) align-top';
const NUM = 'text-right tabular-nums whitespace-nowrap';

/**
 * «Αγορές → Πωλήσεις»: ένα προϊόν ανά γραμμή — τι αγοράσαμε, τι από αυτό πουλήθηκε, σε ποιον και σε
 * ποιο έργο. Τα σύνολα πάνω, τα παραστατικά στο άνοιγμα της γραμμής.
 */
export function PurchaseToSalesReport({ report, grouping = false }: { report: Report; grouping?: boolean }) {
  const { rows, years, year } = report;
  const [tab, setTab] = React.useState<SoldFilter>('all');
  const dupCount = React.useMemo(() => rows.filter((r) => r.family).length, [rows]);

  const byTab = React.useMemo(() => {
    const m = new Map<SoldFilter, PurchaseToSalesRow[]>(SOLD_STATES.map((s) => [s, [] as PurchaseToSalesRow[]]));
    for (const r of rows) {
      m.get('all')!.push(r);
      m.get(r.state)!.push(r);
    }
    return m;
  }, [rows]);

  // Φίλτρο «μόνο τα διπλοκαταχωρημένα»: αλλιώς ο έλεγχος σημαίνει ψάξιμο σε 334 γραμμές.
  const [onlyDup, setOnlyDup] = React.useState(false);
  const data = React.useMemo(() => {
    const base = byTab.get(tab) ?? [];
    return onlyDup ? base.filter((r) => r.family) : base;
  }, [byTab, tab, onlyDup]);
  const totals = React.useMemo(() => totalsOf(data), [data]);
  // Μια επιβεβαιωμένη ομάδα κωδικών μετριέται ΜΙΑ φορά — είναι ένα προϊόν, όχι τέσσερα.
  const pendingItems = React.useMemo(() => {
    const groups = new Set<string>();
    let n = 0;
    for (const r of data) {
      const blocks = [r.family?.merged, ...(r.family?.mergedOthers ?? [])].filter((m) => m != null);
      for (const m of blocks) {
        const k = m.codes.join('+');
        if (groups.has(k) || !m.remainders.some((x) => !x.resolved)) continue;
        groups.add(k);
        n += 1;
      }
      if (!blocks.some((m) => m.codes.includes(r.code)) && r.remainders.some((x) => !x.resolved)) n += 1;
    }
    return n;
  }, [data]);
  const soldShare = totals.purchasedValue > 0
    ? Math.min(100, ((totals.purchasedValue - totals.stillOwnedValue) / totals.purchasedValue) * 100)
    : 0;

  const columns = React.useMemo<ColumnDef<PurchaseToSalesRow>[]>(() => [
    {
      id: 'code', accessorFn: (r) => r.code, header: 'Κωδικός', size: 104,
      cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.code}</span>,
    },
    {
      // Απλώνει στον ελεύθερο χώρο (growColumnId), αλλά με όριο: χωρίς αυτό μια τεράστια λίστα
      // προμηθευτών τράβαγε τη στήλη και έκρυβε το ίδιο το όνομα.
      id: 'name', accessorFn: (r) => `${r.name} ${r.suppliers.join(' ')} ${r.customers.join(' ')} ${r.projects.join(' ')} ${r.purchaseProjects.join(' ')}`, header: 'Προϊόν', size: 300, maxSize: 420,
      cell: ({ row }) => (
        <span className="block min-w-0 max-w-[26rem]">
          <span className="block truncate font-medium" title={row.original.name}>
            {row.original.family && (
              <FiAlertTriangle
                className="mr-1 inline size-3 shrink-0 align-[-1px]"
                style={{ color: TONE.warn }}
                aria-hidden
              />
            )}
            {row.original.name}
          </span>
          <span
            className="block truncate text-(length:--fs-11) text-muted-foreground"
            title={row.original.suppliers.join(' · ')}
          >
            {row.original.family
              ? `το ίδιο προϊόν και σε ${row.original.family.members.length - 1} ακόμη ${row.original.family.members.length === 2 ? 'κωδικό' : 'κωδικούς'} — δες το αναλυτικό`
              : row.original.suppliers.length
                ? `από ${row.original.suppliers.slice(0, 2).join(' · ')}${row.original.suppliers.length > 2 ? ` +${row.original.suppliers.length - 2}` : ''}`
                : 'χωρίς προμηθευτή'}
          </span>
        </span>
      ),
    },
    {
      id: 'purchasedQty', accessorFn: (r) => r.purchasedQty, header: 'Αγοράστηκαν', size: 110,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className="tabular-nums whitespace-nowrap">
          {qtyFmt.format(row.original.purchasedQty)}
          <span className="ml-1 text-(length:--fs-11) text-muted-foreground">{row.original.unit ?? ''}</span>
        </span>
      ),
    },
    {
      id: 'purchasedValue', accessorFn: (r) => r.purchasedValue, header: 'Αξία αγοράς', size: 112,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{eur.format(row.original.purchasedValue)}</span>,
    },
    {
      id: 'soldPct', accessorFn: (r) => r.soldPct, header: 'Πουλήθηκαν', size: 132,
      cell: ({ row }) => <SoldBar row={row.original} />,
    },
    {
      id: 'state', accessorFn: (r) => SOLD_STATE_LABEL[r.state], header: 'Κατάσταση', size: 124,
      cell: ({ row }) => <TagChip color={SOLD_STATE_TONE[row.original.state]}>{SOLD_STATE_LABEL[row.original.state]}</TagChip>,
    },
    {
      id: 'soldValue', accessorFn: (r) => r.soldValue, header: 'Αξία πώλησης', size: 118,
      meta: { align: 'right' },
      cell: ({ row }) => (row.original.soldValue
        ? <span className="font-semibold tabular-nums">{eur.format(row.original.soldValue)}</span>
        : <span className="tabular-nums text-muted-foreground/50">—</span>),
    },
    {
      id: 'margin', accessorFn: (r) => r.margin ?? 0, header: 'Μικτό κέρδος', size: 118,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const m = row.original.margin;
        if (m == null || row.original.soldQty === 0) return <span className="tabular-nums">{DASH}</span>;
        return <span className={cn('tabular-nums font-medium', m < 0 ? 'text-rose-700' : 'text-emerald-700')}>{eur.format(m)}</span>;
      },
    },
    {
      id: 'stillOwnedValue', accessorFn: (r) => r.stillOwnedValue, header: 'Μένει στο ράφι', size: 148,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const { stillOwnedValue, purchaseProjects } = row.original;
        if (stillOwnedValue <= 0.005) return <span className="tabular-nums text-muted-foreground/50">—</span>;
        return (
          <span className="block min-w-0">
            <span className="block tabular-nums">{eur.format(stillOwnedValue)}</span>
            {purchaseProjects.length > 0 && (
              <span className="block truncate text-(length:--fs-11) text-muted-foreground" title={`Αγοράστηκε για: ${purchaseProjects.join(' · ')}`}>
                {purchaseProjects[0]}{purchaseProjects.length > 1 && ` +${purchaseProjects.length - 1}`}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: 'suggestedValue', accessorFn: (r) => r.suggestedValue, header: 'Προς τιμολόγηση', size: 150,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const { remainders, suggestedValue, openQty, unit } = row.original;
        if (remainders.length === 0) {
          return <span className="text-(length:--fs-11) text-emerald-700">τακτοποιημένο</span>;
        }
        const tone = remainders.some((r) => r.invoicedQty <= 0) ? TONE.bad : TONE.warn;
        return (
          <span className="block min-w-0">
            <span className="block font-semibold tabular-nums" style={{ color: tone }}>
              {suggestedValue > 0 ? eur.format(suggestedValue) : 'χωρίς τιμή'}
            </span>
            <span className="block truncate text-(length:--fs-10) text-muted-foreground" title={remainders.map((r) => `${r.label}: ${qtyFmt.format(r.openQty)}`).join(' · ')}>
              {qtyFmt.format(openQty)} {unit ?? 'τεμ.'} σε {remainders.length} {remainders.length === 1 ? 'έργο' : 'έργα'}
            </span>
          </span>
        );
      },
    },
    {
      id: 'where', accessorFn: (r) => r.customers.length + r.projects.length, header: 'Πού πήγε', size: 130,
      cell: ({ row }) => {
        const { customers, projects } = row.original;
        if (!customers.length) return <span className="text-(length:--fs-11) text-muted-foreground/60">δεν πουλήθηκε</span>;
        return (
          <span className="block min-w-0 text-(length:--fs-11)" title={[...customers, ...projects].join(' · ')}>
            <span className="block truncate">{customers[0]}{customers.length > 1 && <span className="text-muted-foreground"> +{customers.length - 1}</span>}</span>
            {projects.length > 0 && (
              <span className="block truncate text-muted-foreground">
                {projects[0]}{projects.length > 1 && ` +${projects.length - 1}`}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: 'lastSale', accessorFn: (r) => r.lastSale ?? '', header: 'Τελευταία πώληση', size: 118,
      cell: ({ row }) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{fmtDate(row.original.lastSale)}</span>,
    },
  ], []);

  return (
    <div className="space-y-3">
      {/* Σύνολα: το αποτέλεσμα ξεχωρίζει από τις γραμμές. */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Tile
          icon={<FiShoppingCart />} tone="#B45309" label="Αγορές προϊόντων"
          value={eur0.format(totals.purchasedValue)}
          hint={`${totals.items.toLocaleString('el-GR')} είδη · ${qtyFmt.format(totals.purchasedQty)} τεμ.`}
        />
        <Tile
          icon={<FiTrendingUp />} tone="#047857" label="Πουλήθηκαν"
          value={eur0.format(totals.soldValue)}
          hint={`${totals.byState.full + totals.byState.partial} είδη βγήκαν σε πώληση · ${qtyFmt.format(totals.soldQty)} τεμ.`}
        />
        <Tile
          icon={<FiTrendingUp />} tone={totals.margin < 0 ? '#BE123C' : '#0369A1'} label="Μικτό κέρδος"
          value={eur0.format(totals.margin)}
          hint={totals.soldValue > 0 ? `${((totals.margin / totals.soldValue) * 100).toLocaleString('el-GR', { maximumFractionDigits: 1 })}% της αξίας πώλησης` : 'καμία πώληση'}
        />
        <Tile
          icon={<FiArchive />} tone={TONE.bad} label="Μένει στο ράφι"
          value={eur0.format(totals.stillOwnedValue)}
          hint={`${totals.byState.none.toLocaleString('el-GR')} είδη δεν πουλήθηκαν καθόλου`}
        />
        <Tile
          icon={<FiFileText />} tone={TONE.warn} label="Προς τιμολόγηση σε έργα"
          value={eur0.format(totals.suggestedValue)}
          hint={`${pendingItems.toLocaleString('el-GR')} είδη με εκκρεμότητα · σωρευτικά, όλη η χρήση`}
        />
      </div>

      {/* Οικονομικό έτος: φίλτρο στον server — τα σύνολα ξαναβγαίνουν σωστά, χωρίς κόψιμο γραμμών. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-card px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <FiCalendar className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="text-(length:--fs-11) text-muted-foreground">Οικονομικό έτος</span>
          <YearChip active={year == null} href="?">Όλα</YearChip>
          {years.map((y) => <YearChip key={y} active={year === y} href={`?year=${y}`}>{y}</YearChip>)}
        </div>
        {/* Διπλοκαταχωρημένα: ο χρήστης πρέπει να ξέρει ότι κάποιες γραμμές δεν διαβάζονται μόνες τους. */}
        {dupCount > 0 && (
          <button
            type="button"
            onClick={() => setOnlyDup((v) => !v)}
            aria-pressed={onlyDup}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-(length:--fs-11) transition-colors',
              onlyDup ? 'font-semibold' : 'hover:bg-muted',
            )}
            style={{
              borderColor: `${TONE.warn}${onlyDup ? '' : '55'}`,
              background: onlyDup ? `${TONE.warn}1F` : `${TONE.warn}0D`,
              color: TONE.warn,
            }}
            title="Το ίδιο προϊόν υπάρχει σε περισσότερους κωδικούς, με τις αγορές στον έναν και τις πωλήσεις στον άλλον. Πάτα για να δεις μόνο αυτά."
          >
            <FiAlertTriangle className="size-3" aria-hidden /> {dupCount} είδη σε διπλό κωδικό
            {onlyDup ? ' — μόνο αυτά' : ''}
          </button>
        )}
        {/* Υπόμνημα: το χρώμα σημαίνει το ίδιο σε όλη την οθόνη. */}
        <div className="ml-auto flex flex-wrap items-center gap-2 text-(length:--fs-10) text-muted-foreground">
          <Legend tone={TONE.bad}>δεν τιμολογήθηκε</Legend>
          <Legend tone={TONE.warn}>μερικώς</Legend>
          <Legend tone={TONE.good}>τακτοποιημένο</Legend>
        </div>
      </div>

      {/* Πόση από την αξία των αγορών έχει βγει σε πώληση — μία ματιά. */}
      <div className="rounded-md border border-border bg-card px-2.5 py-2">
        <div className="flex items-baseline justify-between gap-2 text-(length:--fs-11) text-muted-foreground">
          <span>Κόστος αγορών που έχει βγει σε πώληση</span>
          <span className="tabular-nums font-semibold text-foreground">{soldShare.toLocaleString('el-GR', { maximumFractionDigits: 1 })}%</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${Math.round(soldShare)}% του κόστους αγορών έχει πουληθεί`}>
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${soldShare}%` }} />
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as SoldFilter)}>
        <TabsList>
          {SOLD_STATES.map((s) => (
            <TabsTrigger key={s} value={s}>
              {SOLD_STATE_LABEL[s]}
              <span className="ml-1.5 text-(length:--fs-11) text-muted-foreground tabular-nums">{(byTab.get(s) ?? []).length.toLocaleString('el-GR')}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={tab} className="mt-3">
          <DataTable
            columns={columns}
            data={data}
            searchPlaceholder="Αναζήτηση σε προϊόν, προμηθευτή, πελάτη, έργο…"
            filterAllColumns
            pageSize={50}
            persistKey={`purchase-to-sales-${tab}`}
            expandable={(r) => <ItemDetail row={r} grouping={grouping} />}
            // Σειρά θυσίας σε στενή οθόνη. Ό,τι ΛΕΙΠΕΙ από τη λίστα μένει πάντα: «Προϊόν»,
            // «Πουλήθηκαν» και «Προς τιμολόγηση» — οι τρεις ερωτήσεις της αναφοράς. Η «Κατάσταση»
            // θυσιάζεται, γιατί το ίδιο το λέει ήδη η χρωματιστή μπάρα δίπλα της.
            responsiveHide={['lastSale', 'stillOwnedValue', 'margin', 'purchasedQty', 'purchasedValue', 'soldValue', 'where', 'code', 'state']}
            growColumnId="name"
            toolbar={
              <span className="text-(length:--fs-12) text-muted-foreground">
                Αγορές <strong className="font-semibold text-foreground tabular-nums">{eur.format(totals.purchasedValue)}</strong>
                {' · '}Πωλήσεις <strong className="font-semibold text-foreground tabular-nums">{eur.format(totals.soldValue)}</strong>
                {totals.suggestedValue > 0 && <>{' · '}Προς τιμολόγηση <strong className="font-semibold tabular-nums" style={{ color: TONE.warn }}>{eur.format(totals.suggestedValue)}</strong></>}
              </span>
            }
            emptyState={<span>Δεν υπάρχουν αγορές προϊόντων σε αυτή την κατηγορία.</span>}
          />
        </TabsContent>
      </Tabs>

      <PendingTotals report={report} />
    </div>
  );
}

/**
 * Το σύνολο των ατιμολόγητων, στο τέλος της αναφοράς: μία γραμμή ανά προϊόν ΚΑΙ έργο, γιατί έτσι
 * τιμολογείται. Μια επιβεβαιωμένη ομάδα κωδικών μετριέται ΜΙΑ φορά, με τα ενωμένα της νούμερα.
 *
 * Από εδώ ο χρήστης μοιράζει το υπόλοιπο σε πελάτες και έργα — σχέδιο τιμολόγησης μέσα στην
 * εφαρμογή, κανένα παραστατικό δεν κόβεται.
 */
/** Μια γραμμή εκκρεμότητας: ένα προϊόν (ή μία ένωση κωδικών) σε ένα έργο. */
type PendingLine = {
  key: string; mtrl: number; code: string; name: string; unit: string | null;
  prjc: number | null; project: string; qty: number; value: number; grouped: boolean;
  resolved: { kind: ResolutionKind; note: string | null } | null;
};

function PendingTotals({ report }: { report: Report }) {
  const router = useRouter();
  const all = React.useMemo(() => {
    const out: PendingLine[] = [];
    const seen = new Set<string>();
    const push = (
      mtrl: number, code: string, name: string, unit: string | null, grouped: boolean, rem: ProjectRemainder[],
    ) => {
      for (const r of rem) {
        if (!r.resolved && (r.suggestedValue ?? 0) <= 0 && r.openQty <= 0) continue;
        out.push({
          key: `${mtrl}:${r.prjc ?? 0}`,
          mtrl, code, name, unit,
          prjc: r.prjc, project: r.label,
          qty: r.openQty, value: r.suggestedValue ?? 0, grouped,
          resolved: r.resolved ?? null,
        });
      }
    };
    for (const r of report.rows) {
      const blocks = [r.family?.merged, ...(r.family?.mergedOthers ?? [])].filter((m) => m != null);
      if (blocks.length) {
        // Η ίδια ένωση εμφανίζεται σε κάθε κωδικό της ομάδας: μέτρα την ΜΙΑ φορά.
        for (const m of blocks) {
          const k = m.codes.join('+');
          if (seen.has(k)) continue;
          seen.add(k);
          push(m.primaryMtrl, m.codes.join(' + '), r.name, m.unit, true, m.remainders);
        }
        // Σημαδεμένος κωδικός που δεν μπήκε σε καμία ένωση κρατά τη δική του γραμμή.
        const inMerge = blocks.some((m) => m.codes.includes(r.code));
        if (!inMerge) push(r.mtrl, r.code, r.name, r.unit, false, r.remainders);
      } else {
        push(r.mtrl, r.code, r.name, r.unit, false, r.remainders);
      }
    }
    return out.sort((a, b) => b.value - a.value);
  }, [report.rows]);

  const [q, setQ] = React.useState('');
  const [view, setView] = React.useState<'open' | 'resolved' | 'all'>('open');
  const [onlyValued, setOnlyValued] = React.useState(false);

  const lines = React.useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('el');
    return all.filter((l) => {
      if (view === 'open' && l.resolved) return false;
      if (view === 'resolved' && !l.resolved) return false;
      if (onlyValued && l.value <= 0) return false;
      if (!needle) return true;
      return `${l.code} ${l.name} ${l.project}`.toLocaleLowerCase('el').includes(needle);
    });
  }, [all, q, view, onlyValued]);

  const openCount = all.filter((l) => !l.resolved).length;
  const resolvedCount = all.length - openCount;

  const total = lines.filter((l) => !l.resolved).reduce((t, l) => t + l.value, 0);
  const [open, setOpen] = React.useState<string | null>(null);
  const [analysis, setAnalysis] = React.useState<(typeof lines)[number] | null>(null);
  const [anData, setAnData] = React.useState<PendingAnalysis | null>(null);
  const [anLoading, setAnLoading] = React.useState(false);
  const [anErr, setAnErr] = React.useState<string | null>(null);

  // Η ανάλυση φορτώνεται στο πάτημα του κουμπιού, όχι σε effect: ένα αίτημα, όταν τη ζητάς.
  const loadAnalysis = React.useCallback(async (l: (typeof lines)[number]) => {
    setAnLoading(true);
    setAnErr(null);
    setAnData(null);
    try {
      const res = await fetch(
        `/api/admin/reports/pending-analysis?mtrl=${l.mtrl}&prjc=${l.prjc ?? 'null'}&openQty=${l.qty}&openValue=${l.value}`,
      );
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? 'Η ανάλυση απέτυχε.');
      setAnData((await res.json()) as PendingAnalysis);
    } catch (e) {
      setAnErr(e instanceof Error ? e.message : 'Η ανάλυση απέτυχε.');
    } finally {
      setAnLoading(false);
    }
  }, []);
  if (lines.length === 0) return null;

  const splitsOf = (mtrl: number, prjc: number | null) =>
    report.splits.filter((s) => s.mtrl === mtrl && s.fromPrjc === prjc);

  return (
    <section className="rounded-md border p-2 sm:p-3" style={{ borderColor: `${TONE.warn}55`, background: `${TONE.warn}0D` }}>
      <h2 className="text-(length:--fs-13) font-semibold">
        Σύνολο ατιμολόγητων
      </h2>
      <p className="mt-0.5 text-(length:--fs-11) text-muted-foreground">
        Ό,τι παραδόθηκε σε έργο και δεν έχει τιμολογηθεί, αφού αφαιρεθεί η αποθήκη. <strong>Ανάλυση</strong> για να
        δεις γιατί εκκρεμεί, <strong>Μοίρασε</strong> για να ορίσεις πελάτη και έργο, <strong>Τακτοποίησε</strong> για
        ό,τι μπήκε ήδη στη συνολική τιμή του έργου. Είναι σχέδιο — δεν κόβεται παραστατικό.
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ψάξε κωδικό, προϊόν ή έργο…"
          className="h-8 w-56 rounded-md border bg-background px-2 text-(length:--fs-12) outline-hidden focus:ring-3 focus:ring-ring/30"
        />
        <div className="flex gap-1">
          {([
            ['open', `Ανοιχτές (${openCount})`],
            ['resolved', `Τακτοποιημένες (${resolvedCount})`],
            ['all', `Όλες (${all.length})`],
          ] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn(
                'rounded-xs border px-2 py-0.5 text-(length:--fs-11) font-medium',
                view === v ? 'border-foreground/30 bg-foreground/10' : 'hover:bg-muted',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-(length:--fs-11)">
          <Checkbox
            className="size-4 border-foreground/40 bg-background"
            checked={onlyValued}
            onCheckedChange={(v) => setOnlyValued(v === true)}
          />
          Μόνο με αξία
        </label>
        <span className="ml-auto text-(length:--fs-11) text-muted-foreground">{lines.length} γραμμές</span>
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[30rem] border-separate border-spacing-0 text-(length:--fs-12) [&_td]:align-middle">
          <thead>
            <tr>
              <th className={TH}>Κωδικός</th>
              <th className={TH}>Προϊόν</th>
              <th className={TH}>Έργο</th>
              <th className={cn(TH, NUM)}>Υπόλοιπο</th>
              <th className={cn(TH, NUM)}>Αξία</th>
              <th className={cn(TH, NUM)}>Μοιρασμένα</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const mine = splitsOf(l.mtrl, l.prjc);
              const done = mine.reduce((t, x) => t + x.qty, 0);
              const left = Math.max(0, Math.round((l.qty - done) * 1000) / 1000);
              const isOpen = open === l.key;
              return (
                <React.Fragment key={l.key}>
                  <tr>
                    <td className={cn(TD, 'whitespace-nowrap font-medium tabular-nums')}>
                      {l.code}
                      {l.grouped && <span className="ml-1 rounded-xs bg-muted px-1 text-(length:--fs-10) font-normal text-muted-foreground">ενωμένο</span>}
                    </td>
                    <td className={cn(TD, 'max-w-[16rem] truncate')} title={l.name}>{l.name}</td>
                    <td className={cn(TD, 'max-w-[14rem] truncate text-muted-foreground')} title={l.project}>{l.project}</td>
                    <td className={cn(TD, NUM, 'font-medium')}>
                      {qtyFmt.format(l.qty)}{l.unit ? <span className="ml-0.5 text-(length:--fs-10) text-muted-foreground">{l.unit}</span> : null}
                    </td>
                    <td className={cn(TD, NUM, 'font-medium')} style={{ color: l.resolved ? undefined : TONE.warn }}>
                      {l.resolved ? <s className="text-muted-foreground">{eur.format(l.value)}</s> : eur.format(l.value)}
                    </td>
                    <td className={cn(TD, NUM)} style={done > 0 ? { color: TONE.good } : undefined}>
                      {l.resolved ? (
                        <span className="rounded-xs px-1 text-(length:--fs-10) font-medium" style={{ background: `${TONE.good}1A`, color: TONE.good }}
                          title={l.resolved.note ?? undefined}>
                          {RESOLUTION_LABEL[l.resolved.kind]}
                        </span>
                      ) : done > 0 ? `${qtyFmt.format(done)} / ${qtyFmt.format(l.qty)}` : DASH}
                    </td>
                    <td className={cn(TD, 'whitespace-nowrap text-right')}>
                      <button
                        type="button"
                        onClick={() => { setAnalysis(l); void loadAnalysis(l); }}
                        className="mr-1 rounded-xs border px-1.5 py-0.5 text-(length:--fs-11) font-medium hover:bg-muted"
                        title="Όλη η ιστορία του είδους σε αυτό το έργο και τι προτείνουμε"
                      >
                        Ανάλυση
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen ? null : l.key)}
                        className="mr-1 rounded-xs border px-1.5 py-0.5 text-(length:--fs-11) font-medium hover:bg-muted"
                      >
                        {isOpen ? 'Κλείσε' : mine.length ? `Μοιρασιά (${mine.length})` : 'Μοίρασε'}
                      </button>
                      <ResolveButton line={l} onChanged={() => router.refresh()} />
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td className={cn(TD, 'bg-background/60')} colSpan={7}>
                        <SplitEditor
                          line={l}
                          splits={mine}
                          left={left}
                          customers={report.customers}
                          projects={report.projectList}
                          onChanged={() => router.refresh()}
                        />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            <tr>
              <td className={cn(TD, 'font-semibold')} colSpan={4}>Σύνολο</td>
              <td className={cn(TD, NUM, 'font-semibold')} style={{ color: TONE.bad }}>{eur.format(total)}</td>
              <td className={TD} colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>
      {analysis && (
        <PendingAnalysisDialog
          open
          onOpenChange={(v) => { if (!v) setAnalysis(null); }}
          title={`${analysis.code} · ${analysis.project}`}
          data={anData}
          loading={anLoading}
          error={anErr}
          projects={report.projectList}
          onReload={() => { void loadAnalysis(analysis); router.refresh(); }}
        />
      )}
    </section>
  );
}

/**
 * Τακτοποίηση χωρίς τιμολόγιο: τις περισσότερες φορές το υλικό είναι ήδη μέσα στη συνολική τιμή του
 * έργου. Το σημαδεύεις, βγαίνει από τα σύνολα και μένει ορατό στις «Τακτοποιημένες».
 */
function ResolveButton({ line, onChanged }: { line: PendingLine; onChanged: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  async function save(kind: ResolutionKind | null) {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/reports/pending-resolution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mtrl: line.mtrl, prjc: line.prjc ?? 0, kind }),
      });
      if (res.ok) { setOpen(false); onChanged(); }
    } finally {
      setBusy(false);
    }
  }

  if (line.resolved) {
    return (
      <button type="button" onClick={() => save(null)} disabled={busy}
        className="rounded-xs border px-1.5 py-0.5 text-(length:--fs-11) font-medium hover:bg-muted disabled:opacity-50">
        Ξανάνοιξέ το
      </button>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="rounded-xs border px-1.5 py-0.5 text-(length:--fs-11) font-medium hover:bg-muted">
        Τακτοποίησε
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {(Object.keys(RESOLUTION_LABEL) as ResolutionKind[]).map((k) => (
        <button key={k} type="button" onClick={() => save(k)} disabled={busy}
          className="rounded-xs border px-1.5 py-0.5 text-(length:--fs-11) hover:bg-muted disabled:opacity-50">
          {RESOLUTION_LABEL[k]}
        </button>
      ))}
      <button type="button" onClick={() => setOpen(false)} className="text-(length:--fs-11) text-muted-foreground underline underline-offset-2">
        άκυρο
      </button>
    </span>
  );
}

/** Μοιρασιά ενός υπολοίπου σε πελάτες και έργα. Το άθροισμα δεν περνά ποτέ το υπόλοιπο. */
function SplitEditor({
  line, splits, left, customers, projects, onChanged,
}: {
  line: { mtrl: number; code: string; prjc: number | null; project: string; qty: number; unit: string | null };
  splits: Report['splits'];
  left: number;
  customers: Report['customers'];
  projects: Report['projectList'];
  onChanged: () => void;
}) {
  // Προεπιλογή: ο πελάτης του ίδιου του έργου — τις περισσότερες φορές αυτός τιμολογείται.
  const ownerOf = React.useMemo(() => new Map(projects.map((p) => [p.prjc, p.trdr])), [projects]);
  const defaultTrdr = line.prjc != null ? ownerOf.get(line.prjc) ?? null : null;

  const [trdr, setTrdr] = React.useState<string | null>(defaultTrdr != null ? String(defaultTrdr) : null);
  const [prjc, setPrjc] = React.useState<string | null>(line.prjc != null ? String(line.prjc) : null);
  const [qty, setQty] = React.useState(String(left || ''));
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const customerItems = React.useMemo(() => customers.map((c) => ({ value: String(c.trdr), label: c.name })), [customers]);
  const projectItems = React.useMemo(
    () => [{ value: '', label: '— χωρίς έργο —' }, ...projects.map((p) => ({ value: String(p.prjc), label: p.label }))],
    [projects],
  );

  const n = Number(qty.replace(',', '.'));
  const valid = Number.isFinite(n) && n > 0 && n <= left + 1e-6 && !!trdr;

  async function add() {
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/reports/pending-splits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mtrl: line.mtrl, fromPrjc: line.prjc, trdr: Number(trdr), prjc: prjc ? Number(prjc) : null, qty: n, note }),
      });
      if (res.ok) { setNote(''); onChanged(); }
      else setErr(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? 'Δεν αποθηκεύτηκε.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/reports/pending-splits?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 py-1">
      {splits.length > 0 && (
        <ul className="space-y-1">
          {splits.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 text-(length:--fs-11)">
              <span className="font-medium tabular-nums">{qtyFmt.format(s.qty)}{line.unit ? ` ${line.unit}` : ''}</span>
              <span>→</span>
              <span className="font-medium">{s.trdrName}</span>
              <span className="text-muted-foreground">{s.prjcLabel ?? 'χωρίς έργο'}</span>
              {s.note && <span className="text-muted-foreground">· {s.note}</span>}
              <button type="button" onClick={() => remove(s.id)} disabled={busy}
                className="ml-auto text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50">
                διάγραψε
              </button>
            </li>
          ))}
        </ul>
      )}

      {left > 0 ? (
        <div className="grid gap-2 sm:grid-cols-[minmax(10rem,1fr)_minmax(10rem,1fr)_7rem_auto]">
          <label className="block">
            <span className="mb-0.5 block text-(length:--fs-10) text-muted-foreground">Πελάτης</span>
            <Combobox value={trdr} items={customerItems} onSelect={setTrdr} placeholder="Διάλεξε πελάτη…" />
          </label>
          <label className="block">
            <span className="mb-0.5 block text-(length:--fs-10) text-muted-foreground">Έργο</span>
            <Combobox value={prjc ?? ''} items={projectItems} onSelect={(v) => setPrjc(v || null)} placeholder="Διάλεξε έργο…" />
          </label>
          <label className="block">
            <span className="mb-0.5 block text-(length:--fs-10) text-muted-foreground">
              Ποσότητα <span className="tabular-nums">(μένουν {qtyFmt.format(left)})</span>
            </span>
            <input
              inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)}
              className="h-9 w-full rounded-md border bg-background px-2 text-right tabular-nums outline-hidden focus:ring-3 focus:ring-ring/30"
            />
          </label>
          <div className="flex items-end">
            <button type="button" onClick={add} disabled={!valid || busy}
              className="h-9 rounded-md border px-3 text-(length:--fs-12) font-medium hover:bg-muted disabled:opacity-50">
              {busy ? 'Γίνεται…' : 'Πρόσθεσε'}
            </button>
          </div>
          <label className="sm:col-span-4">
            <span className="mb-0.5 block text-(length:--fs-10) text-muted-foreground">Σημείωση (προαιρετικά)</span>
            <input
              value={note} onChange={(e) => setNote(e.target.value)}
              className="h-8 w-full rounded-md border bg-background px-2 text-(length:--fs-11) outline-hidden focus:ring-3 focus:ring-ring/30"
            />
          </label>
        </div>
      ) : (
        <p className="text-(length:--fs-11)" style={{ color: TONE.good }}>Μοιράστηκε όλο το υπόλοιπο.</p>
      )}
      {err && <p className="text-(length:--fs-11)" style={{ color: TONE.bad }}>{err}</p>}
    </div>
  );
}

/** Μπάρα «πόσο πουλήθηκε» με την ποσότητα από πάνω — ο αριθμός λέει αμέσως τι έχει μείνει. */
function SoldBar({ row }: { row: PurchaseToSalesRow }) {
  const tone = SOLD_STATE_TONE[row.state];
  const left = Math.max(0, row.purchasedQty - row.soldQty);
  return (
    <span className="block min-w-0">
      <span className="flex items-baseline gap-1 whitespace-nowrap tabular-nums">
        {qtyFmt.format(row.soldQty)}
        <span className="text-(length:--fs-11) text-muted-foreground">/ {qtyFmt.format(row.purchasedQty)}</span>
      </span>
      <span
        className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"
        title={`${qtyFmt.format(row.soldQty)} από ${qtyFmt.format(row.purchasedQty)} ${row.unit ?? ''} — μένουν ${qtyFmt.format(left)}`}
      >
        <span className="block h-full rounded-full" style={{ width: `${row.soldPct}%`, background: tone }} />
      </span>
    </span>
  );
}

/** Το αναλυτικό: τα παραστατικά αγοράς και πώλησης του είδους, και πού πήγε. */
function ItemDetail({ row, grouping }: { row: PurchaseToSalesRow; grouping: boolean }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-(length:--fs-12)">
        <span className="text-muted-foreground">
          Μέσο κόστος <strong className="font-semibold text-foreground tabular-nums">{row.unitCost != null ? eur.format(row.unitCost) : '—'}</strong>
          {row.unit ? ` / ${row.unit}` : ''}
        </span>
        <span className="text-muted-foreground">
          Μένουν <strong className="font-semibold text-foreground tabular-nums">{qtyFmt.format(Math.max(0, row.purchasedQty - row.soldQty))}</strong> {row.unit ?? 'τεμ.'}
        </span>
        <span className="text-muted-foreground">Τελευταία αγορά <strong className="font-semibold text-foreground tabular-nums">{fmtDate(row.lastPurchase)}</strong></span>
      </div>

      {row.family && <FamilyWarning row={row} grouping={grouping} />}

      <RemainderTable row={row} />

      {(row.customers.length > 0 || row.projects.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {row.customers.map((c) => (
            <span key={`c-${c}`} className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-(length:--fs-11)">
              <FiUsers className="size-3 text-muted-foreground" aria-hidden /> {c}
            </span>
          ))}
          {row.projects.map((p) => (
            <span key={`p-${p}`} className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-(length:--fs-11)">
              <FiBriefcase className="size-3 text-muted-foreground" aria-hidden /> {p}
            </span>
          ))}
        </div>
      )}

      <LineTable title="Αγορές" lines={row.purchaseLines} partyLabel="Προμηθευτής" />
      <LineTable title="Πωλήσεις" lines={row.saleLines} partyLabel="Πελάτης" />

      {row.moreLines > 0 && (
        <p className="text-(length:--fs-11) text-muted-foreground">
          + {row.moreLines.toLocaleString('el-GR')} ακόμη γραμμές δεν δείχνονται (τα σύνολα τις περιλαμβάνουν).
        </p>
      )}
      {row.valueOnlyDocs > 0 && (
        <p className="text-(length:--fs-11) text-muted-foreground">
          + {row.valueOnlyDocs.toLocaleString('el-GR')} πιστωτικά έκπτωσης: αλλάζουν αξία χωρίς κίνηση ποσότητας, γι’ αυτό λείπουν από τις λίστες.
        </p>
      )}
    </div>
  );
}

/**
 * Το κέντρο του pivot: ανά ΕΡΓΟ, τι αγοράστηκε για αυτό, τι τιμολογήθηκε σε αυτό, τι μένει — και η
 * πρόταση τιμολόγησης για το υπόλοιπο, με την πηγή της τιμής.
 */
/**
 * Το ίδιο προϊόν σε δύο κωδικούς, με τις αγορές στον έναν και τις πωλήσεις στον άλλον: τα νούμερα
 * της γραμμής είναι σωστά αλλά παραπλανητικά. Δείχνουμε τι λέει η οικογένεια μαζί.
 */
function FamilyWarning({ row, grouping }: { row: PurchaseToSalesRow; grouping: boolean }) {
  const router = useRouter();
  const f = row.family!;
  const others = f.members.filter((m) => m.mtrl !== row.mtrl);
  const [busy, setBusy] = React.useState<number | null>(null);
  const [retiring, setRetiring] = React.useState(false);

  // Τοπική εικόνα της επιλογής: η αναφορά ξαναχτίζεται ολόκληρη στον server (~2 δευτ.), οπότε χωρίς
  // αυτό το κουτάκι θα έμενε φαινομενικά νεκρό μέχρι να γυρίσει. Ξανασυγχρονίζεται με τον server.
  const fromServer = React.useMemo(
    () => new Set(f.members.filter((m) => m.confirmed || m.mtrl === row.mtrl).map((m) => m.mtrl)),
    [f.members, row.mtrl],
  );
  const [picked, setPicked] = React.useState<Set<number>>(fromServer);
  React.useEffect(() => setPicked(fromServer), [fromServer]);

  // Η επιλογή ζει ΜΟΝΟ στην εφαρμογή — το SoftOne δεν αλλάζει.
  async function toggle(mtrl: number, same: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (same) next.add(mtrl);
      else next.delete(mtrl);
      return next;
    });
    setBusy(mtrl);
    try {
      const res = await fetch('/api/admin/reports/item-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anchor: row.mtrl, mtrl, same }),
      });
      if (res.ok) router.refresh();
      else setPicked(fromServer);
    } catch {
      setPicked(fromServer);
    } finally {
      setBusy(null);
    }
  }

  const merged = f.merged;
  const mixedUnits = new Set(f.members.map((m) => (m.unit ?? '').toLowerCase())).size > 1;
  // Προεπιλογή ο κωδικός του προμηθευτή — αλλά ο χρήστης μπορεί να διαλέξει άλλον.
  const [keepMtrl, setKeepMtrl] = React.useState<number | null>(null);
  React.useEffect(() => setKeepMtrl(null), [merged?.primaryMtrl]);
  const keepId = keepMtrl ?? merged?.primaryMtrl ?? row.mtrl;
  const keepers = f.members.filter((m) => merged?.codes.includes(m.code));
  const keep = keepers.find((m) => m.mtrl === keepId)?.code ?? merged?.primaryCode ?? row.code;
  const toRetire = merged ? merged.codes.filter((c) => c !== keep) : [];
  const alreadyRetired = f.members.filter((m) => m.retired).length;

  async function retire() {
    setRetiring(true);
    try {
      const res = await fetch('/api/admin/reports/item-groups/retire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anchor: row.mtrl, keep: keepId }),
      });
      if (res.ok) router.refresh();
    } finally {
      setRetiring(false);
    }
  }

  return (
    <div className="rounded-md border p-2" style={{ borderColor: `${TONE.warn}55`, background: `${TONE.warn}0D` }}>
      <p className="flex items-start gap-1.5 text-(length:--fs-12)">
        <FiAlertTriangle className="mt-0.5 size-3.5 shrink-0" style={{ color: TONE.warn }} aria-hidden />
        <span>
          <strong className="font-semibold">Το ίδιο προϊόν υπάρχει και σε {others.length === 1 ? 'άλλον κωδικό' : `${others.length} ακόμη κωδικούς`}</strong>{' '}
          <span className="text-muted-foreground">({FAMILY_REASON_LABEL[f.reason]})</span> — οι αγορές γράφονται στον έναν και οι
          πωλήσεις στον άλλον, οπότε τα σύνολα αυτής της γραμμής μόνα τους παραπλανούν.
        </span>
      </p>
      {grouping && (
        <p className="mt-1.5 text-(length:--fs-11) text-muted-foreground">
          Τσέκαρε ποιοι κωδικοί είναι όντως <strong className="font-medium text-foreground">το ίδιο προϊόν</strong> με το{' '}
          <span className="font-medium text-foreground">{row.code}</span> — όχι όλοι όσοι μοιάζουν. Η επιλογή μένει στην
          εφαρμογή (το SoftOne δεν αλλάζει) και ενώνει ποσότητες και πωλήσεις για να φανεί τι μένει να τιμολογηθεί.
        </p>
      )}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[30rem] border-separate border-spacing-0 text-(length:--fs-12) [&_td]:align-middle">
          <thead>
            <tr>
              {grouping && <th className={cn(TH, 'w-12')} title="Τσέκαρε τους κωδικούς που είναι το ίδιο προϊόν">Ίδιο;</th>}
              <th className={TH}>Κωδικός</th>
              <th className={TH}>Είδος</th>
              <th className={cn(TH, NUM)}>Αγορές</th>
              <th className={cn(TH, NUM)}>Πωλήσεις</th>
              <th className={cn(TH, NUM)}>Υπόλοιπο</th>
              {mixedUnits && <th className={TH}>Μετατροπή</th>}
            </tr>
          </thead>
          <tbody>
            {f.members.map((m) => {
              const self = m.mtrl === row.mtrl;
              const on = self || picked.has(m.mtrl);
              return (
                <tr key={m.mtrl} className={self ? 'bg-muted/40' : undefined}>
                  {grouping && (
                    <td className={cn(TD, 'align-middle')}>
                      <Checkbox
                        className="size-4 border-foreground/40 bg-background"
                        checked={on}
                        disabled={self || busy === m.mtrl}
                        onCheckedChange={(v) => toggle(m.mtrl, v === true)}
                        aria-label={`Το ${m.code} είναι το ίδιο προϊόν με το ${row.code}`}
                        title={self ? 'Η γραμμή που βλέπεις' : `Ίδιο προϊόν με το ${row.code};`}
                      />
                    </td>
                  )}
                  <td className={cn(TD, 'whitespace-nowrap font-medium tabular-nums')}>
                    {m.code}
                    {m.retired && (
                      <span className="ml-1 rounded-xs bg-muted px-1 text-(length:--fs-10) font-normal text-muted-foreground">
                        αποσύρθηκε
                      </span>
                    )}
                  </td>
                  <td className={cn(TD, 'max-w-[16rem] truncate')} title={m.name}>{m.name}</td>
                  <QtyVal qty={m.purchasedQty} value={m.purchasedValue} unit={m.unit} muted={m.side === 'sell'} />
                  <QtyVal qty={m.soldQty} value={m.soldValue} unit={m.unit} muted={m.side === 'buy'} />
                  <QtyVal qty={m.openQty} value={m.openValue} unit={m.unit} bad />
                  {mixedUnits && (
                    <td className={cn(TD, 'align-middle')}>
                      {on && merged && m.mtrl !== merged.primaryMtrl && (m.unit ?? '') !== (merged.unit ?? '') ? (
                        <FactorInput row={row} member={m} to={merged.unit} onSaved={() => router.refresh()} />
                      ) : (
                        <span className="text-muted-foreground">{DASH}</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            <tr>
              <td className={cn(TD, 'font-semibold')} colSpan={grouping ? 3 : 2}>Μαζί</td>
              <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(f.purchasedValue)}</td>
              <td className={cn(TD, NUM, 'font-semibold')}>{eur.format(f.soldValue)}</td>
              <td className={cn(TD, NUM, 'font-semibold')} style={f.openValue ? { color: TONE.bad } : undefined}>
                {f.openValue ? eur.format(f.openValue) : DASH}
              </td>
              {mixedUnits && <td className={TD} />}
            </tr>
          </tbody>
        </table>
      </div>

      {merged && <MergedFamilyBlock merged={merged} />}

      {grouping && merged && toRetire.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border bg-background/60 p-2">
          <label className="flex flex-wrap items-center gap-1.5 text-(length:--fs-11)">
            <span>Κρατάμε τον κωδικό</span>
            <select
              value={keepId}
              onChange={(e) => setKeepMtrl(Number(e.target.value))}
              className="rounded-xs border bg-background px-1.5 py-0.5 text-(length:--fs-11) tabular-nums outline-hidden focus:ring-3 focus:ring-ring/30"
            >
              {keepers.map((m) => (
                <option key={m.mtrl} value={m.mtrl}>
                  {m.code}{m.mtrl === merged.primaryMtrl ? ' — του προμηθευτή' : ''}
                </option>
              ))}
            </select>
            {keepId !== merged.primaryMtrl && (
              <span style={{ color: TONE.warn }}>προτείνεται ο {merged.primaryCode} (του προμηθευτή)</span>
            )}
            <span className="text-muted-foreground">· αποσύρονται <span className="tabular-nums">{toRetire.join(', ')}</span></span>
          </label>
          <button
            type="button"
            onClick={retire}
            disabled={retiring || alreadyRetired === toRetire.length}
            className="ml-auto rounded-xs border px-2 py-1 text-(length:--fs-11) font-medium hover:bg-muted disabled:opacity-50"
          >
            {alreadyRetired === toRetire.length ? 'Αποσύρθηκαν' : retiring ? 'Γίνεται…' : 'Απόσυρε τους διπλούς'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Ποσότητα από πάνω, αξία από κάτω — οι ποσότητες είναι αυτό που συγκρίνει ο χρήστης. */
function QtyVal({ qty, value, unit, muted, bad }: { qty?: number | null; value?: number | null; unit?: string | null; muted?: boolean; bad?: boolean }) {
  const hasQty = qty != null && qty > 0;
  const hasVal = value != null && value > 0;
  if (!hasQty && !hasVal) return <td className={cn(TD, NUM, 'text-muted-foreground')}>{DASH}</td>;
  return (
    <td className={cn(TD, NUM, muted && 'text-muted-foreground')} style={bad && hasVal ? { color: TONE.bad } : undefined}>
      {hasQty ? (
        <span className="font-medium">
          {qtyFmt.format(qty!)}
          {unit ? <span className="ml-0.5 text-(length:--fs-10) font-normal text-muted-foreground">{unit}</span> : null}
        </span>
      ) : null}
      {hasVal ? <span className={cn('block text-(length:--fs-10)', hasQty && 'text-muted-foreground')}>{eur.format(value!)}</span> : null}
    </td>
  );
}

/**
 * Συντελεστής μονάδων: η εφαρμογή προτείνει (από τις διαστάσεις στο όνομα), ο χρήστης επιβεβαιώνει.
 * Χωρίς επιβεβαίωση η ποσότητα δεν μπαίνει στο άθροισμα — καλύτερα να λείπει παρά να είναι λάθος.
 */
function FactorInput({ row, member, to, onSaved }: { row: PurchaseToSalesRow; member: ItemFamily['members'][number]; to: string | null; onSaved: () => void }) {
  const p = member.proposedFactor;
  const [val, setVal] = React.useState(String(member.factor ?? p?.factor ?? ''));
  const [busy, setBusy] = React.useState(false);
  const saved = member.factor != null;

  async function save(next: number | null) {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/reports/item-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anchor: row.mtrl, mtrl: member.mtrl, factor: next }),
      });
      if (res.ok) onSaved();
    } finally {
      setBusy(false);
    }
  }

  const n = Number(val.replace(',', '.'));
  const valid = Number.isFinite(n) && n > 0;
  return (
    <span className="flex items-center gap-1 whitespace-nowrap text-(length:--fs-11)">
      <span className="text-muted-foreground">1 {member.unit} =</span>
      <input
        inputMode="decimal"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        className="w-16 rounded-xs border bg-background px-1 py-0.5 text-right tabular-nums outline-hidden focus:ring-3 focus:ring-ring/30"
        aria-label={`Πόσα ${to} είναι ένα ${member.unit} του ${member.code}`}
        title={p?.why ?? 'Συμπλήρωσε πόσα κάνει στη μονάδα του κύριου κωδικού'}
      />
      <span className="text-muted-foreground">{to}</span>
      {saved ? (
        <button type="button" onClick={() => save(null)} disabled={busy} className="text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50">
          καθάρισε
        </button>
      ) : (
        <button
          type="button"
          onClick={() => valid && save(n)}
          disabled={busy || !valid}
          className="rounded-xs border px-1.5 py-0.5 font-medium hover:bg-muted disabled:opacity-50"
          title={p?.why ?? undefined}
        >
          {p && !member.factor ? 'Δέξου' : 'OK'}
        </button>
      )}
    </span>
  );
}

/** Τα επιβεβαιωμένα σαν ΕΝΑ προϊόν: εδώ απαντιέται το «πόσα μένουν να τιμολογηθούν». */
function MergedFamilyBlock({ merged }: { merged: NonNullable<ItemFamily['merged']> }) {
  // Μονάδα μόνο όταν είναι ΙΔΙΑ παντού: αλλιώς το «Τεμ.» δίπλα σε άθροισμα από τεμάχια, μέτρα και
  // τετραγωνικά θα ήταν ψέμα — ο χρήστης πρέπει να δει ότι οι μονάδες διαφέρουν.
  const u = merged.unit;
  const rem = merged.remainders as ProjectRemainder[];
  return (
    <div className="mt-2 rounded-md border bg-background/60 p-2" style={{ borderColor: `${TONE.good}55` }}>
      <p className="text-(length:--fs-12) font-semibold">
        Ενωμένα ως ένα προϊόν <span className="font-normal text-muted-foreground">({merged.codes.join(' + ')})</span>
      </p>
      {merged.notConverted.length > 0 && (
        <p className="mt-0.5 text-(length:--fs-10)" style={{ color: TONE.warn }}>
          Οι ποσότητες των <span className="tabular-nums">{merged.notConverted.join(', ')}</span> ΔΕΝ μετρήθηκαν: άλλη
          μονάδα, χωρίς συντελεστή μετατροπής. Συμπλήρωσέ τον στη στήλη «Μετατροπή» παραπάνω. Οι αξίες σε € μετρήθηκαν.
        </p>
      )}
      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Αγοράστηκαν" qty={merged.purchasedQty} value={merged.purchasedValue} unit={u} />
        <Stat label="Πουλήθηκαν" qty={merged.soldQty} value={merged.soldValue} unit={u} />
        <Stat label="Μένουν" qty={Math.max(0, merged.purchasedQty - merged.soldQty)} unit={u} />
        <Stat label="Προς τιμολόγηση" qty={merged.openQty} value={merged.openValue} unit={u} tone={merged.openQty > 0 ? TONE.bad : undefined} />
      </div>
      {rem.length > 0 && (
        <table className="mt-2 w-full border-separate border-spacing-0 text-(length:--fs-11)">
          <thead>
            <tr>
              <th className={TH}>Έργο</th>
              <th className={cn(TH, NUM)}>Αγοράστηκαν</th>
              <th className={cn(TH, NUM)}>Τιμολογήθηκαν</th>
              <th className={cn(TH, NUM)}>Στην αποθήκη</th>
              <th className={cn(TH, NUM)}>Υπόλοιπο</th>
              <th className={cn(TH, NUM)}>Πρόταση αξίας</th>
            </tr>
          </thead>
          <tbody>
            {rem.map((r) => (
              <tr key={r.prjc}>
                <td className={cn(TD, 'max-w-[16rem] truncate')} title={r.label}>{r.label}</td>
                <td className={cn(TD, NUM)}>{qtyFmt.format(r.boughtQty)}</td>
                <td className={cn(TD, NUM)}>{qtyFmt.format(r.invoicedQty)}</td>
                <td className={cn(TD, NUM, 'text-muted-foreground')}>{r.inStock ? qtyFmt.format(r.inStock) : DASH}</td>
                <td className={cn(TD, NUM, 'font-medium')} style={{ color: TONE.bad }}>{qtyFmt.format(r.openQty)}</td>
                <td className={cn(TD, NUM, 'font-medium')}>{r.suggestedValue != null ? eur.format(r.suggestedValue) : DASH}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Stat({ label, qty, value, unit, tone }: { label: string; qty: number; value?: number; unit?: string | null; tone?: string }) {
  return (
    <div className="rounded-xs border bg-background px-2 py-1">
      <p className="text-(length:--fs-10) text-muted-foreground">{label}</p>
      <p className="font-semibold tabular-nums" style={tone ? { color: tone } : undefined}>
        {qtyFmt.format(qty)}
        {unit ? <span className="ml-0.5 text-(length:--fs-10) font-normal text-muted-foreground">{unit}</span> : null}
      </p>
      {value != null && <p className="text-(length:--fs-10) text-muted-foreground">{eur.format(value)}</p>}
    </div>
  );
}

function RemainderTable({ row }: { row: PurchaseToSalesRow }) {
  if (row.remainders.length === 0) {
    return (
      <p className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-(length:--fs-12) text-emerald-800">
        Ό,τι αγοράστηκε για έργο έχει τιμολογηθεί σε αυτό — καμία εκκρεμότητα.
      </p>
    );
  }
  return (
    <div className="min-w-0">
      <h4 className="mb-1 text-(length:--fs-12) font-semibold">
        Έργα & υπόλοιπα προς τιμολόγηση <span className="font-normal text-muted-foreground">({row.remainders.length})</span>
        <span className="ml-1.5 font-normal text-(length:--fs-10) text-muted-foreground">σωρευτικά σε όλη τη χρήση — το φίλτρο έτους δεν τα κόβει· ό,τι είναι ακόμη στην αποθήκη αφαιρείται</span>
      </h4>
      <div className="w-0 min-w-full overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full min-w-[32rem] border-collapse">
          <thead>
            <tr className="bg-muted/40">
              <th className={TH}>Έργο</th>
              <th className={cn(TH, NUM)}>Αγοράστηκαν</th>
              <th className={cn(TH, NUM)}>Τιμολογήθηκαν</th>
              <th className={cn(TH, NUM, 'hidden sm:table-cell')}>Στην αποθήκη</th>
              <th className={cn(TH, NUM)}>Υπόλοιπο</th>
              <th className={cn(TH, NUM, 'hidden sm:table-cell')}>Κόστος</th>
              <th className={TH}>Πρόταση τιμής</th>
              <th className={cn(TH, NUM)}>Πρόταση αξίας</th>
            </tr>
          </thead>
          <tbody>
            {row.remainders.map((r) => {
              const tone = remainderTone(r);
              return (
                <tr key={`${r.prjc ?? 'none'}`} className="border-t border-border/60">
                  <td className={TD}>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: tone }} aria-hidden />
                      <span className="block max-w-[16rem] truncate" title={r.label}>{r.label}</span>
                    </span>
                    {/* Το ίδιο έργο έχει ήδη τιμολογηθεί στον αδελφό κωδικό: μην το κόψεις δεύτερη φορά. */}
                    {r.siblingInvoiced?.length ? (
                      <span className="mt-0.5 flex items-start gap-1 text-(length:--fs-10)" style={{ color: TONE.warn }}>
                        <FiAlertTriangle className="mt-0.5 size-2.5 shrink-0" aria-hidden />
                        <span>
                          ήδη τιμολογημένο εδώ ως{' '}
                          {r.siblingInvoiced.map((sb) => `${sb.code} (${qtyFmt.format(sb.qty)})`).join(', ')} — ίσως δεν εκκρεμεί
                        </span>
                      </span>
                    ) : null}
                  </td>
                  <td className={cn(TD, NUM)}>{qtyFmt.format(r.boughtQty)} <span className="text-(length:--fs-10) text-muted-foreground">{row.unit ?? ''}</span></td>
                  <td className={cn(TD, NUM, 'text-muted-foreground')}>{r.invoicedQty ? qtyFmt.format(r.invoicedQty) : DASH}</td>
                  <td className={cn(TD, NUM, 'hidden sm:table-cell text-muted-foreground')} title={r.inStock ? 'Δεν παραδόθηκε ακόμη — αφαιρέθηκε από το υπόλοιπο' : undefined}>{r.inStock ? qtyFmt.format(r.inStock) : DASH}</td>
                  <td className={cn(TD, NUM, 'font-semibold')} style={{ color: tone }}>{qtyFmt.format(r.openQty)}</td>
                  <td className={cn(TD, NUM, 'hidden sm:table-cell text-muted-foreground')}>{r.openCost ? eur.format(r.openCost) : DASH}</td>
                  <td className={TD}>
                    {r.suggestedPrice != null
                      ? (
                        <span className="block">
                          <span className="block tabular-nums">{eur.format(r.suggestedPrice)}</span>
                          <TagChip color={PRICE_SOURCE_TONE[r.priceSource]}>{PRICE_SOURCE_LABEL[r.priceSource]}</TagChip>
                        </span>
                      )
                      : <TagChip color={PRICE_SOURCE_TONE.none}>χωρίς τιμή</TagChip>}
                  </td>
                  <td className={cn(TD, NUM, 'font-semibold')}>{r.suggestedValue != null ? eur.format(r.suggestedValue) : DASH}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Φίλτρο έτους: σύνδεσμος, ώστε τα σύνολα να ξαναϋπολογίζονται στον server. */
function YearChip({ active, href, children }: { active: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href} scroll={false} aria-current={active ? 'true' : undefined}
      className={cn(
        'inline-flex h-7 items-center rounded-md border px-2 text-(length:--fs-12) tabular-nums transition-colors',
        active ? 'border-primary bg-(--cx-accent-soft) font-medium text-foreground' : 'border-border hover:bg-muted',
      )}
    >
      {children}
    </Link>
  );
}

function Legend({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="size-2 rounded-full" style={{ background: tone }} aria-hidden />
      {children}
    </span>
  );
}

function LineTable({ title, lines, partyLabel }: { title: string; lines: ReportLine[]; partyLabel: string }) {
  if (lines.length === 0) {
    return <p className="text-(length:--fs-12) text-muted-foreground">{title}: καμία γραμμή.</p>;
  }
  return (
    <div className="min-w-0">
      <h4 className="mb-1 text-(length:--fs-12) font-semibold">{title} <span className="font-normal text-muted-foreground">({lines.length})</span></h4>
      <div className="w-0 min-w-full overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full min-w-[34rem] border-collapse">
          <thead>
            <tr className="bg-muted/40">
              <th className="w-7" />
              <th className={TH}>Ημ/νία</th>
              <th className={TH}>Παραστατικό</th>
              <th className={TH}>{partyLabel}</th>
              <th className={cn(TH, 'hidden lg:table-cell')}>Έργο</th>
              <th className={cn(TH, NUM)}>Ποσότητα</th>
              <th className={cn(TH, NUM)}>Αξία</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <ExpandableDocRow
                key={`${l.findoc}-${i}`} findoc={l.findoc} fincode={l.fincode} colSpan={7}
                className="border-t border-border/60 transition-colors duration-150 hover:bg-muted/30"

              >
                <td className={cn(TD, 'tabular-nums whitespace-nowrap')}>{fmtDate(l.date)}</td>
                <td className={TD}>
                  <span className="font-mono font-medium whitespace-nowrap">{l.fincode}</span>
                  <span
                    className="mt-0.5 block max-w-[11rem] truncate text-(length:--fs-10)"
                    style={{ color: l.kind === 'credit' ? TONE.bad : undefined }}
                    title={l.seriesName ?? `Σειρά ${l.series}`}
                  >
                    {l.seriesName ?? `Σειρά ${l.series}`}
                  </span>
                </td>
                <td className={TD}><span className="block max-w-[18rem] truncate" title={l.party ?? ''}>{l.party ?? DASH}</span></td>
                <td className={cn(TD, 'hidden lg:table-cell')}><span className="block max-w-[12rem] truncate" title={l.project ?? ''}>{l.project ?? DASH}</span></td>
                <td className={cn(TD, NUM)}>{qtyFmt.format(l.qty)}</td>
                <td className={cn(TD, NUM, 'font-semibold text-foreground')}>{eur.format(l.value)}</td>
              </ExpandableDocRow>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Tile({ icon, tone, label, value, hint }: { icon: React.ReactNode; tone: string; label: string; value: string; hint: string }) {
  return (
    <div className="rounded-md border border-border bg-card px-2.5 py-2">
      <div className="flex items-center gap-1.5 text-(length:--fs-11) text-muted-foreground">
        <span className="inline-flex size-5 items-center justify-center rounded-sm" style={{ background: `color-mix(in srgb, ${tone} 14%, var(--background))`, color: tone }} aria-hidden>
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-0.5 text-(length:--fs-16) font-bold tabular-nums" style={{ color: tone }}>{value}</div>
      <div className="text-(length:--fs-11) text-muted-foreground">{hint}</div>
    </div>
  );
}
