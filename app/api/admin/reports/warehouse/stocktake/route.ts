import ExcelJS from 'exceljs';
import { requirePermission } from '@/lib/rbac';
import { warehouseReport } from '@/lib/reports/warehouse';
import { addSheet, xlsxResponse, MONEY, QTY } from '@/lib/reports/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Κενές γραμμές στο τέλος, για είδη που θα βρεθούν στο ράφι και δεν είναι στη λίστα. */
const BLANK_ROWS = 40;

/**
 * Απογραφικό Excel για ΦΥΣΙΚΗ καταμέτρηση.
 *
 * ΓΙΑΤΙ ΤΟ ΦΥΛΛΟ ΚΑΤΑΜΕΤΡΗΣΗΣ ΔΕΝ ΔΕΙΧΝΕΙ ΤΟ ΛΟΓΙΣΤΙΚΟ ΥΠΟΛΟΙΠΟ. Όποιος μετράει βλέποντας τι
 * «πρέπει» να βρει, βρίσκει αυτό: αντιγράφει τον αριθμό στα δύσκολα ράφια και η απογραφή
 * επιβεβαιώνει τα λάθη αντί να τα βρει. Η καταμέτρηση γίνεται **στα τυφλά**· το λογιστικό υπόλοιπο
 * ζει στο φύλλο «Έλεγχος», που είναι για όποιον κάνει τη συμφωνία μετά.
 *
 * Τα δύο φύλλα έχουν τις ΙΔΙΕΣ γραμμές στην ίδια σειρά, και ο «Έλεγχος» διαβάζει την καταμέτρηση
 * με τύπο: μόλις ο πελάτης πληκτρολογήσει τις ποσότητες, οι διαφορές και η αξία τους βγαίνουν μόνες.
 *
 * Μπαίνουν ΟΛΑ τα είδη κάθε αποθήκης, και τα μηδενικά και τα αρνητικά: εκεί ακριβώς κρύβονται τα
 * λάθη. Διαβάζει μόνο τον καθρέφτη.
 */
export async function GET(request: Request) {
  await requirePermission('metadata.read');
  const only = new URL(request.url).searchParams.get('whouse');
  const report = await warehouseReport();

  const warehouses = report.warehouses.filter((w) => !only || w.id === only);
  const whouseName = new Map(report.warehouses.map((w) => [w.id, w.name]));

  /** Μία γραμμή ανά (αποθήκη, είδος), ταξινομημένες ώστε κάθε αποθήκη να τυπώνεται μαζί. */
  const lines = warehouses.flatMap((w) =>
    report.rows
      .filter((r) => r.byWhouse[w.id] != null)
      .sort((a, b) => a.code.localeCompare(b.code, 'el'))
      .map((r) => ({
        whouse: whouseName.get(w.id) ?? w.id,
        code: r.code,
        name: r.name,
        unit: r.unit ?? '',
        book: r.byWhouse[w.id],
        cost: r.cost,
      })),
  );

  const wb = new ExcelJS.Workbook();
  wb.creator = 'DGEspa';
  const today = new Date().toLocaleDateString('el-GR');

  // ── Οδηγίες ──────────────────────────────────────────────────────────────────
  const guide = addSheet(wb, 'Οδηγίες',
    [
      { header: 'Βήμα', key: 'βήμα', width: 8 },
      { header: 'Τι κάνετε', key: 'τι', width: 110 },
    ],
    [
      { βήμα: 1, τι: 'Τυπώστε το φύλλο «Καταμέτρηση». Είναι έτοιμο για Α4 οριζόντιο, με την κεφαλίδα σε κάθε σελίδα.' },
      { βήμα: 2, τι: 'Μετρήστε ράφι-ράφι και γράψτε την ποσότητα που ΒΡΗΚΑΤΕ στη στήλη «Μετρήθηκε». Μη συμβουλεύεστε το σύστημα όσο μετράτε.' },
      { βήμα: 3, τι: 'Αν ένα είδος δεν υπάρχει καθόλου στο ράφι, γράψτε 0. Μην αφήσετε το κελί κενό — κενό σημαίνει «δεν μετρήθηκε», όχι «μηδέν».' },
      { βήμα: 4, τι: 'Αν βρείτε είδος που δεν είναι στη λίστα, γράψτε το στις κενές γραμμές στο τέλος, με κωδικό ή περιγραφή και την αποθήκη. Αυτές ΔΕΝ βγαίνουν αυτόματα στον «Έλεγχο» — τις κοιτάμε μία προς μία, γιατί σημαίνουν ότι λείπει καρτέλα είδους.' },
      { βήμα: 5, τι: 'Περάστε τις ποσότητες στο αρχείο. Το φύλλο «Έλεγχος» βγάζει μόνο του τις διαφορές και πόσο κοστίζουν.' },
      { βήμα: 6, τι: 'Στείλτε μας το αρχείο. Οι διαφορές διορθώνονται στο SoftOne με παραστατικό απογραφής, όχι με αλλαγή των παλιών κινήσεων.' },
      { βήμα: '', τι: '' },
      { βήμα: '!', τι: 'Η καταμέτρηση γίνεται στα τυφλά επίτηδες: το φύλλο «Καταμέτρηση» ΔΕΝ δείχνει τι λέει το σύστημα. Όποιος μετράει βλέποντας το αναμενόμενο, το αντιγράφει στα δύσκολα ράφια.' },
      { βήμα: '!', τι: 'Μετρήστε με το ταμείο κλειστό ή εκτός ωραρίου. Παραλαβή ή αποστολή στη μέση της απογραφής χαλάει το αποτέλεσμα.' },
    ],
  );
  guide.getColumn('τι').alignment = { wrapText: true, vertical: 'top' };
  guide.spliceRows(1, 0, [`ΑΠΟΓΡΑΦΗ ${today}${only ? ` — ${whouseName.get(only) ?? only}` : ''}`]);
  guide.getRow(1).font = { bold: true, size: 14 };

  // ── Καταμέτρηση (τυφλή) ──────────────────────────────────────────────────────
  const count = addSheet(wb, 'Καταμέτρηση',
    [
      { header: 'Α/Α', key: 'aa', width: 6 },
      { header: 'Αποθήκη', key: 'whouse', width: 22 },
      { header: 'Κωδικός', key: 'code', width: 18 },
      { header: 'Περιγραφή', key: 'name', width: 52 },
      { header: 'Μονάδα', key: 'unit', width: 10 },
      { header: 'Μετρήθηκε', key: 'counted', width: 14, numFmt: QTY },
      { header: 'Παρατηρήσεις', key: 'note', width: 34 },
    ],
    [
      ...lines.map((l, i) => ({
        aa: i + 1, whouse: l.whouse, code: l.code, name: l.name, unit: l.unit, counted: null, note: '',
      })),
      ...Array.from({ length: BLANK_ROWS }, (_, i) => ({
        aa: lines.length + i + 1, whouse: '', code: '', name: '', unit: '', counted: null, note: '',
      })),
    ],
  );
  count.views = [{ state: 'frozen', ySplit: 1 }];
  count.pageSetup = {
    orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.5, header: 0.3, footer: 0.3 },
  };
  count.headerFooter = {
    oddHeader: `&L&"-,Bold"ΑΠΟΓΡΑΦΗ ${today}&RΜέτρησε: ______________  Υπογραφή: ______________`,
    oddFooter: '&LΠοσότητα που ΒΡΕΘΗΚΕ στο ράφι — κενό σημαίνει «δεν μετρήθηκε»&RΣελίδα &P από &N',
  };
  // Η κεφαλίδα επαναλαμβάνεται σε κάθε τυπωμένη σελίδα.
  count.pageSetup.printTitlesRow = '1:1';
  // Το κελί της καταμέτρησης με περίγραμμα, ώστε να φαίνεται πού γράφει κανείς στο χαρτί.
  for (let i = 2; i <= lines.length + BLANK_ROWS + 1; i += 1) {
    count.getCell(`F${i}`).border = {
      top: { style: 'hair' }, left: { style: 'thin' }, bottom: { style: 'hair' }, right: { style: 'thin' },
    };
  }

  // ── Έλεγχος (με τύπους προς την Καταμέτρηση) ─────────────────────────────────
  const last = lines.length + 1;
  addSheet(wb, 'Έλεγχος',
    [
      { header: 'Α/Α', key: 'aa', width: 6 },
      { header: 'Αποθήκη', key: 'whouse', width: 22 },
      { header: 'Κωδικός', key: 'code', width: 18 },
      { header: 'Περιγραφή', key: 'name', width: 52 },
      { header: 'Λογιστικό', key: 'book', width: 13, numFmt: QTY },
      { header: 'Μετρήθηκε', key: 'counted', width: 13, numFmt: QTY },
      { header: 'Διαφορά', key: 'diff', width: 13, numFmt: QTY },
      { header: 'Κόστος μονάδας', key: 'cost', width: 15, numFmt: MONEY },
      { header: 'Αξία διαφοράς', key: 'value', width: 16, numFmt: MONEY },
    ],
    lines.map((l, i) => {
      const row = i + 2;
      return {
        aa: i + 1,
        whouse: l.whouse,
        code: l.code,
        name: l.name,
        book: l.book,
        counted: { formula: `IF('Καταμέτρηση'!F${row}="","",'Καταμέτρηση'!F${row})` },
        diff: { formula: `IF(F${row}="","",F${row}-E${row})` },
        cost: l.cost,
        value: { formula: `IF(OR(G${row}="",H${row}=""),"",G${row}*H${row})` },
      };
    }),
    lines.length
      ? {
        aa: '',
        whouse: 'ΣΥΝΟΛΟ',
        name: 'Όσα δεν μετρήθηκαν ακόμη μένουν κενά και δεν αθροίζονται',
        book: { formula: `SUM(E2:E${last})` },
        counted: { formula: `SUM(F2:F${last})` },
        diff: { formula: `SUM(G2:G${last})` },
        value: { formula: `SUM(I2:I${last})` },
      }
      : undefined,
  );

  return xlsxResponse(wb, `apografi${only ? `-${only}` : ''}`);
}
