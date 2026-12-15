// lib/accounting-pack-server.ts — SERVER. Παραστατικά ενός μήνα → .xlsx και → .zip με τα αρχεία.
import 'server-only';
import { ZipArchive } from 'archiver';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { bunnyDownload } from '@/lib/bunny';
import { prisma } from '@/lib/db';
import { monthLabel, monthOf, packRows, packTotals, type PackDoc, type PackRow } from '@/lib/accounting-pack';

/** Οι στήλες που διαβάζει ο φάκελος — τίποτα άλλο δεν χρειάζεται από το `OcrDocument`. */
export const PACK_SELECT = {
  id: true, fileName: true, originalName: true, mimeType: true, storageKey: true,
  document: true, extractedData: true, docType: true, postedRef: true,
  softoneName: true, softoneSeries: true,
  items: { orderBy: { rowIndex: 'asc' }, select: { softoneCode: true, code: true, name: true, softonePrjc: true } },
} as const;

/**
 * Τα παραστατικά του μήνα, κατά ΗΜΕΡΟΜΗΝΙΑ ΕΚΔΟΣΗΣ (όχι ανεβάσματος). Το φίλτρο γίνεται στη βάση με
 * το κανονικοποιημένο «YYYY-MM-DD» του `document.date`, και ξαναελέγχεται στη JS για όσα παλιά
 * έγγραφα κρατούν ακόμη ελληνική μορφή ημερομηνίας.
 */
export async function loadPack(month: string) {
  const docs = (await prisma.ocrDocument.findMany({
    where: {
      status: 'COMPLETED',
      OR: [
        { document: { path: ['date'], string_starts_with: month } },
        { document: { equals: null as never } },
      ],
    },
    select: PACK_SELECT,
  })) as unknown as PackDoc[];
  const ofMonth = docs.filter((d) => monthOf(d) === month);
  const rows = packRows(ofMonth);
  return { rows, docs: ofMonth, totals: packTotals(rows) };
}

const money = '#,##0.00';

export async function buildWorkbook(rows: PackRow[], month: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const ws = wb.addWorksheet('Παραστατικά');
  ws.columns = [
    { header: 'Ημερομηνία', key: 'date', width: 12 },
    { header: 'Εκδότης', key: 'issuerName', width: 34 },
    { header: 'ΑΦΜ', key: 'issuerVat', width: 13 },
    { header: 'Είδος', key: 'label', width: 16 },
    { header: 'Σειρά', key: 'series', width: 8 },
    { header: 'Αριθμός', key: 'number', width: 14 },
    { header: 'Καθαρή', key: 'net', width: 12, style: { numFmt: money } },
    { header: 'ΦΠΑ', key: 'vatAmount', width: 12, style: { numFmt: money } },
    { header: 'Παρακράτηση', key: 'withholding', width: 12, style: { numFmt: money } },
    { header: 'Σύνολο', key: 'total', width: 12, style: { numFmt: money } },
    { header: 'Λογαριασμοί', key: 'accounts', width: 22 },
    { header: 'Έργα', key: 'projects', width: 12 },
    { header: 'SoftOne', key: 'softoneRef', width: 14 },
    { header: 'Αρχείο', key: 'file', width: 40 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of rows) ws.addRow(r);
  ws.autoFilter = { from: 'A1', to: { row: 1, column: ws.columns.length } };

  const t = packTotals(rows);
  const sum = wb.addWorksheet('Σύνολα');
  sum.columns = [{ width: 26 }, { width: 16 }, { width: 16 }];
  sum.addRow([`Φάκελος λογιστή — ${monthLabel(month)}`]).font = { bold: true, size: 14 };
  sum.addRow([]);
  sum.addRow(['Παραστατικά', t.count]);
  sum.addRow(['Καθαρή αξία', t.net]).getCell(2).numFmt = money;
  sum.addRow(['ΦΠΑ', t.vatAmount]).getCell(2).numFmt = money;
  if (t.withholding) sum.addRow(['Παρακρατήσεις', t.withholding]).getCell(2).numFmt = money;
  sum.addRow(['Σύνολο', t.total]).getCell(2).numFmt = money;
  sum.addRow([]);
  sum.addRow(['Ανάλυση ΦΠΑ', 'Καθαρή', 'ΦΠΑ']).font = { bold: true };
  for (const v of t.byRate) {
    const row = sum.addRow([`${v.rate}%`, v.net, v.vat]);
    row.getCell(2).numFmt = money;
    row.getCell(3).numFmt = money;
  }
  if (t.notPosted) {
    sum.addRow([]);
    const warn = t.notPosted === 1 ? '1 παραστατικό δεν έχει καταχωριστεί' : `${t.notPosted} παραστατικά δεν έχουν καταχωριστεί`;
    sum.addRow([`Προσοχή: ${warn} στο SoftOne.`]).font = { italic: true };
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Ο φάκελος ως ZIP: η κατάσταση σε .xlsx και τα αρχεία με το όνομα που γράφει η στήλη «Αρχείο».
 * Τα αρχεία κατεβαίνουν ΕΝΑ-ΕΝΑ από το Bunny και γράφονται στη ροή, ώστε να μη μαζεύεται όλος ο
 * μήνας στη μνήμη. Ό,τι λείπει δεν ρίχνει τον φάκελο — καταγράφεται σε «ΛΕΙΠΟΥΝ.txt».
 */
export function buildZipStream(rows: PackRow[], docs: PackDoc[], month: string): ReadableStream<Uint8Array> {
  // level 1: PDF και JPEG είναι ήδη συμπιεσμένα — παραπάνω συμπίεση μόνο χρόνο κοστίζει.
  const archive = new ZipArchive({ zlib: { level: 1 } });
  const byId = new Map(docs.map((d) => [d.id, d]));

  void (async () => {
    try {
      archive.append(await buildWorkbook(rows, month), { name: `κατάσταση ${month}.xlsx` });
      const missing: string[] = [];
      for (const r of rows) {
        const doc = byId.get(r.id);
        if (!doc) continue;
        try {
          archive.append(await bunnyDownload(doc.storageKey), { name: `παραστατικά/${r.file}` });
        } catch {
          missing.push(`${r.file} — ${doc.storageKey}`);
        }
      }
      if (missing.length) {
        archive.append(`Δεν βρέθηκαν τα εξής αρχεία:\n\n${missing.join('\n')}\n`, { name: 'ΛΕΙΠΟΥΝ.txt' });
      }
      await archive.finalize();
    } catch (err) {
      archive.abort();
      throw err;
    }
  })();

  return Readable.toWeb(archive) as ReadableStream<Uint8Array>;
}
