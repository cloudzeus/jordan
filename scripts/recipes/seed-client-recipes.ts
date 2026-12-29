/**
 * Οι συνταγές τοποθέτησης όπως τις έδωσε ο πελάτης (χειρόγραφα, Δεκ. 2026).
 * Τεκμηρίωση και σύγκριση με τη βιβλιογραφία: docs/recipes/katanaloseis.md
 *
 *   npx tsx --import ./scripts/templates/register.mjs scripts/recipes/seed-client-recipes.ts            (δοκιμή)
 *   npx tsx --import ./scripts/templates/register.mjs scripts/recipes/seed-client-recipes.ts --apply    (εκτέλεση)
 *
 * Με --apply: ΣΒΗΝΕΙ όσες συνταγές υπάρχουν και γράφει αυτές εδώ.
 */
import 'dotenv/config';
import { prisma } from '../../lib/db';
import { lastPurchasePrices } from '../../lib/last-purchase-price';
import { createRecipe, deleteRecipe, type RecipeInput } from '../../lib/install-recipes';

/**
 * Βοηθητικά υλικά από το μητρώο ειδών (καθρέφτης SoftOne).
 *
 * ΠΡΟΣΟΧΗ ΣΤΗ ΜΟΝΑΔΑ: η ποσότητα της γραμμής είναι ΠΑΝΤΑ στη μονάδα του είδους, όχι σε αυτήν που
 * γράφει το χειρόγραφο. Ο πελάτης λέει «1,5 kg αρμόστοκου ανά m²», αλλά το MULTIFILL μετριέται σε
 * ΤΕΜΑΧΙΑ (σακί 5 kg) — άρα η γραμμή γράφει 0,3 τεμάχια. Το ίδιο και το A calce, που μετριέται σε
 * ΚΙΛΑ και όχι σε σακιά.
 */
const GLUE = 221; // ΚΟΛΛΑ AK-RAPID FLEX GREY 25KGR — Κιλά
const GROUT = 179; // ISOMAT MULTIFILL 2-5 (04) 5KG — Τεμάχια (σακί 5 kg)
const GROUT_KG_PER_PIECE = 5;
const PRIMER100 = 225; // Primer 100 5L — Τεμάχια
const BASE = 96; // Microdur Base (20kgr) — Τεμάχια(;) · το SoftOne λέει «Τετραγωνικά μέτρα», λάθος
const MEDIUM = 301; // Microdur Medium (20kgr) — ομοίως
const HYDROPRIMER = 226; // Hydroprimer CL 5L — Τεμάχια
const AQUAMAX = 302; // Aquamax - Kit (A+B) — Τεμάχια
const ISOQUARTZ = 445; // ISOQUARTZ 5 lt — Τεμάχια
const INT_CALCE = 423; // INT.A.CALCE GR.FINE 000 — ΚΙΛΑ
const ARGILA = 448; // ΕΠΙΧΡΙΣΜΑ ΑΡΓΙΛΟΥ 20 kg — Τεμάχια
const PITTURA = 269; // PITTURA ALLA CALCE SV (20kgr) — Τεμάχια

/** Πέτρα/κεραμικό: κόλλα (Κιλά) + αρμόστοκος (Τεμάχια των 5 kg) ανά m². */
const laying = (gluekg: number, groutkg: number) => [
  { mtrl: GLUE, qty: gluekg, basis: 'PER_SQM' as const, coats: 1, packSize: 25, packLabel: 'σακί 25 kg', packBreaks: false, wastePct: 0, unitPrice: 0, role: 'ADHESIVE' as const, setSqm: null,
    notes: `${groutkg > 0 ? '' : ''}Χειρόγραφο: ${gluekg} kg ανά m².` },
  { mtrl: GROUT, qty: round4(groutkg / GROUT_KG_PER_PIECE), basis: 'PER_SQM' as const, coats: 1, packSize: 1, packLabel: 'σακί 5 kg', packBreaks: false, wastePct: 0, unitPrice: 0, role: 'GROUT' as const, setSqm: null,
    notes: `Χειρόγραφο: ${groutkg} kg ανά m². Το είδος μετριέται σε σακιά των ${GROUT_KG_PER_PIECE} kg.` },
];

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

/** Γραμμή κλειστού σετ: `qty` μονάδες ανά σετ που καλύπτει `setSqm` m². */
const set = (mtrl: number, qty: number, setSqm: number, role: RecipeInput['lines'][number]['role'], packLabel: string, notes: string | null = null) =>
  ({ mtrl, qty, basis: 'PER_SET' as const, setSqm, coats: 1, packSize: null, packLabel, packBreaks: false, wastePct: 0, unitPrice: 0, role, notes });

const RECIPES: RecipeInput[] = [
  // ── Πέτρα ────────────────────────────────────────────────────────────────
  {
    name: 'Bastide — φυσική πέτρα 40/50 × ελεύθερα μήκη', kind: 'STONE', mtrl: 659,
    format: '40 και 50 cm × ελεύθερα μήκη, πάχος 1,8 cm', jointMinMm: 6, jointMaxMm: 7.5,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 9 kg/m², αρμόστοκος 1,5 kg/m² για αρμό 6–7,5 mm.',
    lines: laying(9, 1.5), components: [],
  },
  {
    name: 'Saint Geory — φυσική πέτρα 40/50 × ελεύθερα μήκη', kind: 'STONE', mtrl: 660,
    format: '40 και 50 cm × ελεύθερα μήκη, πάχος 1,8 cm', jointMinMm: 6, jointMaxMm: 7.5,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 4, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 9, αρμόστοκος 1,5 kg/m². Θέλει και προστασία — 5,5 €/m² υλικά ανά χέρι συν 4 €/m² εργασία, που μπαίνουν εδώ ως εργατικά. Δέθηκε με το «ΦΥΣΙΚΗ ΠΕΤΡΑ ST. GEORGE» του μητρώου.',
    lines: laying(9, 1.5), components: [],
  },
  {
    name: 'Monastero 60×90 — πέτρινο δάπεδο', kind: 'STONE', mtrl: null,
    format: '60×90 cm, πάχος 2 cm', jointMinMm: 6, jointMaxMm: 7.5,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 9, αρμόστοκος 1,1 kg/m². Το μητρώο έχει Monastero 40×90 και 40×ελεύθερο, όχι 60×90 — διαλέξτε κύριο υλικό.',
    lines: laying(9, 1.1), components: [],
  },
  {
    name: 'Monastero opus — πέτρινο δάπεδο σε πλέξη', kind: 'STONE', mtrl: null,
    format: 'opus: 40×60 / 40×40 / 40×20 cm, πάχος 2 cm', jointMinMm: 6, jointMaxMm: 7.5,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 9, αρμόστοκος 1,6 kg/m² — η πλέξη έχει περισσότερο αρμό ανά m² από το 60×90.',
    lines: laying(9, 1.6), components: [],
  },
  {
    name: 'Cardo 100×60 — πέτρινο δάπεδο', kind: 'STONE', mtrl: 235,
    format: '100×60 cm, πάχος 2 cm', jointMinMm: 7, jointMaxMm: 10,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: 16, packLabel: 'κιβώτιο 16 m²', packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 9, αρμόστοκος 1,0 kg/m². Έρχεται σε κιβώτια των 16 m² — η παραγγελία στρογγυλοποιείται σε ακέραια κιβώτια.',
    lines: laying(9, 1.0), components: [],
  },
  {
    name: 'Cardo opus — πέτρινο δάπεδο σε πλέξη', kind: 'STONE', mtrl: 558,
    format: 'opus: 40×60 / 40×40 / 40×20 / 20×20 cm, πάχος 2 cm', jointMinMm: 7.5, jointMaxMm: 8,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 9, αρμόστοκος 1,6 kg/m². Δέθηκε με το «CARDO σε βυζαντινή πλέξη» του μητρώου — επιβεβαιώστε ότι είναι το ίδιο.',
    lines: laying(9, 1.6), components: [],
  },
  {
    name: 'Old wood — φυσική πέτρα 40/50 × ελεύθερα μήκη', kind: 'STONE', mtrl: null,
    format: '40 και 50 cm × ελεύθερα μήκη, πάχος 1,8 cm', jointMinMm: 6, jointMaxMm: 7.5,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 9, αρμόστοκος 1,5 kg/m². Το είδος λείπει από το μητρώο.',
    lines: laying(9, 1.5), components: [],
  },
  // ── Κεραμικό (cotto) ─────────────────────────────────────────────────────
  {
    name: 'Cotto χειροποίητο 15×30', kind: 'TILE', mtrl: 725,
    format: '15×30 cm, πάχος 2,5 cm', jointMinMm: 7, jointMaxMm: 7,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 10, αρμόστοκος 3,0 kg/m². Το πλάτος αρμού δεν γράφεται στο χαρτί — τα 3,0 kg/m² αντιστοιχούν σε ~7 mm. Θέλει και προστασία (Fila W68, 7–8 m²/λίτρο ανά χέρι), που λείπει από το μητρώο.',
    lines: laying(10, 3.0), components: [],
  },
  {
    name: 'Cotto χειροποίητο 12,5×25', kind: 'TILE', mtrl: null,
    format: '12,5×25 cm, πάχος 2,5 cm', jointMinMm: 6.5, jointMaxMm: 6.5,
    materialPrice: 0, wastePct: 10, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Συνταγή του πελάτη: κόλλα 10, αρμόστοκος 3,3 kg/m² (~6,5 mm αρμός). Το είδος λείπει από το μητρώο.',
    lines: laying(10, 3.3), components: [],
  },
  // ── Τσιμεντοκονία και σοβάδες (κλειστά σετ) ──────────────────────────────
  {
    name: 'Τσιμεντοκονία Microdur — σετ 40 m²', kind: 'CEMENT_MORTAR', mtrl: null,
    format: null, jointMinMm: null, jointMaxMm: null,
    materialPrice: 0, wastePct: 0, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Κλειστό σετ του πελάτη για 40 m²: 1 Primer 100, 2 Base, 2 Medium, 1 Hydroprimer, 1 AquaMAX. Η ελάχιστη επιφάνεια είναι 40 m² — τα σετ δεν σπάνε.',
    lines: [
      set(PRIMER100, 1, 40, 'PRIMER', 'δοχείο 5 L'),
      set(BASE, 2, 40, 'OTHER', 'σακί 20 kg'),
      set(MEDIUM, 2, 40, 'OTHER', 'σακί 20 kg'),
      set(HYDROPRIMER, 1, 40, 'PRIMER', 'δοχείο 5 L'),
      set(AQUAMAX, 1, 40, 'SEALER', 'kit 5+1 L'),
    ],
    components: [],
  },
  {
    name: 'Τσιμεντοκονία Microdur Antislip — σετ 40 m²', kind: 'CEMENT_MORTAR', mtrl: null,
    format: null, jointMinMm: null, jointMaxMm: null,
    materialPrice: 0, wastePct: 0, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Το αντιολισθητικό σετ του πελάτη για 40 m²: 4 Base αντί για 2 Base + 2 Medium — χονδρόκοκκο, χωρίς φίνα στρώση.',
    lines: [
      set(PRIMER100, 1, 40, 'PRIMER', 'δοχείο 5 L'),
      set(BASE, 4, 40, 'OTHER', 'σακί 20 kg'),
      set(HYDROPRIMER, 1, 40, 'PRIMER', 'δοχείο 5 L'),
      set(AQUAMAX, 1, 40, 'SEALER', 'kit 5+1 L'),
    ],
    components: [],
  },
  {
    name: 'Intonachino a calce — σετ 150 m²', kind: 'CEMENT_MORTAR', mtrl: null,
    format: null, jointMinMm: null, jointMaxMm: null,
    materialPrice: 0, wastePct: 0, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Κλειστό σετ του πελάτη για 150 m²: 15 σακιά A calce των 20 kg = 300 kg (2,0 kg/m²) και 1 Isoquartz. Στο χαρτί το Isoquartz είναι 15 kg — το μητρώο έχει μόνο δοχείο 5 L.',
    lines: [
      // Το INT.A.CALCE μετριέται σε ΚΙΛΑ: 15 σακιά × 20 kg = 300 kg ανά σετ.
      set(INT_CALCE, 300, 150, 'OTHER', 'σακί 20 kg', 'Χειρόγραφο: 15 σακιά των 20 kg ανά 150 m². Το είδος μετριέται σε κιλά.'),
      set(ISOQUARTZ, 1, 150, 'PRIMER', 'δοχείο 5 L'),
    ],
    components: [],
  },
  {
    name: 'Argila — σετ 150 m²', kind: 'CEMENT_MORTAR', mtrl: null,
    format: null, jointMinMm: null, jointMaxMm: null,
    materialPrice: 0, wastePct: 0, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Κλειστό σετ του πελάτη για 150 m²: 15 σακιά Fine των 25 kg (2,5 kg/m²) και 10 Isoquartz των 15 kg. Το μητρώο έχει «ΕΠΙΧΡΙΣΜΑ ΑΡΓΙΛΟΥ 20 kg» και Isoquartz σε δοχείο 5 L — επιβεβαιώστε τις συσκευασίες.',
    lines: [
      set(ARGILA, 15, 150, 'OTHER', 'σακί 20 kg', 'Χειρόγραφο: 15 σακιά Fine των 25 kg ανά 150 m².'),
      set(ISOQUARTZ, 10, 150, 'PRIMER', 'δοχείο 5 L', 'Χειρόγραφο: 10 Isoquartz των 15 kg ανά 150 m².'),
    ],
    components: [],
  },
  {
    name: 'Pittura alla calce — σετ 100 m²', kind: 'CEMENT_MORTAR', mtrl: null,
    format: null, jointMinMm: null, jointMaxMm: null,
    materialPrice: 0, wastePct: 0, laborCostPerSqm: 0, laborMtrl: null, sqmPerPack: null, packLabel: null, packBreaks: false, offerDetail: true, marginPct: 0,
    description: 'Κλειστό σετ του πελάτη για 100 m²: 1 Pittura alla calce 20 kg (0,2 kg/m²) και 2 Isoquartz για αστάρι.',
    lines: [
      set(PITTURA, 1, 100, 'OTHER', 'σακί 20 kg'),
      set(ISOQUARTZ, 2, 100, 'PRIMER', 'δοχείο 5 L'),
    ],
    components: [],
  },
];

/**
 * Οι τιμές δεν γράφονται στο χέρι: έρχονται από την ΤΕΛΕΥΤΑΙΑ ΑΓΟΡΑ κάθε είδους, όπως κάνει και η
 * φόρμα. Όπου δεν υπάρχει αγορά, η τιμή μένει 0 και ο χρήστης τη συμπληρώνει.
 */
async function withLastPurchasePrices(recipes: RecipeInput[]): Promise<{ priced: RecipeInput[]; report: string[] }> {
  const mtrls = [...new Set(recipes.flatMap((r) => [...(r.mtrl ? [r.mtrl] : []), ...r.lines.map((l) => l.mtrl)]))];
  const lp = await lastPurchasePrices(mtrls);
  const report: string[] = [];
  const seen = new Set<number>();
  const price = (mtrl: number) => {
    const l = lp.get(mtrl);
    if (l && !seen.has(mtrl)) { seen.add(mtrl); report.push(`  ${String(mtrl).padEnd(4)} ${l.unitCost.toFixed(4)} € · ${l.fincode} · ${l.date}`); }
    else if (!l && !seen.has(mtrl)) { seen.add(mtrl); report.push(`  ${String(mtrl).padEnd(4)} — καμία αγορά, τιμή 0`); }
    return l ? Math.round(l.unitCost * 1e4) / 1e4 : 0;
  };
  const priced = recipes.map((r) => ({
    ...r,
    materialPrice: r.materialPrice || (r.mtrl ? price(r.mtrl) : 0),
    lines: r.lines.map((l) => ({ ...l, unitPrice: l.unitPrice || price(l.mtrl) })),
  }));
  return { priced, report };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const old = await prisma.installRecipe.findMany({
    select: { id: true, name: true, kind: true, _count: { select: { usedIn: true } } },
    orderBy: { name: 'asc' },
  });
  const budgetLines = await prisma.projectBudgetLine.count({ where: { notes: { contains: 'Συνταγή' } } });

  console.log(`Υπάρχουσες συνταγές: ${old.length}`);
  for (const r of old) console.log(`  − [${r.kind}] ${r.name}${r._count.usedIn ? ` (σε χρήση ως στάδιο σε ${r._count.usedIn})` : ''}`);
  console.log(`Γραμμές προϋπολογισμού από συνταγή (δεν θίγονται): ${budgetLines}`);
  const { priced, report } = await withLastPurchasePrices(RECIPES);
  console.log('\nΤιμές από την τελευταία αγορά:');
  for (const line of report) console.log(line);

  console.log(`\nΝέες συνταγές του πελάτη: ${priced.length}`);
  for (const r of priced) console.log(`  + [${r.kind}] ${r.name} — ${r.lines.length} υλικά${r.mtrl ? '' : ' (γενική: λείπει το κύριο υλικό)'}`);

  if (!apply) {
    console.log('\nΔοκιμή μόνο. Ξανατρέξτε με --apply για να γραφτούν.');
    return;
  }

  for (const r of old) await deleteRecipe(r.id);
  console.log(`\nΔιαγράφηκαν ${old.length} συνταγές.`);
  for (const r of priced) {
    const created = await createRecipe(r, null);
    console.log(`  ✓ ${created.name} (${created.id})`);
  }
  console.log(`Γράφτηκαν ${priced.length} συνταγές.`);
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
