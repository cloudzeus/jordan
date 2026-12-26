'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { type ColumnDef } from '@tanstack/react-table';
import { FiAlertTriangle, FiBriefcase, FiClock, FiDownload, FiFileText, FiPackage, FiTruck, FiX } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { DataTable } from '@/components/ui/data-table';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { TagChip } from '@/components/ui/tag-chip';
import { Combobox } from '@/components/ui/combobox';
import { ExpandableDocRow } from '@/components/admin/document-expand';
import {
  AGE_BUCKETS, AGE_LABEL, GROUP_FILTERS, GROUP_FILTER_LABEL, PRICE_SOURCE_LABEL, PRICE_SOURCE_TONE,
  filterGroups, totalsOf,
  type AgeBucket, type GroupFilter, type PendingDelivery, type PendingGroup, type PendingInvoicingReport,
  type ProjectMaterialsRow,
} from '@/lib/reports/pending-invoicing-core';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const qtyFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 });
const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('el-GR', { timeZone: 'UTC' }) : '—');
const DASH = <span className="text-muted-foreground/40">—</span>;

const TH = 'px-1.5 sm:px-2 py-1.5 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap';
const TD = 'px-1.5 sm:px-2 py-1.5 text-(length:--fs-12) align-top';
const NUM = 'text-right tabular-nums whitespace-nowrap';

/** Πόσο επείγει: ένα δελτίο 90 ημερών είναι πρόβλημα, όχι εκκρεμότητα. */
function ageTone(days: number) {
  if (days >= 90) return '#BE123C';
  if (days >= 30) return '#B45309';
  return '#475569';
}

/**
 * «Προς τιμολόγηση»: τι παραδόθηκε και δεν τιμολογήθηκε, ανά έργο ή πελάτη — με αντιστοίχιση
 * έργου μέσα στην εφαρμογή και εξαγωγή της λίστας σε Excel.
 */
export function PendingInvoicingReport({ report }: { report: PendingInvoicingReport }) {
  const [view, setView] = React.useState<'deliveries' | 'materials'>('deliveries');
  const [group, setGroup] = React.useState<GroupFilter>('all');
  const [age, setAge] = React.useState<AgeBucket>('all');
  const [series, setSeries] = React.useState<string[]>([]);

  const groups = React.useMemo(() => filterGroups(report.groups, { group, age, series }), [report.groups, group, age, series]);
  const totals = React.useMemo(() => totalsOf(groups), [groups]);
  const materialsTotal = React.useMemo(() => report.materials.reduce((s, m) => s + m.openCost, 0), [report.materials]);
  const oldest = groups.reduce((m, g) => Math.max(m, g.ageDays), 0);

  const exportHref = `/api/admin/reports/pending-invoicing/xlsx?group=${group}&age=${age}&series=${encodeURIComponent(series.join(','))}`;

  const columns = React.useMemo<ColumnDef<PendingGroup>[]>(() => [
    {
      id: 'label', accessorFn: (r) => `${r.label} ${r.customers.join(' ')}`, header: 'Έργο / Πελάτης',
      cell: ({ row }) => (
        <span className="block min-w-0">
          <span className="flex items-center gap-1.5">
            {row.original.kind === 'project'
              ? <FiBriefcase className="size-3 shrink-0 text-muted-foreground" aria-hidden />
              : <FiAlertTriangle className="size-3 shrink-0 text-amber-600" aria-hidden />}
            <span className="truncate font-medium" title={row.original.label}>{row.original.label}</span>
          </span>
          <span className="block truncate text-(length:--fs-11) text-muted-foreground">
            {row.original.kind === 'project'
              ? row.original.customers.join(' · ') || 'χωρίς πελάτη'
              : 'χωρίς έργο — αντιστοίχισέ το για να τιμολογηθεί σωστά'}
          </span>
        </span>
      ),
    },
    {
      id: 'docCount', accessorFn: (r) => r.docCount, header: 'Δελτία', size: 80,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className="tabular-nums">
          {row.original.docCount}
          <span className="ml-1 text-(length:--fs-11) text-muted-foreground">/{row.original.lineCount}</span>
        </span>
      ),
    },
    {
      id: 'ageDays', accessorFn: (r) => r.ageDays, header: 'Εκκρεμεί', size: 116,
      cell: ({ row }) => (
        <span className="block min-w-0">
          <TagChip color={ageTone(row.original.ageDays)}>{row.original.ageDays} ημέρες</TagChip>
          <span className="mt-0.5 block text-(length:--fs-10) text-muted-foreground tabular-nums">από {fmtDate(row.original.oldest)}</span>
        </span>
      ),
    },
    {
      id: 'openQty', accessorFn: (r) => r.openQty, header: 'Υπόλοιπο', size: 100,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{qtyFmt.format(row.original.openQty)}</span>,
    },
    {
      id: 'amount', accessorFn: (r) => r.amount, header: 'Αξία προς τιμολόγηση', size: 160,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className="block">
          <span className="font-semibold tabular-nums">{eur.format(row.original.amount)}</span>
          {row.original.unpricedLines > 0 && (
            <span className="block text-(length:--fs-10) text-rose-700">+{row.original.unpricedLines} γραμμές χωρίς τιμή</span>
          )}
        </span>
      ),
    },
  ], []);

  return (
    <div className="space-y-3">
      <Tabs value={view} onValueChange={(v) => setView(v as typeof view)}>
        <TabsList>
          <TabsTrigger value="deliveries">
            <FiTruck className="mr-1.5 size-3.5" aria-hidden /> Παραδόσεις χωρίς τιμολόγιο
            <span className="ml-1.5 text-(length:--fs-11) text-muted-foreground tabular-nums">{report.groups.length}</span>
          </TabsTrigger>
          <TabsTrigger value="materials">
            <FiPackage className="mr-1.5 size-3.5" aria-hidden /> Υλικά έργων χωρίς τιμολόγηση
            <span className="ml-1.5 text-(length:--fs-11) text-muted-foreground tabular-nums">{report.materials.length}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="deliveries" className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Tile icon={<FiFileText />} tone="#047857" label="Αξία προς τιμολόγηση" value={eur0.format(totals.amount)}
              hint={totals.unpricedLines > 0 ? `${totals.unpricedLines} γραμμές ακόμη χωρίς τιμή` : 'όλες οι γραμμές έχουν τιμή'} />
            <Tile icon={<FiTruck />} tone="#0369A1" label="Ανοιχτά δελτία" value={totals.docs.toLocaleString('el-GR')}
              hint={`${totals.lines.toLocaleString('el-GR')} γραμμές σε ${totals.groups} έργα/πελάτες`} />
            <Tile icon={<FiAlertTriangle />} tone="#B45309" label="Χωρίς έργο" value={totals.withoutProject.toLocaleString('el-GR')}
              hint="δελτία που περιμένουν αντιστοίχιση" />
            <Tile icon={<FiClock />} tone={ageTone(oldest)} label="Παλαιότερη εκκρεμότητα" value={`${oldest} ημέρες`}
              hint="από την ημερομηνία του δελτίου" />
          </div>

          {/* Φίλτρα: τύπος παραστατικού, ηλικία, έργο — και η εξαγωγή παίρνει τα ΙΔΙΑ φίλτρα. */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-card px-2.5 py-2">
            <Chips label="Εμφάνιση" options={GROUP_FILTERS.map((g) => ({ value: g, label: GROUP_FILTER_LABEL[g] }))}
              value={group} onChange={(v) => setGroup(v as GroupFilter)} />
            <Chips label="Ηλικία" options={AGE_BUCKETS.map((a) => ({ value: a, label: AGE_LABEL[a] }))}
              value={age} onChange={(v) => setAge(v as AgeBucket)} />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-(length:--fs-11) text-muted-foreground">Τύπος</span>
              <Chip active={series.length === 0} onClick={() => setSeries([])}>Όλοι</Chip>
              {report.seriesOptions.map((s) => (
                <Chip
                  key={s.code} active={series.includes(s.code)}
                  onClick={() => setSeries((cur) => (cur.includes(s.code) ? cur.filter((c) => c !== s.code) : [...cur, s.code]))}
                >
                  {s.name} <span className="tabular-nums text-muted-foreground">{s.docs}</span>
                </Chip>
              ))}
            </div>
            <a
              href={exportHref}
              className="ml-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-(length:--fs-12) hover:bg-muted"
            >
              <FiDownload className="size-3.5" aria-hidden /> Εξαγωγή Excel
            </a>
          </div>

          <DataTable
            columns={columns}
            data={groups}
            searchPlaceholder="Αναζήτηση σε έργο, πελάτη…"
            filterAllColumns
            pageSize={50}
            persistKey={`pending-invoicing-${group}`}
            expandable={(r) => <GroupDetail group={r} projectOptions={report.projectOptions} />}
            responsiveHide={['openQty', 'docCount', 'ageDays']}
            growColumnId="label"
            toolbar={
              <span className="text-(length:--fs-12) text-muted-foreground">
                Σύνολο: <strong className="font-semibold text-foreground tabular-nums">{eur.format(totals.amount)}</strong>
                {' · '}{totals.docs} δελτία
              </span>
            }
            emptyState={<span>Δεν υπάρχουν παραδόσεις χωρίς τιμολόγιο με αυτά τα φίλτρα.</span>}
          />
        </TabsContent>

        <TabsContent value="materials" className="mt-3 space-y-3">
          <div className="rounded-md border border-border bg-card px-2.5 py-2">
            <div className="text-(length:--fs-11) text-muted-foreground">Κόστος υλικών που αγοράστηκαν για έργο και δεν τιμολογήθηκαν</div>
            <div className="text-(length:--fs-16) font-bold tabular-nums text-rose-700">{eur0.format(materialsTotal)}</div>
            <p className="mt-1 text-(length:--fs-11) text-muted-foreground">
              Άλλη οπτική από τις παραδόσεις: εδώ μετρά το έργο της <strong>αγοράς</strong>, όχι το δελτίο. Ένα υλικό μπορεί να φαίνεται και στις δύο καρτέλες.
            </p>
          </div>
          <MaterialsTable rows={report.materials} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Τα δελτία μιας ομάδας, με τις γραμμές τους και την αντιστοίχιση έργου. */
function GroupDetail({ group, projectOptions }: { group: PendingGroup; projectOptions: { prjc: number; label: string }[] }) {
  return (
    <div className="space-y-3">
      {group.docs.map((d) => <DeliveryCard key={d.findoc} doc={d} projectOptions={projectOptions} />)}
    </div>
  );
}

function DeliveryCard({ doc, projectOptions }: { doc: PendingDelivery; projectOptions: { prjc: number; label: string }[] }) {
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const save = async (prjc: number | null) => {
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/admin/reports/pending-invoicing/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findoc: doc.findoc, prjc }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || 'Η αντιστοίχιση απέτυχε.');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-md border border-border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/60 px-2.5 py-1.5">
        <span className="font-mono text-(length:--fs-12) font-medium">{doc.fincode}</span>
        <span className="text-(length:--fs-11) text-muted-foreground">{doc.seriesName ?? `Σειρά ${doc.series}`}</span>
        <span className="text-(length:--fs-11) tabular-nums text-muted-foreground">{fmtDate(doc.date)}</span>
        <TagChip color={ageTone(doc.ageDays)}>{doc.ageDays} ημέρες</TagChip>
        {doc.customer && <span className="truncate text-(length:--fs-11) text-muted-foreground">{doc.customer}</span>}
        <span className="ml-auto font-semibold tabular-nums">{eur.format(doc.amount)}</span>
      </div>

      {/* Αντιστοίχιση έργου — μόνο μέσα στην εφαρμογή· το SoftOne δεν αλλάζει. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-2.5 py-1.5">
        <FiBriefcase className="size-3.5 text-muted-foreground" aria-hidden />
        {doc.projectFrom === 'softone'
          ? <span className="text-(length:--fs-12)">{doc.project} <span className="text-(length:--fs-11) text-muted-foreground">· από το SoftOne</span></span>
          : (
            <>
              <div className="w-full max-w-sm">
                <Combobox
                  value={doc.prjc != null ? String(doc.prjc) : null}
                  items={projectOptions.map((p) => ({ value: String(p.prjc), label: p.label }))}
                  onSelect={(v) => void save(Number(v))}
                  placeholder="Διάλεξε έργο…"
                  disabled={saving}
                />
              </div>
              {doc.projectFrom === 'app' && (
                <button
                  type="button" onClick={() => void save(null)} disabled={saving}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-border px-2 text-(length:--fs-11) hover:bg-muted"
                >
                  <FiX className="size-3" aria-hidden /> Καθαρισμός
                </button>
              )}
              <span className="text-(length:--fs-11) text-muted-foreground">
                {doc.projectFrom === 'app' ? 'αντιστοιχίστηκε εδώ (όχι στο SoftOne)' : 'το δελτίο δεν έχει έργο'}
              </span>
            </>
          )}
        {error && <span role="alert" className="text-(length:--fs-11) text-destructive">{error}</span>}
      </div>

      <div className="w-0 min-w-full overflow-x-auto">
        <table className="w-full min-w-[34rem] border-collapse">
          <thead>
            <tr className="bg-muted/40">
              <th className="w-7" />
              <th className={TH}>Είδος</th>
              <th className={cn(TH, NUM)}>Παραδόθηκαν</th>
              <th className={cn(TH, NUM, 'hidden sm:table-cell')}>Τιμολογήθηκαν</th>
              <th className={cn(TH, NUM)}>Υπόλοιπο</th>
              <th className={TH}>Τιμή</th>
              <th className={cn(TH, NUM)}>Αξία</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((l) => (
              <ExpandableDocRow
                key={l.mtrl} findoc={doc.findoc} fincode={doc.fincode} colSpan={7}
                className="border-t border-border/60 transition-colors duration-150 hover:bg-muted/30"
              >
                <td className={TD}>
                  <span className="block max-w-[20rem] truncate" title={l.name}>{l.name}</span>
                  <span className="block font-mono text-(length:--fs-10) text-muted-foreground">{l.code}</span>
                </td>
                <td className={cn(TD, NUM)}>{qtyFmt.format(l.deliveredQty)} <span className="text-(length:--fs-10) text-muted-foreground">{l.unit ?? ''}</span></td>
                <td className={cn(TD, NUM, 'hidden sm:table-cell text-muted-foreground')}>{l.invoicedQty ? qtyFmt.format(l.invoicedQty) : DASH}</td>
                <td className={cn(TD, NUM, 'font-semibold')}>{qtyFmt.format(l.openQty)}</td>
                <td className={TD}>
                  {l.unitPrice != null
                    ? (
                      <span className="block">
                        <span className="block tabular-nums">{eur.format(l.unitPrice)}</span>
                        <TagChip color={PRICE_SOURCE_TONE[l.priceSource]}>{PRICE_SOURCE_LABEL[l.priceSource]}</TagChip>
                      </span>
                    )
                    : <TagChip color={PRICE_SOURCE_TONE.none}>χωρίς τιμή</TagChip>}
                </td>
                <td className={cn(TD, NUM, 'font-semibold')}>{l.amount != null ? eur.format(l.amount) : DASH}</td>
              </ExpandableDocRow>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MaterialsTable({ rows }: { rows: ProjectMaterialsRow[] }) {
  const columns = React.useMemo<ColumnDef<ProjectMaterialsRow>[]>(() => [
    {
      id: 'name', accessorFn: (r) => `${r.code} ${r.name} ${r.customer ?? ''}`, header: 'Έργο',
      cell: ({ row }) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium" title={row.original.name}>{row.original.code} · {row.original.name}</span>
          <span className="block truncate text-(length:--fs-11) text-muted-foreground">{row.original.customer ?? 'χωρίς πελάτη σε τιμολόγιο'}</span>
        </span>
      ),
    },
    {
      id: 'items', accessorFn: (r) => r.items.length, header: 'Είδη', size: 72,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{row.original.items.length}</span>,
    },
    {
      id: 'boughtCost', accessorFn: (r) => r.boughtCost, header: 'Κόστος αγορών', size: 126,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{eur.format(row.original.boughtCost)}</span>,
    },
    {
      id: 'invoicedRevenue', accessorFn: (r) => r.invoicedRevenue, header: 'Τιμολογήθηκαν', size: 126,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{eur.format(row.original.invoicedRevenue)}</span>,
    },
    {
      id: 'openCost', accessorFn: (r) => r.openCost, header: 'Κόστος χωρίς τιμολόγιο', size: 170,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="font-semibold tabular-nums text-rose-700">{eur.format(row.original.openCost)}</span>,
    },
  ], []);

  return (
    <DataTable
      columns={columns}
      data={rows}
      searchPlaceholder="Αναζήτηση σε έργο, πελάτη…"
      filterAllColumns
      pageSize={50}
      persistKey="pending-invoicing-materials"
      growColumnId="name"
      responsiveHide={['invoicedRevenue', 'boughtCost', 'items']}
      expandable={(r) => (
        <div className="w-0 min-w-full overflow-x-auto rounded-md border border-border bg-card">
          <table className="w-full min-w-[30rem] border-collapse">
            <thead>
              <tr className="bg-muted/40">
                <th className={TH}>Είδος</th>
                <th className={cn(TH, NUM)}>Αγοράστηκαν</th>
                <th className={cn(TH, NUM)}>Τιμολογήθηκαν</th>
                <th className={cn(TH, NUM)}>Υπόλοιπο</th>
                <th className={cn(TH, NUM)}>Κόστος υπολοίπου</th>
              </tr>
            </thead>
            <tbody>
              {r.items.map((i) => (
                <tr key={i.mtrl} className="border-t border-border/60">
                  <td className={TD}>
                    <span className="block max-w-[22rem] truncate" title={i.name}>{i.name}</span>
                    <span className="block font-mono text-(length:--fs-10) text-muted-foreground">{i.code}</span>
                  </td>
                  <td className={cn(TD, NUM)}>{qtyFmt.format(i.boughtQty)} <span className="text-(length:--fs-10) text-muted-foreground">{i.unit ?? ''}</span></td>
                  <td className={cn(TD, NUM, 'text-muted-foreground')}>{i.invoicedQty ? qtyFmt.format(i.invoicedQty) : DASH}</td>
                  <td className={cn(TD, NUM, 'font-semibold')}>{qtyFmt.format(i.openQty)}</td>
                  <td className={cn(TD, NUM, 'font-semibold text-rose-700')}>{eur.format(i.openCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      emptyState={<span>Κάθε υλικό που αγοράστηκε για έργο έχει τιμολογηθεί.</span>}
    />
  );
}

function Chips({ label, options, value, onChange }: {
  label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-(length:--fs-11) text-muted-foreground">{label}</span>
      {options.map((o) => (
        <Chip key={o.value} active={value === o.value} onClick={() => onChange(o.value)}>{o.label}</Chip>
      ))}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={active}
      className={cn(
        'inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-(length:--fs-12) transition-colors',
        'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'border-primary bg-(--cx-accent-soft) font-medium text-foreground' : 'border-border hover:bg-muted',
      )}
    >
      {children}
    </button>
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
