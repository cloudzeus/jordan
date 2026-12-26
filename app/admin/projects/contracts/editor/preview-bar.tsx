'use client';

// Προεπισκόπηση των εγγράφων πριν αποθηκευτεί η προσφορά: τέσσερα κουμπιά, ένα ανά αποδέκτη.
// Τίποτα δεν γράφεται — το PDF φτιάχνεται από το πρόχειρο και ανοίγει στο ίδιο παράθυρο προβολής
// που χρησιμοποιούν τα αρχεία. Τα συνεργεία βλέπουν ΜΙΑ εργασία: με πολλές, διαλέγεις ποια.
import * as React from 'react';
import { toast } from 'sonner';
import { FiLoader } from 'react-icons/fi';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useFilePreview } from '@/components/admin/file-preview';
import { PREVIEW_AUDIENCES, type PreviewAudience } from '@/lib/contracts/preview-core';
import { previewDocumentAction } from '../actions';

const DOT: Record<PreviewAudience, string> = {
  CUSTOMER: '#2F7FBF', SUPPLIER: '#8A6D1F', CREW: '#2A7F7F', TRANSPORT: '#6B4EA8',
};
const BTN = 'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 text-(length:--fs-12) hover:bg-muted disabled:cursor-default disabled:opacity-60';

export function PreviewBar({ payload, tasks }: { payload: () => unknown; tasks: { key: string; name: string }[] }) {
  const pv = useFilePreview();
  const [busy, setBusy] = React.useState<PreviewAudience | null>(null);
  const url = React.useRef<string | null>(null);
  React.useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);

  const show = async (audience: PreviewAudience, taskKey: string | null = null) => {
    setBusy(audience);
    try {
      const r = await previewDocumentAction(payload(), audience, taskKey);
      if (!r.ok) { toast.error(r.message); return; }
      const bytes = Uint8Array.from(atob(r.data.pdf), (ch) => ch.charCodeAt(0));
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = PREVIEW_AUDIENCES.find((x) => x.key === audience)!;
      pv.open([{ src: url.current, name: `Προεπισκόπηση — ${a.label}.pdf`, kind: 'pdf', caption: `${a.hint} · δεν αποθηκεύεται` }]);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-3">
      <span className="text-(length:--fs-12) font-medium">Δες πώς θα το λάβει:</span>
      {PREVIEW_AUDIENCES.map((a) => {
        const spin = busy === a.key;
        const many = a.key === 'CREW' && tasks.length > 1;
        const label = (
          <>
            {spin ? <FiLoader className="size-3.5 animate-spin" aria-hidden /> : <span className="size-2 rounded-full" style={{ background: DOT[a.key] }} aria-hidden />}
            {a.label}
          </>
        );
        return many ? (
          <DropdownMenu key={a.key}>
            <DropdownMenuTrigger disabled={!!busy} className={BTN} title={a.hint}>{label}</DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {tasks.map((t) => (
                <DropdownMenuItem key={t.key} className="cursor-pointer text-(length:--fs-12)" onSelect={() => void show('CREW', t.key)}>{t.name}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <button key={a.key} type="button" className={BTN} title={a.hint} disabled={!!busy} onClick={() => void show(a.key)}>{label}</button>
        );
      })}
      <span className="w-full text-(length:--fs-11) text-muted-foreground">
        Μόνο για να τα δεις — τίποτα δεν αποθηκεύεται και δεν στέλνεται. Στου πελάτη, τα άρθρα και το τελικό κείμενο γράφονται με τη «Δημιουργία».
      </span>
      {pv.element}
    </div>
  );
}
