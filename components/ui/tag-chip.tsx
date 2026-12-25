import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Το chip όλης της εφαρμογής: κουκκίδα στο χρώμα, απαλό φόντο, κείμενο και τρίχα στο ίδιο χρώμα.
 *
 * Γεννήθηκε στα Είδη (ομάδες κατηγοριοποίησης) και είναι πλέον η κοινή γλώσσα: σε πυκνό πίνακα
 * το χρώμα λέει την κατηγορία χωρίς να κλέβει την ανάγνωση, όπως θα έκανε συμπαγές φόντο σε
 * κάθε γραμμή. Το χρώμα δίνεται από τον καλούντα — εδώ δεν υπάρχει παλέτα, γιατί κάθε οθόνη
 * ξέρει τι σημαίνει το δικό της χρώμα.
 */
export function TagChip({ color, children, title, dashed, strong = true, onClick, className }: {
  /** Το χρώμα της κατηγορίας (hex ή οποιοδήποτε CSS χρώμα). */
  color: string;
  children: React.ReactNode;
  title?: string;
  /** Διακεκομμένο περίγραμμα: πρόταση ή κάτι που δεν έχει οριστικοποιηθεί. */
  dashed?: boolean;
  /** Οριστικό (14% φόντο) ή υπό αίρεση (7%). */
  strong?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const style: React.CSSProperties = {
    color,
    borderColor: `color-mix(in srgb, ${color} 45%, transparent)`,
    background: `color-mix(in srgb, ${color} ${strong ? 14 : 7}%, transparent)`,
  };
  const inner = (
    <>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
      <span className="truncate">{children}</span>
    </>
  );
  const cls = cn(
    'inline-flex max-w-full items-center gap-1 truncate rounded-full border px-1.5 py-px text-(length:--fs-10) font-medium leading-tight',
    dashed && 'border-dashed',
    className,
  );
  if (!onClick) return <span title={title} className={cls} style={style}>{inner}</span>;
  return (
    <button type="button" onClick={onClick} title={title} className={cn(cls, 'cursor-pointer hover:brightness-95')} style={style}>
      {inner}
    </button>
  );
}
