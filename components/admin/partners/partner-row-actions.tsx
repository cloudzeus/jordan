'use client';

// Ενέργειες συνεργάτη ΜΕΣΑ στο μενού της γραμμής του πελατολογίου. Τα items και οι διάλογοι
// είναι χωριστά: ο διάλογος δεν μπορεί να ζει μέσα στο DropdownMenuContent, γιατί φεύγει μαζί
// του μόλις κλείσει το μενού.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { FiEdit3, FiUserPlus, FiLink, FiBriefcase, FiTrash2 } from 'react-icons/fi';
import { toast } from 'sonner';
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { confirmAction } from '@/components/ui/confirm-dialog';
import type { PartnerListRow } from '@/lib/partners';
import { ContactDialog, LinkCustomersDialog, LinkProjectDialog, PartnerFormDialog } from './partner-dialogs';

const ITEM = 'cursor-pointer gap-2 text-(length:--fs-13)';
export type PartnerMode = 'edit' | 'contact' | 'customers' | 'project';

/** Τα items του συνεργάτη. Η διαγραφή γίνεται εδώ — δεν χρειάζεται διάλογο δικό μας. */
export function PartnerMenuItems({ row, canManage, onMode }: {
  row: PartnerListRow; canManage: boolean; onMode: (m: PartnerMode) => void;
}) {
  const router = useRouter();
  if (!canManage) return null;

  const remove = async () => {
    const ok = await confirmAction({
      title: `Διαγραφή «${row.name}»;`,
      message: 'Διαγράφονται και τα πρόσωπα επικοινωνίας και οι συσχετίσεις με πελάτες/έργα. Τα στοιχεία του SoftOne δεν αγγίζονται.',
      confirmLabel: 'Διαγραφή',
      destructive: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/admin/partners/${row.id}`, { method: 'DELETE' });
    if (res.ok) { toast.success('Ο συνεργάτης διαγράφηκε'); router.refresh(); } else toast.error('Η διαγραφή απέτυχε');
  };

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-(length:--fs-10) font-normal uppercase tracking-wide text-muted-foreground">Συνεργάτης</DropdownMenuLabel>
      <DropdownMenuItem className={ITEM} onSelect={() => onMode('edit')}>
        <FiEdit3 className="size-3.5" style={{ color: '#9333EA' }} aria-hidden /> Στοιχεία συνεργάτη
      </DropdownMenuItem>
      {row.type === 'COMPANY' && (
        <DropdownMenuItem className={ITEM} onSelect={() => onMode('contact')}>
          <FiUserPlus className="size-3.5" style={{ color: '#7C3AED' }} aria-hidden /> Προσθήκη προσώπου
        </DropdownMenuItem>
      )}
      <DropdownMenuItem className={ITEM} onSelect={() => onMode('customers')}>
        <FiLink className="size-3.5" style={{ color: '#047857' }} aria-hidden /> Σύνδεση με πελάτες
      </DropdownMenuItem>
      <DropdownMenuItem className={ITEM} onSelect={() => onMode('project')} disabled={row.customerCount === 0}>
        <FiBriefcase className="size-3.5" style={{ color: '#B45309' }} aria-hidden /> Σύνδεση με έργο
        {row.customerCount === 0 && <span className="ml-auto text-(length:--fs-10) text-muted-foreground">χωρίς πελάτη</span>}
      </DropdownMenuItem>
      <DropdownMenuItem className={`${ITEM} text-destructive focus:text-destructive`} onSelect={remove}>
        <FiTrash2 className="size-3.5" aria-hidden /> Διαγραφή συνεργάτη
      </DropdownMenuItem>
    </>
  );
}

/** Οι τέσσερις διάλογοι, έξω από το μενού. */
export function PartnerDialogs({ row, mode, onClose }: {
  row: PartnerListRow; mode: PartnerMode; onClose: () => void;
}) {
  const router = useRouter();
  const close = (o: boolean) => { if (!o) { onClose(); router.refresh(); } };
  return (
    <>
      <PartnerFormDialog open={mode === 'edit'} onOpenChange={close} partnerId={mode === 'edit' ? row.id : null} />
      <ContactDialog open={mode === 'contact'} onOpenChange={close} partnerId={row.id} partnerName={row.name} contact={null} />
      <LinkCustomersDialog open={mode === 'customers'} onOpenChange={close} partnerId={row.id} partnerName={row.name} />
      <LinkProjectDialog open={mode === 'project'} onOpenChange={close} partnerId={row.id} partnerName={row.name} />
    </>
  );
}
