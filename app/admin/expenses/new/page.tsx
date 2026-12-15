import Link from 'next/link';
import { FiFilePlus } from 'react-icons/fi';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { PageHeader } from '@/components/admin/page-header';
import { loadSeriesOptions } from '@/lib/ocr/series-options';
import { NewExpenseForm } from './new-expense-form';

export const dynamic = 'force-dynamic';

/**
 * «Νέα δαπάνη» — καταχώριση τιμολογίου δαπανών ή απόδειξης ΧΩΡΙΣ σκανάρισμα, με έργο ανά γραμμή.
 * Η αποστολή στο SoftOne γίνεται στην κάρτα του παραστατικού, όπου ζουν ήδη η προεπισκόπηση και οι
 * έλεγχοι — εδώ γίνεται μόνο η καταχώριση των στοιχείων.
 */
export default async function NewExpensePage() {
  await requirePermission('ocr.create');
  const [series, vatRows] = await Promise.all([
    loadSeriesOptions([]),
    prisma.vatCategory.findMany({ where: { isActive: true }, select: { rate: true }, orderBy: { order: 'asc' } }),
  ]);
  const rates = [...new Set(vatRows.map((v) => v.rate).filter((r): r is number => r != null))].sort((a, b) => b - a);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Νέα δαπάνη"
        description="Τιμολόγιο δαπανών ή απόδειξη, με έργο ανά γραμμή"
        icon={<FiFilePlus />}
        helpAnchor="expense-entry"
      />
      {series.length === 0 ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-(length:--fs-13) text-amber-900">
          <p className="font-semibold">Καμία σειρά παραστατικού δεν είναι ενεργοποιημένη.</p>
          <p className="mt-1">
            Χωρίς σειρά δεν υπάρχει πού να καταχωρηθεί η δαπάνη — ούτε από εδώ ούτε από σκανάρισμα. Ενεργοποίησε
            τη σειρά των δαπανών (ενότητα «Ειδικές συναλλαγές») στα{' '}
            <Link href="/admin/doc-series" className="underline underline-offset-2">Είδη παραστατικών</Link>,
            ορίζοντας πού καταχωρεί.
          </p>
        </div>
      ) : (
        <NewExpenseForm series={series.filter((s) => s.enabled)} rates={rates.length ? rates : [24, 13, 6, 0]} />
      )}
    </div>
  );
}
