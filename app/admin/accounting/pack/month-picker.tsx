'use client';

import { useRouter } from 'next/navigation';
import * as React from 'react';

/** Αλλαγή μήνα: ο μήνας ζει στο URL, ώστε ο φάκελος να μοιράζεται με link. */
export function MonthPicker({ month, max }: { month: string; max: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <label className="flex items-center gap-2 text-(length:--fs-13)">
      <span className="text-muted-foreground">Μήνας</span>
      <input
        type="month"
        value={month}
        max={max}
        disabled={pending}
        onChange={(e) => { if (e.target.value) start(() => router.push(`/admin/accounting/pack?month=${e.target.value}`)); }}
        className="h-9 rounded-md border bg-background px-2 text-(length:--fs-13) disabled:opacity-50"
      />
    </label>
  );
}
