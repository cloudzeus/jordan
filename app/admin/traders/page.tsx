import { Suspense } from 'react';
import { FiUserCheck } from 'react-icons/fi';
import { prisma } from '@/lib/db';
import { requirePermission, hasPermission } from '@/lib/rbac';
import { getSetting } from '@/lib/settings';
import { PageHeader } from '@/components/admin/page-header';
import { TradersView } from '@/components/admin/traders-view';
import { TradersTabs } from '@/components/admin/traders-tabs';
import { SupplierProductsPanel } from '@/components/admin/supplier-products-panel';
import { traderDocCounts } from '@/lib/ocr/trader-docs';
import { listContacts } from '@/lib/contacts-list';
import { partnerLinkOptions } from '@/lib/partners';

export const dynamic = 'force-dynamic';

// Πελατολόγιο — ΕΝΑ μητρώο ανθρώπων και εταιριών: οι καρτέλες SoftOne (TRDR SODTYPE 12–16),
// οι δυνητικοί πελάτες και οι συνεργάτες, ενωμένοι στο ΑΦΜ και σημασμένοι με ρόλους.
// Σχεδίαση: docs/superpowers/specs/2026-12-25-unified-contacts-design.md
export default async function TradersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  await requirePermission('metadata.read');
  const [traders, canManage, lastSync, canProspects, canPartners, canPartnersManage] = await Promise.all([
    prisma.softoneTrader.findMany({ orderBy: { name: 'asc' } }),
    hasPermission('metadata.manage'),
    getSetting<string>('integrations.softoneTradersLastSync'),
    hasPermission('projects.read'),
    hasPermission('partners.read'),
    hasPermission('partners.manage'),
  ]);
  // Οι επιλογές σύνδεσης του συνεργάτη (πελάτες, έργα) φορτώνονται μόνο για όποιον τις χρειάζεται.
  const partnerOptions = canPartnersManage ? await partnerLinkOptions() : { customers: [], projects: [] };

  // Πόσα σκαναρισμένα παραστατικά έχει ο καθένας — η λίστα τους ανοίγει στη γραμμή του.
  const counts = await traderDocCounts(traders.map((t) => ({ trdr: t.trdr, afm: t.afm })));
  // Βλέπεις μόνο τους ρόλους που δικαιούσαι: το φιλτράρισμα γίνεται ΠΡΙΝ την ένωση.
  const rows = await listContacts({
    traders: traders.map((t) => ({ ...t, docCount: counts.get(t.trdr) ?? 0 })),
    canProspects, canPartners,
  });

  return (
    <div className="w-full">
      <PageHeader
        icon={<FiUserCheck />}
        title="Πελατολόγιο"
        description={`${rows.length.toLocaleString('el-GR')} επαφές — πελάτες, προμηθευτές, δυνητικοί και συνεργάτες σε ένα μητρώο.`}
        helpAnchor="traders"
      />
      <TradersTabs
        initialTab={tab === 'map' || tab === 'products' ? tab : 'list'}
        list={<TradersView rows={rows} canManage={canManage} canFiles={await hasPermission('files.read')} canOffer={await hasPermission('projects.manage')} canPartners={canPartnersManage} partnerOptions={partnerOptions} lastSync={lastSync ?? null} />}
        products={
          <Suspense fallback={<p className="py-10 text-center text-(length:--fs-12) text-muted-foreground">Φόρτωση προϊόντων…</p>}>
            <SupplierProductsPanel canManage={canManage} />
          </Suspense>
        }
      />
    </div>
  );
}
