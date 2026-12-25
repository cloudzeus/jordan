// lib/contracts/order-pdf.ts — SERVER. Έγγραφο παραγγελίας υλικών προς έναν προμηθευτή: ό,τι λείπει
// από το απόθεμα για μια προσφορά/σύμβαση. Οι ποσότητες και τα κόστη έρχονται από τη βάση· το PDF
// είναι για αποστολή ή εκτύπωση, δεν γράφει τίποτα στο SoftOne.
import 'server-only';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fs from 'node:fs/promises';
import path from 'node:path';
import { A4, C, CW, FONT_DIR, M, W, table, sums, upper } from './pdf';
import { dayEl, eur } from './core';

export type OrderPdfData = {
  ref: string;
  issuedOn: Date;
  company: { name: string; legalName?: string | null; address?: string | null; phones?: string[]; email?: string | null; vat?: string | null };
  supplier: { name: string; code: string | null; email: string | null; phone: string | null } | null;
  projectTitle: string;
  site: string | null;
  wantedBy: string | null;
  lines: { code: string | null; name: string; qty: number; unit: string | null; lastCost: number | null }[];
  total: number;
};

const q = (n: number) => n.toLocaleString('el-GR', { maximumFractionDigits: 2 });

export async function renderOrderPdf(d: OrderPdfData): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [reg, bd] = await Promise.all([
    fs.readFile(path.join(FONT_DIR, 'LiberationSans-Regular.ttf')),
    fs.readFile(path.join(FONT_DIR, 'LiberationSans-Bold.ttf')),
  ]);
  const R = await doc.embedFont(reg, { subset: true });
  const B = await doc.embedFont(bd, { subset: true });
  doc.setTitle(`Παραγγελία υλικών — ${d.ref}`);
  doc.setAuthor(d.company.legalName || d.company.name);
  doc.setLanguage('el-GR');
  doc.setCreationDate(d.issuedOn);
  const w = new W(doc, R, B);

  const headH = 108;
  w.page.drawRectangle({ x: 0, y: A4.h - headH, width: A4.w, height: headH, color: C.night });
  w.page.drawRectangle({ x: 0, y: A4.h - headH, width: A4.w, height: 3, color: C.gold });
  w.text(upper(d.company.name), M.x, A4.h - 38, 10, B, C.gold);
  const contact = [d.company.address, d.company.phones?.[0], d.company.email].filter(Boolean).join('  ·  ');
  w.text(w.wrap(contact, 7.5, R, CW * 0.62)[0] ?? '', M.x, A4.h - 51, 7.5, R, rgb(0.72, 0.72, 0.74));
  w.text(d.ref, A4.w - M.x - B.widthOfTextAtSize(d.ref, 9), A4.h - 38, 9, B, C.white);
  const issued = `Ημερομηνία ${dayEl(d.issuedOn)}`;
  w.text(issued, A4.w - M.x - R.widthOfTextAtSize(issued, 7.5), A4.h - 51, 7.5, R, rgb(0.72, 0.72, 0.74));
  w.text('ΠΑΡΑΓΓΕΛΙΑ ΥΛΙΚΩΝ', M.x, A4.h - 80, 16, B, C.white);
  w.y = A4.h - headH - 22;

  w.section('Προς');
  w.para(d.supplier?.name ?? 'Προμηθευτής (δεν βρέθηκε στο ιστορικό αγορών)', { size: 11, font: B, color: C.ink });
  const sub = [d.supplier?.code ? `Κωδικός ${d.supplier.code}` : null, d.supplier?.email, d.supplier?.phone].filter(Boolean).join(' · ');
  if (sub) w.para(sub, { size: 9, color: C.muted });

  w.section('Για το έργο');
  w.para([d.projectTitle, d.site].filter(Boolean).join(' — '), { size: 10 });
  if (d.wantedBy) w.para(`Ζητούμενη παράδοση: ${d.wantedBy}`, { size: 10, color: C.muted });

  w.section('Είδη');
  table(w, [{ label: '#', w: 4 }, { label: 'Είδος', w: 54 }, { label: 'Ποσότητα', w: 16, align: 'right' }, { label: 'Εκτ. κόστος', w: 16, align: 'right' }],
    d.lines.map((l, i) => ({
      cells: [String(i + 1), l.name, `${q(l.qty)} ${l.unit ?? ''}`.trim(), l.lastCost == null ? '—' : eur(l.lastCost * l.qty)],
      sub: l.code,
    })), 1);
  sums(w, [['Εκτιμώμενο σύνολο', eur(d.total), true]]);
  w.para('Το εκτιμώμενο κόστος βγαίνει από την τελευταία μας αγορά και δεν δεσμεύει τον προμηθευτή. Παρακαλούμε επιβεβαιώστε τιμές και διαθεσιμότητα.', { size: 8.5, color: C.muted });

  return Buffer.from(await doc.save());
}
