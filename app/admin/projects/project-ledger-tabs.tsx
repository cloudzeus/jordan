'use client';

import * as React from 'react';
import { FiAlertTriangle, FiCheck, FiChevronDown, FiChevronRight, FiShoppingCart, FiTrendingUp } from 'react-icons/fi';
import { cn } from '@/lib/utils';
import { overdue } from '@/lib/statement/core';
import { LEDGER_SIDE, matchPurchasesToSales, projectStatement, type LedgerSide, type MatchRow } from '@/lib/project-ledger-core';
import type { ProjectDoc, ProjectMaterial } from '@/lib/project-activity';

const eur = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const qtyFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 3 });
const fmtDay = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : '—');
const soft = (hex: string, pct = 10) => `color-mix(in srgb, ${hex} ${pct}%, var(--background))`;

const TH = 'px-1.5 sm:px-2 py-1.5 text-left text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap';
const TD = 'px-1.5 sm:px-2 py-1.5 text-(length:--fs-12) align-top';
const NUM = 'text-right tabular-nums whitespace-nowrap';

export const LEDGER_TONE = '#0F766E';
export const MATCH_TONE = '#BE185D';
const CHARGE_TONE = '#B45309';
const SETTLE_TONE = '#047857';

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed border-border px-3 py-5 text-center text-(length:--fs-12) text-muted-foreground">{children}</p>;
}

/** Το συμπέρασμα με λέξεις, πριν από τους αριθμούς: ποιος χρωστάει σε ποιον και πόσα. */
function Verdict({ side, closing, overdueAmount }: { side: LedgerSide; closing: number; overdueAmount: number }) {
  const cfg = LEDGER_SIDE[side];
  const owed = closing > 0.005;
  const prepaid = closing < -0.005;
  const tone = owed ? CHARGE_TONE : prepaid ? LEDGER_TONE : '#475569';
  return (
    <p
      className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-md border px-3 py-2 text-(length:--fs-12)"
      style={{ backgroundColor: soft(tone, 8), borderColor: soft(tone, 30), boxShadow: `inset 3px 0 0 ${tone}` }}
    >
      <span className="font-semibold" style={{ color: tone }}>
        {owed ? cfg.owes : prepaid ? cfg.prepaid.split(' — ')[0] : 'Το έργο είναι εξοφλημένο'}
      </span>
      {(owed || prepaid) && <strong className="text-(length:--fs-14) font-bold tabular-nums text-foreground">{eur.format(Math.abs(closing))}</strong>}
      {prepaid && <span className="text-muted-foreground">{cfg.prepaid.split(' — ')[1]}</span>}
      {owed && overdueAmount > 0.005 && (
        <span className="text-muted-foreground">· ληξιπρόθεσμα πάνω από 30 ημέρες <strong className="font-semibold text-foreground">{eur.format(overdueAmount)}</strong></span>
      )}
    </p>
  );
}

export function LedgerTab({ docs }: { docs: ProjectDoc[] }) {
  const [side, setSide] = React.useState<LedgerSide>('customer');
  const statement = React.useMemo(() => projectStatement(docs, side), [docs, side]);
  const other = React.useMemo(() => projectStatement(docs, side === 'customer' ? 'supplier' : 'customer'), [docs, side]);
  const cfg = LEDGER_SIDE[side];

  return (
    <div className="space-y-2">
      {/* Η άλλη πλευρά φαίνεται μόνο όταν υπάρχει — έργο χωρίς αγορές δεν χρειάζεται διακόπτη. */}
      {other.lines.length > 0 && (
        <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="Πλευρά καρτέλας">
          {(['customer', 'supplier'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSide(s)}
              aria-pressed={side === s}
              className={cn(
                'inline-flex h-7 cursor-pointer items-center gap-1 rounded-sm px-2.5 text-(length:--fs-12) transition-colors duration-150',
                side === s ? 'font-semibold text-white' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
              style={side === s ? { backgroundColor: LEDGER_TONE } : undefined}
            >
              {LEDGER_SIDE[s].label}
            </button>
          ))}
        </div>
      )}

      {statement.lines.length === 0 ? (
        <Empty>Καμία χρεοπίστωση {side === 'customer' ? 'με τον πελάτη' : 'με προμηθευτές'} σε αυτό το έργο.</Empty>
      ) : (
        <>
          <Verdict side={side} closing={statement.closing} overdueAmount={overdue(statement)} />

          <div className="overflow-hidden rounded-md border border-border bg-background">
            <table className="w-full border-collapse">
              <caption className="sr-only">Καρτέλα έργου — {cfg.label}</caption>
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th scope="col" className={TH}>Ημ/νία</th>
                  <th scope="col" className={TH}>Παραστατικό</th>
                  <th scope="col" className={cn(TH, 'hidden lg:table-cell')}>Συναλλασσόμενος</th>
                  <th scope="col" className={cn(TH, 'hidden text-right sm:table-cell')}>Χρέωση</th>
                  <th scope="col" className={cn(TH, 'hidden text-right sm:table-cell')}>Πίστωση</th>
                  <th scope="col" className={cn(TH, 'text-right')}>Υπόλοιπο</th>
                </tr>
              </thead>
              <tbody>
                {statement.lines.map((l) => (
                  <tr key={l.findoc} className="border-t border-border/60 transition-colors duration-150 hover:bg-muted/30">
                    <td className={cn(TD, 'tabular-nums whitespace-nowrap')} style={{ boxShadow: `inset 3px 0 0 ${l.debit ? CHARGE_TONE : SETTLE_TONE}` }}>{fmtDay(l.day)}</td>
                    <td className={TD}>
                      <span className="font-mono font-medium whitespace-nowrap text-foreground">{l.fincode}</span>
                      <span className="block text-(length:--fs-11) text-muted-foreground">{l.seriesName ?? l.kindLabel}</span>
                      {/* Στο κινητό οι στήλες Χρέωση/Πίστωση κρύβονται για να χωρέσει το υπόλοιπο — το ποσό μένει εδώ, με πρόσημο. */}
                      <span className="block tabular-nums sm:hidden" style={{ color: l.debit ? CHARGE_TONE : SETTLE_TONE }}>
                        {l.debit ? '+' : '−'}{eur.format(l.debit || l.credit)}
                      </span>
                    </td>
                    <td className={cn(TD, 'hidden lg:table-cell')}>{l.project ?? <span className="text-muted-foreground/50">—</span>}</td>
                    <td className={cn(TD, NUM, 'hidden sm:table-cell')}>{l.debit ? eur.format(l.debit) : <span className="text-muted-foreground/40">—</span>}</td>
                    <td className={cn(TD, NUM, 'hidden sm:table-cell')}>{l.credit ? eur.format(l.credit) : <span className="text-muted-foreground/40">—</span>}</td>
                    <td className={cn(TD, NUM, 'font-semibold text-foreground')}>{eur.format(l.balance)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-border bg-muted/40">
                <tr>
                  <th scope="row" colSpan={3} className={cn(TD, 'text-left font-semibold')}>
                    Σύνολα
                    <span className="hidden lg:inline"> ({statement.lines.length} κινήσεις)</span>
                  </th>
                  <td className={cn(TD, NUM, 'hidden font-semibold sm:table-cell')}>{eur.format(statement.periodDebit)}</td>
                  <td className={cn(TD, NUM, 'hidden font-semibold sm:table-cell')}>{eur.format(statement.periodCredit)}</td>
                  <td className={cn(TD, NUM, 'text-(length:--fs-13) font-bold text-foreground')}>{eur.format(statement.closing)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {statement.open.length > 0 && (
            <div className="rounded-md border border-border bg-background px-3 py-2">
              <h4 className="text-(length:--fs-12) font-semibold text-foreground">Ανεξόφλητα παραστατικά</h4>
              <p className="mb-1 text-(length:--fs-11) text-muted-foreground">
                Οι πληρωμές σβήνουν πρώτα τα παλαιότερα — το SoftOne δεν κρατά εξόφληση ανά τιμολόγιο, οπότε είναι ενδεικτικό.
              </p>
              <ul className="divide-y divide-border/60">
                {statement.open.map((o) => (
                  <li key={o.findoc} className="flex flex-wrap items-baseline gap-x-2 py-1 text-(length:--fs-12)">
                    <span className="font-mono font-medium text-foreground">{o.fincode}</span>
                    <span className="tabular-nums text-muted-foreground">{fmtDay(o.day)}</span>
                    <span className="text-muted-foreground">{o.kindLabel}</span>
                    <span className="ml-auto tabular-nums text-muted-foreground">από {eur.format(o.amount)}</span>
                    <strong className="w-24 text-right font-semibold tabular-nums text-foreground">{eur.format(o.open)}</strong>
                    <span className="w-20 text-right tabular-nums text-muted-foreground">{o.days != null ? `${o.days} ημ.` : '—'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Ποσότητα πάνω, αξία από κάτω — ώστε οι πέντε στήλες να χωρούν και σε κινητό. */
function QtyValue({ qty, value, unit, muted }: { qty: number; value: number; unit: string | null; muted?: boolean }) {
  if (qty === 0 && value === 0) return <span className="text-muted-foreground/40">—</span>;
  return (
    <>
      <span className={cn('whitespace-nowrap', muted ? 'text-muted-foreground' : 'text-foreground')}>
        {qtyFmt.format(qty)}{unit && <span className="ml-1 text-(length:--fs-10) text-muted-foreground">{unit}</span>}
      </span>
      <span className="block text-(length:--fs-10) text-muted-foreground">{eur.format(value)}</span>
    </>
  );
}

function MatchDetail({ row }: { row: MatchRow }) {
  const side = (title: string, tone: string, Icon: React.ComponentType<{ className?: string }>, docs: { findoc: number; fincode: string; date: string | null; qty: number; value: number; matched?: number; remaining?: number }[]) => (
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1 text-(length:--fs-11) font-semibold" style={{ color: tone }}>
        <Icon className="size-3" aria-hidden /> {title}
      </p>
      {docs.length === 0 ? (
        <p className="text-(length:--fs-11) text-muted-foreground">καμία</p>
      ) : (
        <ul className="mt-0.5 space-y-0.5">
          {docs.map((d) => (
            <li key={d.findoc} className="flex flex-wrap items-baseline gap-x-2 text-(length:--fs-11)">
              <span className="font-mono font-medium text-foreground">{d.fincode}</span>
              <span className="tabular-nums text-muted-foreground">{fmtDay(d.date ? d.date.slice(0, 10) : null)}</span>
              <span className="tabular-nums text-foreground">{qtyFmt.format(d.qty)}</span>
              <span className="tabular-nums text-muted-foreground">{eur.format(d.value)}</span>
              {d.remaining != null && (
                d.remaining > 0.0005
                  ? <span className="ml-auto rounded-sm px-1 font-medium tabular-nums" style={{ color: MATCH_TONE, backgroundColor: soft(MATCH_TONE, 12) }}>μένουν {qtyFmt.format(d.remaining)}</span>
                  : <span className="ml-auto inline-flex items-center gap-0.5 text-muted-foreground"><FiCheck className="size-3" aria-hidden /> χρεώθηκε όλο</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-3 border-l-2 px-2 py-2 sm:flex-row" style={{ borderColor: soft(MATCH_TONE, 35), backgroundColor: soft(MATCH_TONE, 4) }}>
      {side('Αγορές', CHARGE_TONE, FiShoppingCart, row.purchases)}
      {side('Πωλήσεις', SETTLE_TONE, FiTrendingUp, row.sales)}
    </div>
  );
}

export function MatchTab({ materials, docs }: { materials: ProjectMaterial[]; docs: ProjectDoc[] }) {
  const rows = React.useMemo(() => matchPurchasesToSales(materials, docs), [materials, docs]);
  const [open, setOpen] = React.useState<Set<number>>(() => new Set());

  if (rows.length === 0) return <Empty>Δεν υπάρχουν αγορές ή πωλήσεις ειδών σε αυτό το έργο.</Empty>;

  // Μόνο ό,τι ΚΟΣΤΙΣΕ: ένα δείγμα με μηδενική αξία που έμεινε στο ράφι δεν είναι πρόβλημα.
  const left = rows.filter((r) => r.boughtValue > 0.005 && r.remainingQty > 0.0005);
  const leftCost = left.reduce((s, r) => s + (r.boughtQty > 0 ? (r.boughtValue / r.boughtQty) * r.remainingQty : 0), 0);
  const totals = rows.reduce((t, r) => ({
    bought: t.bought + r.boughtValue,
    sold: t.sold + r.soldValue,
    profit: t.profit + (r.profit ?? 0),
  }), { bought: 0, sold: 0, profit: 0 });

  return (
    <div className="space-y-2">
      <p className="rounded-md border border-dashed border-border px-3 py-2 text-(length:--fs-11) text-muted-foreground">
        Το SoftOne δεν συνδέει γραμμή αγοράς με γραμμή πώλησης: η αντιστοίχιση γίνεται <strong className="font-semibold text-foreground">ανά είδος</strong> και το κόστος των
        πουλημένων βγαίνει με τη μέση τιμή αγοράς του έργου. Άνοιξε μια γραμμή για να δεις τι μένει σε κάθε τιμολόγιο αγοράς.
      </p>

      {left.length > 0 && (
        <p className="flex flex-wrap items-baseline gap-x-2 rounded-md border px-3 py-2 text-(length:--fs-12)"
          style={{ backgroundColor: soft(MATCH_TONE, 8), borderColor: soft(MATCH_TONE, 30), boxShadow: `inset 3px 0 0 ${MATCH_TONE}` }}>
          <FiAlertTriangle className="size-3.5 self-center" style={{ color: MATCH_TONE }} aria-hidden />
          <span className="font-semibold" style={{ color: MATCH_TONE }}>
            {left.length} {left.length === 1 ? 'είδος αγοράστηκε' : 'είδη αγοράστηκαν'} και δεν χρεώθηκ{left.length === 1 ? 'ε' : 'αν'} ολόκληρ{left.length === 1 ? 'ο' : 'α'}
          </span>
          <strong className="font-bold tabular-nums text-foreground">{eur.format(leftCost)}</strong>
          <span className="text-muted-foreground">σε κόστος · {left.map((r) => `${r.name} ${qtyFmt.format(r.remainingQty)}${r.unit ? ` ${r.unit}` : ''}`).join(' · ')}</span>
        </p>
      )}

      <div className="overflow-hidden rounded-md border border-border bg-background">
        <table className="w-full border-collapse">
          <caption className="sr-only">Αντιστοίχιση αγορών με πωλήσεις ανά είδος</caption>
          <thead className="border-b border-border bg-muted/40">
            <tr>
              <th scope="col" className="w-7"><span className="sr-only">Ανάλυση</span></th>
              <th scope="col" className={TH}>Είδος</th>
              <th scope="col" className={cn(TH, 'hidden text-right sm:table-cell')}>Αγοράστηκε</th>
              <th scope="col" className={cn(TH, 'hidden text-right sm:table-cell')}>Πουλήθηκε</th>
              <th scope="col" className={cn(TH, 'text-right')} title="Αγορασμένα μείον πουλημένα">Μένει</th>
              <th scope="col" className={cn(TH, 'hidden text-right sm:table-cell')} title="Έσοδο μείον το κόστος των πουλημένων, με μέση τιμή αγοράς">Κέρδος</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isOpen = open.has(r.mtrl);
              // Χρώμα μόνο όπου κοστίζει: δείγμα μηδενικής αξίας που έμεινε δεν τραβά το μάτι.
              const stuck = r.boughtQty > 0 && r.remainingQty > 0.0005;
              const costly = stuck && r.boughtValue > 0.005;
              const oversold = r.remainingQty < -0.0005;
              return (
                <React.Fragment key={r.mtrl}>
                  <tr className="border-t border-border/60 transition-colors duration-150 hover:bg-muted/30">
                    <td className={cn(TD, 'pr-0')}>
                      <button
                        type="button"
                        onClick={() => setOpen((s) => { const n = new Set(s); if (!n.delete(r.mtrl)) n.add(r.mtrl); return n; })}
                        aria-expanded={isOpen}
                        aria-label={`Ανάλυση παραστατικών για ${r.name}`}
                        className="inline-flex size-6 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
                      >
                        {isOpen ? <FiChevronDown className="size-3.5" aria-hidden /> : <FiChevronRight className="size-3.5" aria-hidden />}
                      </button>
                    </td>
                    <td className={cn(TD, 'wrap-anywhere')}>
                      <span className="font-medium text-foreground">{r.name}</span>
                      {r.code && <span className="ml-1.5 font-mono text-(length:--fs-10) text-muted-foreground">{r.code}</span>}
                      {r.isService && <span className="ml-1.5 rounded-sm bg-muted px-1 text-(length:--fs-10) text-muted-foreground">υπηρεσία</span>}
                      {/* Στο κινητό δεν χωρούν στήλες ποσοτήτων — οι δύο πλευρές σε μία γραμμή, τα ποσά με το άνοιγμα. */}
                      <span className="block tabular-nums text-(length:--fs-10) text-muted-foreground sm:hidden">
                        αγ. {r.boughtQty ? qtyFmt.format(r.boughtQty) : '—'} · πωλ. {r.soldQty ? qtyFmt.format(r.soldQty) : '—'}
                      </span>
                    </td>
                    <td className={cn(TD, NUM, 'hidden sm:table-cell')}><QtyValue qty={r.boughtQty} value={r.boughtValue} unit={r.unit} /></td>
                    <td className={cn(TD, NUM, 'hidden sm:table-cell')}><QtyValue qty={r.soldQty} value={r.soldValue} unit={r.unit} /></td>
                    <td className={cn(TD, NUM)}>
                      {stuck && (
                        <span className={cn(costly ? 'font-semibold' : 'text-muted-foreground')} style={costly ? { color: MATCH_TONE } : undefined}>
                          {qtyFmt.format(r.remainingQty)}{r.unit && <span className="ml-1 text-(length:--fs-10)">{r.unit}</span>}
                        </span>
                      )}
                      {oversold && <span className="font-semibold text-destructive" title="Πουλήθηκε χωρίς αντίστοιχη αγορά στο έργο — από απόθεμα ή σε άλλο έργο">{qtyFmt.format(r.remainingQty)}</span>}
                      {!stuck && !oversold && <span className="text-muted-foreground/40">—</span>}
                    </td>
                    <td className={cn(TD, NUM, 'hidden sm:table-cell')}>
                      {r.profit == null ? (
                        <span className="text-(length:--fs-11) text-muted-foreground">άγνωστο κόστος</span>
                      ) : r.soldQty <= 0.0005 ? (
                        r.boughtValue > 0.005
                          ? <span className="text-(length:--fs-11) font-semibold" style={{ color: MATCH_TONE }}>δεν χρεώθηκε</span>
                          : <span className="text-muted-foreground/40">—</span>
                      ) : (
                        <>
                          <span className={cn('font-semibold', r.profit < -0.005 ? 'text-destructive' : 'text-foreground')}>{eur.format(r.profit)}</span>
                          {r.marginPct != null && <span className="block text-(length:--fs-10) text-muted-foreground">{r.marginPct.toFixed(1)}%</span>}
                        </>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-t border-border/40">
                      <td colSpan={6} className="p-0"><MatchDetail row={r} /></td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-border bg-muted/40">
            <tr>
              <th scope="row" colSpan={2} className={cn(TD, 'text-left font-semibold')}>Σύνολα ({rows.length} είδη)</th>
              <td className={cn(TD, NUM, 'hidden font-semibold sm:table-cell')}>{eur.format(totals.bought)}</td>
              <td className={cn(TD, NUM, 'hidden font-semibold sm:table-cell')}>{eur.format(totals.sold)}</td>
              <td className={TD} />
              <td className={cn(TD, NUM, 'hidden font-bold text-foreground sm:table-cell')}>{eur.format(totals.profit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
