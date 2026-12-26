import { FiDownload } from 'react-icons/fi';

/** Κατέβασμα της αναφοράς σε Excel — ένα κουμπί, ίδιο σε κάθε αναφορά. */
export function ReportExportLink({ href, label = 'Excel' }: { href: string; label?: string }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-(length:--fs-12) font-medium hover:bg-muted"
      title="Κατέβασε όλη την αναφορά σε αρχείο Excel"
    >
      <FiDownload className="size-3.5" aria-hidden />
      {label}
    </a>
  );
}
