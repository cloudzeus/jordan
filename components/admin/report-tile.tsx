import * as React from 'react';
import Link from 'next/link';
import { FiCalendar } from 'react-icons/fi';
import { cn } from '@/lib/utils';

/** Οι τόνοι των αναφορών: ίδιο νόημα σε κάθε οθόνη. */
export const TONE = { bad: '#BE123C', warn: '#B45309', good: '#047857', info: '#0369A1' } as const;

/**
 * Ένα νούμερο με τίτλο και μία γραμμή εξήγησης. Κάθε πλακίδιο λέει τι σημαίνει ο αριθμός, όχι
 * μόνο πόσο είναι.
 */
export function ReportTile({ icon, label, value, hint, tone }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-md border bg-card px-2.5 py-2">
      <div className="flex items-center gap-1.5 text-(length:--fs-10) font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="shrink-0" style={{ color: tone }}>{icon}</span>
        {label}
      </div>
      <div className="mt-0.5 text-(length:--fs-16) font-semibold tabular-nums" style={{ color: tone }}>{value}</div>
      {hint ? <div className="text-(length:--fs-10) text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

/** Ένα chip οικονομικού έτους· το φίλτρο γίνεται στον server, ώστε τα σύνολα να ξαναβγαίνουν σωστά. */
export function ReportYearChip({ active, href, children }: { active: boolean; href: string; children: React.ReactNode }) {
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

/** Η γραμμή «Οικονομικό έτος: Όλα | 2024 | 2025 …», ίδια σε κάθε αναφορά. */
export function ReportYearFilter({ years, year, note }: { years: number[]; year: number | null; note?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border bg-card px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <FiCalendar className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="text-(length:--fs-11) text-muted-foreground">Οικονομικό έτος</span>
        <ReportYearChip active={year == null} href="?">Όλες οι χρήσεις</ReportYearChip>
        {years.map((y) => <ReportYearChip key={y} active={year === y} href={`?year=${y}`}>{y}</ReportYearChip>)}
      </div>
      {note ? <span className="text-(length:--fs-11) text-muted-foreground">{note}</span> : null}
    </div>
  );
}
