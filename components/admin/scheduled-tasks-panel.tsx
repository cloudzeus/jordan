'use client';

import * as React from 'react';
import { FiAlertTriangle, FiCheckCircle, FiChevronDown, FiChevronRight, FiClock, FiMoreVertical, FiPause, FiPlay, FiZap } from 'react-icons/fi';
import { toast } from 'sonner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { TaskView } from '@/lib/scheduled-tasks/runner';

/**
 * «Προγραμματισμένες εργασίες»: τι τρέχει μόνο του, πότε, και τι έγινε την τελευταία φορά.
 * Ο κατάλογος έρχεται από τον κώδικα (lib/scheduled-tasks/registry.ts) — εδώ αλλάζει μόνο η ώρα,
 * ο διακόπτης, και πατιέται το «Τρέξε τώρα».
 */

const EVERY = [5, 10, 15, 30, 60, 120, 360, 720];
const everyLabel = (m: number) => (m < 60 ? `${m}′` : m < 1440 ? `${m / 60} ώρ.` : `${m / 1440} ημ.`);
const ENDPOINT = '/api/admin/scheduled-tasks';

function ago(iso: string | null, now: number): string {
  if (!iso) return 'ποτέ';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `πριν ${s}″`;
  const m = Math.round(s / 60);
  if (m < 60) return `πριν ${m}′`;
  const h = Math.round(m / 60);
  if (h < 48) return `πριν ${h} ώρ.`;
  return new Date(iso).toLocaleDateString('el-GR');
}
const when = (iso: string) => new Date(iso).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' });
const secs = (ms: number) => `${(ms / 1000).toLocaleString('el-GR', { maximumFractionDigits: 1 })}″`;

export function ScheduledTasksPanel({ initial, canManage, generatedAt }: { initial: TaskView[]; canManage: boolean; generatedAt: string }) {
  const [tasks, setTasks] = React.useState(initial);
  // Πρώτη απόδοση με την ώρα του server (ίδιο κείμενο σε server και browser), μετά με το ρολόι του browser.
  const [now, setNow] = React.useState(() => Date.parse(generatedAt));
  // eslint-disable-next-line react-hooks/set-state-in-effect -- ρολόι του browser μόνο μετά το hydration
  React.useEffect(() => { setNow(Date.now()); }, []);
  const [open, setOpen] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const r = await fetch(ENDPOINT, { cache: 'no-store' });
      if (r.ok) setTasks((await r.json()).tasks);
    } catch { /* η επόμενη ανανέωση θα ξαναδοκιμάσει */ }
    setNow(Date.now());
  }, []);

  const running = busy !== null || tasks.some((t) => t.running);
  React.useEffect(() => {
    const t = setInterval(load, running ? 5000 : 60000);
    return () => clearInterval(t);
  }, [load, running]);

  async function patch(t: TaskView, body: Record<string, unknown>, msg: string) {
    try {
      const r = await fetch(`${ENDPOINT}/${t.key}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setTasks(j.tasks);
      toast.success(msg);
    } catch (e) {
      toast.error(`Δεν αποθηκεύτηκε: ${(e as Error).message}`);
    }
  }

  async function run(t: TaskView) {
    setBusy(t.key);
    toast.info(`${t.label}: ξεκίνησε`);
    try {
      const r = await fetch(`${ENDPOINT}/${t.key}`, { method: 'POST' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      if (j.tasks) setTasks(j.tasks);
      if (j.skipped) toast.warning(`${t.label}: τρέχει ήδη`);
      else if (j.ok) toast.success(`${t.label}: ${j.message} (${secs(j.ms)})`);
      else toast.error(`${t.label}: ${j.message}`);
      setOpen(t.key);
    } catch (e) {
      toast.error(`${t.label}: ${(e as Error).message}`);
    } finally {
      setBusy(null);
      await load();
    }
  }

  const failing = tasks.filter((t) => t.lastError);

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      {failing.length > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-lg px-3 py-2" style={{ backgroundColor: '#FFF8EE' }}>
          <FiAlertTriangle className="mt-0.5 size-4 shrink-0" style={{ color: '#B45309' }} aria-hidden />
          <div className="min-w-0 text-(length:--fs-12)">
            <p className="font-semibold text-foreground">Απέτυχε η τελευταία εκτέλεση: {failing.map((f) => f.label).join(', ')}</p>
            <p className="text-muted-foreground">Η επόμενη προγραμματισμένη ώρα θα ξαναδοκιμάσει. Δείτε το σφάλμα στη γραμμή της εργασίας.</p>
          </div>
        </div>
      )}

      <div className="relative mt-3 overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-(length:--fs-12)">
          <thead className="text-(length:--fs-11) uppercase tracking-wide text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-1.5 pr-3 font-semibold">Εργασία</th>
              <th className="py-1.5 pr-3 font-semibold">Πρόγραμμα</th>
              <th className="py-1.5 pr-3 font-semibold">Κατάσταση</th>
              <th className="py-1.5 pr-3 font-semibold">Τελευταία</th>
              <th className="py-1.5 pr-3 text-right font-semibold">Διάρκεια</th>
              <th className="py-1.5 pr-3 font-semibold">Αποτέλεσμα</th>
              {canManage && <th className="py-1.5 font-semibold"><span className="sr-only">Ενέργειες</span></th>}
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => {
              const isOpen = open === t.key;
              const badge = t.running || busy === t.key ? { label: 'Τρέχει', fg: '#1D4ED8', bg: '#EFF6FF', Icon: FiZap }
                : !t.enabled ? { label: 'Ανενεργή', fg: '#64748B', bg: '#F1F5F9', Icon: FiPause }
                  : t.lastError ? { label: 'Σφάλμα', fg: '#B91C1C', bg: '#FEF2F2', Icon: FiAlertTriangle }
                    : t.lastOkAt ? { label: 'Εντάξει', fg: '#047857', bg: '#ECFDF5', Icon: FiCheckCircle }
                      : { label: 'Δεν έτρεξε', fg: '#64748B', bg: '#F1F5F9', Icon: FiClock };
              const last = t.runs[0];
              return (
                <React.Fragment key={t.key}>
                  <tr className="border-b border-border/60 align-top last:border-0">
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen ? null : t.key)}
                        aria-expanded={isOpen}
                        className="flex cursor-pointer items-center gap-1 text-left font-medium text-foreground hover:underline"
                      >
                        {isOpen ? <FiChevronDown className="size-3.5 shrink-0" aria-hidden /> : <FiChevronRight className="size-3.5 shrink-0" aria-hidden />}
                        {t.label}
                      </button>
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {canManage ? (
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Τύπος προγράμματος: ${t.label}`}
                            value={t.schedule.dailyAt ? 'daily' : 'every'}
                            onChange={(e) => patch(t, e.target.value === 'daily' ? { dailyAt: '03:00' } : { everyMin: 60 }, `${t.label}: αλλαγή προγράμματος`)}
                            className="h-8 rounded-md border border-input bg-background px-1.5 text-(length:--fs-12)"
                          >
                            <option value="daily">Καθημερινά</option>
                            <option value="every">Κάθε</option>
                          </select>
                          {t.schedule.dailyAt ? (
                            <input
                              type="time"
                              aria-label={`Ώρα: ${t.label}`}
                              defaultValue={t.schedule.dailyAt}
                              onBlur={(e) => { if (e.target.value && e.target.value !== t.schedule.dailyAt) void patch(t, { dailyAt: e.target.value }, `${t.label}: καθημερινά ${e.target.value}`); }}
                              className="h-8 w-28 rounded-md border border-input bg-background px-1.5 text-(length:--fs-12) tabular-nums"
                            />
                          ) : (
                            <select
                              aria-label={`Διάστημα: ${t.label}`}
                              value={t.schedule.everyMin ?? 60}
                              onChange={(e) => patch(t, { everyMin: Number(e.target.value) }, `${t.label}: κάθε ${everyLabel(Number(e.target.value))}`)}
                              className="h-8 rounded-md border border-input bg-background px-1.5 text-(length:--fs-12)"
                            >
                              {[...new Set([...EVERY, t.schedule.everyMin ?? 60])].sort((a, b) => a - b).map((m) => (
                                <option key={m} value={m}>{everyLabel(m)}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      ) : t.scheduleText}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-(length:--fs-11) font-semibold" style={{ color: badge.fg, backgroundColor: badge.bg }}>
                        <badge.Icon className="size-3" aria-hidden /> {badge.label}
                      </span>
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{ago(t.lastRunAt, now)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{t.lastMs == null ? '—' : secs(t.lastMs)}</td>
                    <td className="max-w-xs py-2 pr-3">
                      {t.lastError
                        ? <span className="text-destructive">{t.lastError}</span>
                        : <span className="text-muted-foreground">{last?.message ?? '—'}</span>}
                    </td>
                    {canManage && (
                      <td className="py-1 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label={`Ενέργειες: ${t.label}`}
                          >
                            <FiMoreVertical className="size-4" aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem disabled={busy === t.key || t.running} onSelect={() => void run(t)} className="cursor-pointer gap-2 text-(length:--fs-12)">
                              <FiZap className="size-3.5" aria-hidden /> Τρέξε τώρα
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => void patch(t, { enabled: !t.enabled }, `${t.label}: ${t.enabled ? 'ανενεργή' : 'ενεργή'}`)} className="cursor-pointer gap-2 text-(length:--fs-12)">
                              {t.enabled ? <><FiPause className="size-3.5" aria-hidden /> Σταμάτα το πρόγραμμα</> : <><FiPlay className="size-3.5" aria-hidden /> Ξεκίνα το πρόγραμμα</>}
                            </DropdownMenuItem>
                            {!t.isDefaultSchedule && (
                              <DropdownMenuItem onSelect={() => void patch(t, { dailyAt: null, everyMin: null }, `${t.label}: προεπιλεγμένο πρόγραμμα`)} className="cursor-pointer gap-2 text-(length:--fs-12)">
                                <FiClock className="size-3.5" aria-hidden /> Επαναφορά προεπιλογής
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    )}
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-border/60 bg-muted/30">
                      <td colSpan={canManage ? 7 : 6} className="px-3 py-2">
                        <p className="max-w-4xl text-(length:--fs-12) text-muted-foreground">{t.description}</p>
                        {t.runs.length > 0 && (
                          <ul className="mt-2 space-y-0.5">
                            {t.runs.map((r) => (
                              <li key={r.id} className="flex flex-wrap items-center gap-2 text-(length:--fs-11)">
                                <span className="tabular-nums text-muted-foreground">{when(r.startedAt)}</span>
                                <span className="font-semibold" style={{ color: r.ok ? '#047857' : '#B91C1C' }}>{r.ok ? 'ok' : 'σφάλμα'}</span>
                                <span className="tabular-nums text-muted-foreground">{secs(r.ms)}</span>
                                <span className="text-muted-foreground">{r.trigger === 'manual' ? 'με το χέρι' : 'προγραμματισμένα'}</span>
                                <span className="min-w-0 flex-1 truncate" title={r.message ?? undefined}>{r.message}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
