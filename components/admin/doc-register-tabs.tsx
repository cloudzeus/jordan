'use client';

import * as React from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import { FiUser, FiAlertTriangle, FiGitMerge, FiFolderMinus } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DocumentDetailPanel } from '@/components/admin/document-expand';
import { DOC_GROUPS, DOC_GROUP_LABEL, DOC_KIND_LABEL, isOrphan, isProjectless, type DocGroup, type DocKind, type DocRegisterRow } from '@/lib/doc-register-core';
import type { ProjectOption } from '@/components/admin/document-expand';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('el-GR', { timeZone: 'UTC' }) : '—');
/** INSDATE: ώρα τοπική του SoftOne — δείχνεται όπως ήρθε, χωρίς μετατροπή ζώνης. */
const fmtStamp = (v: string | null) => (v ? new Date(v).toLocaleString('el-GR', { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' }) : '—');
const DASH = <span className="text-muted-foreground/40">—</span>;
/** Χρώμα ανά τύπο παραστατικού — ίδια σειρά με τη ροή: προσφορά → παραγγελία → δελτίο → τιμολόγιο,
 *  και το πιστωτικό ξεχωριστό γιατί αφαιρεί αξία. Σταθερές κλάσεις: ο JIT δεν τις purge-άρει. */
const KIND_CLASS: Record<DocKind, string> = {
  quote: 'border-slate-300 bg-slate-100 text-slate-700',
  order: 'border-amber-300 bg-amber-50 text-amber-800',
  delivery: 'border-sky-300 bg-sky-50 text-sky-800',
  invoice: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  credit: 'border-rose-300 bg-rose-50 text-rose-800',
  other: 'border-border bg-muted text-muted-foreground',
};
const NOBODY = 'Χωρίς καταχωρητή';

/**
 * Μητρώο καταχωρίσεων SoftOne: τι παραστατικό μπήκε, από ποιον χρήστη και πότε — σε tabs ανά
 * ενότητα (αγορές / πωλήσεις / έξοδα / όλα). Το «από ποιον» φαίνεται δύο φορές: πλακίδια σύνοψης
 * πάνω (πλήθος + αξία ανά χρήστη, με ένα κλικ φιλτράρουν) και στήλη στη λίστα.
 *
 * Η στήλη «Πηγή» δείχνει από ποιο παραστατικό μετασχηματίστηκε. Όσα της ροής γράφτηκαν από την αρχή
 * δείχνουν «≈ <παραστατικό>»: ΠΡΟΤΑΣΗ, όχι σύνδεση — η SoftOne δεν ξανασυνδέει καταχωρημένα
 * παραστατικά, οπότε η διόρθωση είναι να μπει το ΕΡΓΟ στην κεφαλή. Το πλακίδιο «Χωρίς πηγή»
 * κρατά στη λίστα μόνο αυτά.
 */
export function DocRegisterTabs({ rows, truncated, missingUser, projects }: {
  rows: DocRegisterRow[]; truncated: boolean; missingUser: number;
  /** Κενό όταν ο χρήστης δεν έχει δικαίωμα ανάθεσης — τότε το expand δεν δείχνει combo. */
  projects: ProjectOption[];
}) {
  const [tab, setTab] = React.useState<DocGroup>('purchases');
  const [user, setUser] = React.useState<string | null>(null);
  const [orphansOnly, setOrphansOnly] = React.useState(false);
  const [noProjectOnly, setNoProjectOnly] = React.useState(false);

  const byTab = React.useMemo(() => {
    const m = new Map<DocGroup, DocRegisterRow[]>(DOC_GROUPS.map((g) => [g, [] as DocRegisterRow[]]));
    for (const r of rows) {
      m.get('all')!.push(r);
      const own = m.get(r.group as DocGroup);
      if (own) own.push(r);
    }
    return m;
  }, [rows]);

  const current = React.useMemo(() => byTab.get(tab) ?? [], [byTab, tab]);
  // Σύνοψη ανά καταχωρητή για το ΕΝΕΡΓΟ tab. Τα ακυρωμένα δεν μετράνε στην αξία (είναι άκυρα), αλλά
  // μετράνε ως καταχώριση — κάποιος τα πληκτρολόγησε.
  const summary = React.useMemo(() => {
    const m = new Map<string, { docs: number; total: number }>();
    for (const r of current) {
      const k = r.insUser ?? NOBODY;
      const e = m.get(k) ?? { docs: 0, total: 0 };
      e.docs += 1;
      if (!r.isCancel) e.total += r.total;
      m.set(k, e);
    }
    return [...m].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.docs - a.docs);
  }, [current]);

  const orphans = React.useMemo(() => current.filter(isOrphan), [current]);
  const projectless = React.useMemo(() => current.filter(isProjectless), [current]);
  const data = React.useMemo(() => {
    let base = current;
    if (orphansOnly) base = base.filter(isOrphan);
    if (noProjectOnly) base = base.filter(isProjectless);
    return user == null ? base : base.filter((r) => (r.insUser ?? NOBODY) === user);
  }, [current, orphansOnly, noProjectOnly, user]);
  const shownTotal = data.reduce((s, r) => (r.isCancel ? s : s + r.total), 0);

  const columns = React.useMemo<ColumnDef<DocRegisterRow>[]>(() => [
    {
      id: 'trnDate', accessorFn: (r) => r.trnDate ?? '', header: 'Ημ/νία', size: 96,
      cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{fmtDate(row.original.trnDate)}</span>,
    },
    {
      id: 'fincode', accessorFn: (r) => r.fincode, header: 'Παραστατικό', size: 150,
      cell: ({ row }) => (
        <span className={cn('whitespace-nowrap font-medium', row.original.isCancel && 'line-through text-muted-foreground')}>
          {row.original.fincode || `#${row.original.findoc}`}
        </span>
      ),
    },
    {
      id: 'seriesName', accessorFn: (r) => `${r.seriesName ?? ''} ${r.module}`, header: 'Τύπος', size: 175,
      cell: ({ row }) => (
        <Badge
          variant="outline" className={cn('max-w-full', KIND_CLASS[row.original.kind])}
          title={`${DOC_KIND_LABEL[row.original.kind]} · ${row.original.seriesName ?? '—'} · ${row.original.module} (σειρά ${row.original.series})`}
        >
          <span className="truncate">{row.original.seriesName ?? row.original.module}</span>
        </Badge>
      ),
    },
    {
      id: 'module', accessorFn: (r) => r.module, header: 'Ενότητα', size: 135,
      cell: ({ row }) => <span className="block truncate text-muted-foreground">{row.original.module}</span>,
    },
    {
      // Χωρίς `size`: είναι η στήλη που απλώνει (growColumnId) και παίρνει τον ελεύθερο χώρο.
      id: 'trdrName', accessorFn: (r) => r.trdrName ?? '', header: 'Συναλλασσόμενος',
      cell: ({ row }) => <span className="block truncate" title={row.original.trdrName ?? ''}>{row.original.trdrName ?? DASH}</span>,
    },
    {
      id: 'projectName', accessorFn: (r) => r.projectName ?? '', header: 'Έργο', size: 140,
      cell: ({ row }) => <span className="block truncate text-muted-foreground" title={row.original.projectName ?? ''}>{row.original.projectName ?? DASH}</span>,
    },
    {
      id: 'source', accessorFn: (r) => r.sourceCode ?? r.hint?.fincode ?? '', header: 'Πηγή', size: 150,
      cell: ({ row }) => {
        const { sourceCode, hint, flowStep } = row.original;
        if (sourceCode) return <span className="block truncate" title={`Μετασχηματισμός από ${sourceCode}`}>{sourceCode}</span>;
        if (flowStep == null || flowStep < 2) return DASH;
        if (!hint) return <span className="text-amber-700" title="Γράφτηκε από την αρχή — δεν βρέθηκε υποψήφια πηγή">άγνωστη</span>;
        return (
          <span
            className="block truncate text-muted-foreground"
            title={`Πρόταση (δεν είναι σύνδεση): ${hint.fincode} — ${hint.why}${hint.others ? ` · ${hint.others} ακόμη υποψήφιοι` : ''}`}
          >
            ≈ {hint.fincode}
            {hint.others > 0 && <span className="text-muted-foreground/60"> +{hint.others}</span>}
          </span>
        );
      },
    },
    {
      id: 'net', accessorFn: (r) => r.net, header: 'Καθαρή', size: 100,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{eur.format(row.original.net)}</span>,
    },
    {
      id: 'vat', accessorFn: (r) => r.vat, header: 'ΦΠΑ', size: 90,
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{eur.format(row.original.vat)}</span>,
    },
    {
      id: 'total', accessorFn: (r) => r.total, header: 'Σύνολο', size: 110,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className={cn('font-semibold tabular-nums', row.original.isCancel && 'line-through text-muted-foreground')}>
          {eur.format(row.original.total)}
        </span>
      ),
    },
    {
      id: 'insUser', accessorFn: (r) => r.insUser ?? NOBODY, header: 'Καταχώρησε', size: 145,
      cell: ({ row }) => (row.original.insUser
        ? (
          <span className="block truncate" title={row.original.updUser ? `Τελευταία αλλαγή: ${row.original.updUser}` : undefined}>
            {row.original.insUser}
            {row.original.updUser && <span className="text-muted-foreground"> · ✎ {row.original.updUser}</span>}
          </span>
        )
        : <span className="text-muted-foreground/60">άγνωστος</span>),
    },
    {
      id: 'insAt', accessorFn: (r) => r.insAt ?? '', header: 'Πότε', size: 142,
      cell: ({ row }) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{fmtStamp(row.original.insAt)}</span>,
    },
  ], []);

  return (
    <Tabs value={tab} onValueChange={(v) => { setTab(v as DocGroup); setUser(null); setOrphansOnly(false); setNoProjectOnly(false); }}>
      <TabsList>
        {DOC_GROUPS.map((g) => (
          <TabsTrigger key={g} value={g}>
            {DOC_GROUP_LABEL[g]}
            <span className="ml-1.5 text-(length:--fs-11) text-muted-foreground tabular-nums">{(byTab.get(g) ?? []).length.toLocaleString('el-GR')}</span>
          </TabsTrigger>
        ))}
      </TabsList>

      {/* Ένα μόνο σώμα — αυτό του ενεργού tab· η σύνοψη και η λίστα είναι ήδη υπολογισμένες γι' αυτό. */}
      <TabsContent value={tab} className="mt-3 space-y-2.5">
          {/* Ποιος καταχώρησε τι: πλακίδια με πλήθος και αξία· κλικ = φίλτρο στη λίστα. */}
          <div className="flex flex-wrap gap-1.5">
            <SummaryChip
              label="Όλοι" docs={current.length} total={current.reduce((s, r) => (r.isCancel ? s : s + r.total), 0)}
              active={user == null} onClick={() => setUser(null)}
            />
            {orphans.length > 0 && (
              <SummaryChip
                label="Χωρίς πηγή" docs={orphans.length} total={orphans.reduce((s, r) => s + r.total, 0)}
                active={orphansOnly} onClick={() => setOrphansOnly(!orphansOnly)} icon={<FiGitMerge />}
              />
            )}
            {projectless.length > 0 && (
              <SummaryChip
                label="Χωρίς έργο" docs={projectless.length} total={projectless.reduce((s, r) => s + r.total, 0)}
                active={noProjectOnly} onClick={() => setNoProjectOnly(!noProjectOnly)} icon={<FiFolderMinus />}
              />
            )}
            {summary.map((s) => (
              <SummaryChip
                key={s.name} label={s.name} docs={s.docs} total={s.total}
                active={user === s.name} onClick={() => setUser(user === s.name ? null : s.name)}
              />
            ))}
          </div>

          {missingUser > 0 && tab === 'all' && (
            <p className="flex items-start gap-1.5 text-(length:--fs-11) text-muted-foreground">
              <FiAlertTriangle className="mt-0.5 size-3 shrink-0 text-amber-600" aria-hidden />
              {missingUser.toLocaleString('el-GR')} παραστατικά δεν έχουν ακόμη καταχωρητή στον καθρέφτη — θα συμπληρωθούν στον επόμενο πλήρη συγχρονισμό.
            </p>
          )}

          <DataTable
            columns={columns}
            data={data}
            searchPlaceholder="Αναζήτηση σε παραστατικό, συναλλασσόμενο, χρήστη…"
            filterAllColumns
            pageSize={50}
            persistKey={`doc-register-${tab}`}
            expandable={(r) => <DocumentDetailPanel findoc={r.findoc} projects={projects} />}
            initialColumnVisibility={{ module: tab === 'all' }}
            responsiveHide={['projectName', 'vat', 'module']}
            growColumnId="trdrName"
            toolbar={
              <span className="text-(length:--fs-12) text-muted-foreground">
                Αξία: <strong className="font-semibold text-foreground tabular-nums">{eur.format(shownTotal)}</strong>
                {truncated && <span className="ml-2">· τα πιο πρόσφατα 3.000</span>}
              </span>
            }
            emptyState={<span>Δεν υπάρχουν καταχωρίσεις σε αυτή την ενότητα.</span>}
          />
      </TabsContent>
    </Tabs>
  );
}

function SummaryChip({ label, docs, total, active, onClick, icon }: { label: string; docs: number; total: number; active: boolean; onClick: () => void; icon?: React.ReactNode }) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={active}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-(length:--fs-12) transition-colors',
        'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'border-primary bg-(--cx-accent-soft) text-foreground' : 'border-border hover:bg-muted',
      )}
    >
      <span className={cn('[&>svg]:size-3', active ? 'text-primary' : 'text-muted-foreground')} aria-hidden>{icon ?? <FiUser />}</span>
      <span className="max-w-[14rem] truncate font-medium">{label}</span>
      <span className="tabular-nums text-muted-foreground">{docs.toLocaleString('el-GR')}</span>
      <span className="tabular-nums font-semibold">{eur0.format(total)}</span>
    </button>
  );
}
