import Link from 'next/link';
import { FiAlertTriangle, FiDownload, FiFileText, FiPackage } from 'react-icons/fi';
import { PageHeader } from '@/components/admin/page-header';
import { requirePermission } from '@/lib/rbac';
import { monthLabel } from '@/lib/accounting-pack';
import { loadPack } from '@/lib/accounting-pack-server';
import { MonthPicker } from './month-picker';

export const dynamic = 'force-dynamic';

const money = (n: number) => `${n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const asMonth = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/**
 * ΦΑΚΕΛΟΣ ΛΟΓΙΣΤΗ. Ο εξωτερικός λογιστής δεν έχει SoftOne: εδώ κατεβάζει, ανά μήνα, μία κατάσταση
 * με τα παραστατικά και ένα ZIP με τα ίδια τα αρχεία. Μόνο ανάγνωση — τίποτα δεν γράφεται πουθενά.
 */
export default async function AccountingPackPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requirePermission('accounting.export');
  const sp = await searchParams;
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? '') ? sp.month! : asMonth(prev);

  const { rows, totals } = await loadPack(month);
  const empty = rows.length === 0;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Φάκελος λογιστή"
        description="Τα παραστατικά ενός μήνα, σε κατάσταση και σε αρχεία — για λογιστή χωρίς πρόσβαση στο SoftOne"
        icon={<FiPackage />}
        helpAnchor="accounting-pack"
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <MonthPicker month={month} max={asMonth(now)} />
        <span className="text-(length:--fs-12) text-muted-foreground">{monthLabel(month)}</span>
      </div>

      {empty ? (
        <div className="rounded-md border border-dashed p-6 text-center text-(length:--fs-13) text-muted-foreground">
          <p className="font-medium text-foreground">Κανένα παραστατικό αυτόν τον μήνα.</p>
          <p className="mt-1">
            Ο μήνας μετριέται από την <strong>ημερομηνία έκδοσης</strong> του παραστατικού, όχι από το πότε
            ανέβηκε. Δες τα <Link href="/admin/ocr" className="underline underline-offset-2">Έγγραφα OCR</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className="rounded-md border">
            <h2 className="border-b px-3 py-2 text-(length:--fs-12) font-semibold uppercase tracking-wide text-muted-foreground">
              Τι περιέχει
            </h2>
            <dl className="divide-y text-(length:--fs-13)">
              <Row k="Παραστατικά" v={String(totals.count)} />
              <Row k="Καθαρή αξία" v={money(totals.net)} />
              <Row k="ΦΠΑ" v={money(totals.vatAmount)} />
              {totals.withholding !== 0 && <Row k="Παρακρατήσεις" v={money(totals.withholding)} />}
              <div className="flex gap-3 bg-muted/40 px-3 py-2 font-semibold">
                <dt className="w-36 shrink-0">Σύνολο</dt>
                <dd className="flex-1 tabular-nums">{money(totals.total)}</dd>
              </div>
              {totals.byRate.map((v) => (
                <Row key={v.rate} k={`ΦΠΑ ${v.rate}%`} v={`${money(v.net)} + ${money(v.vat)}`} />
              ))}
            </dl>
          </div>

          {totals.notPosted > 0 && (
            <p className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-(length:--fs-13) text-amber-900">
              <FiAlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                <strong>{totals.notPosted}</strong> από τα {totals.count} παραστατικά{' '}
                {totals.notPosted === 1 ? 'δεν έχει' : 'δεν έχουν'} καταχωριστεί στο SoftOne.
                {totals.notPosted === 1 ? ' Μπαίνει' : ' Μπαίνουν'} κανονικά στον φάκελο — η στήλη «SoftOne»
                της κατάστασης είναι κενή σε αυτά.
              </span>
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a
              href={`/api/admin/accounting/pack/zip?month=${month}`}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-(length:--fs-13) font-medium text-primary-foreground hover:opacity-90"
            >
              <FiDownload aria-hidden /> Λήψη φακέλου (ZIP)
            </a>
            <a
              href={`/api/admin/accounting/pack/xlsx?month=${month}`}
              className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-(length:--fs-13) font-medium hover:bg-muted"
            >
              <FiFileText aria-hidden /> Μόνο η κατάσταση (Excel)
            </a>
          </div>
          <p className="mt-2 text-(length:--fs-12) text-muted-foreground">
            Το ZIP έχει την κατάσταση και έναν φάκελο «παραστατικά» με τα αρχεία — κάθε αρχείο ονομάζεται
            όπως γράφει η στήλη «Αρχείο», ώστε γραμμή και χαρτί να ταιριάζουν. Σε μεγάλο μήνα η λήψη αργεί.
          </p>
        </>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-3 px-3 py-1.5">
      <dt className="w-36 shrink-0 text-muted-foreground">{k}</dt>
      <dd className="min-w-0 flex-1 tabular-nums">{v}</dd>
    </div>
  );
}
