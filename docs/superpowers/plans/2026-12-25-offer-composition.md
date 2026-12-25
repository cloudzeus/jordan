# Σύνταξη προσφοράς — πλάνο υλοποίησης

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Η προσφορά χωρίζεται σε χώρους εφαρμογής και εργασίες χωρίς να απαιτείται κάτοψη, και κάθε εργασία κουβαλά υλικά, συνεργείο, χρόνο και παραδοτέα για όλους τους αποδέκτες.

**Architecture:** Το υπάρχον `ContractTask` γίνεται η «εργασία» (κρατά ήδη περιγραφή, φωτογραφίες, διάρκεια, εξαρτήσεις, σειρά, γέφυρα προς το έργο) και αποκτά χώρο, συνεργείο, υλικό, παραδοτέα και καιρό· νέος μικρός `ContractArea` δίνει χώρους χωρίς κάτοψη. Οι γραμμές και τα αιτήματα στρέφονται στην εργασία. Όλη η κρίσιμη λογική μπαίνει σε καθαρά `*-core.ts` με tests· οι οθόνες ελέγχονται ζωντανά.

**Tech Stack:** Next.js 16.5, Prisma 7 / PostgreSQL, Tailwind 4, shadcn/ui, vitest (`lib/**/*.test.ts`), OpenRouter + Exa.

**Spec:** [docs/superpowers/specs/2026-12-25-offer-composition-design.md](../specs/2026-12-25-offer-composition-design.md)

## Global Constraints

- Πριν από κάθε push: `npx tsc --noEmit`, `npm test`, `npm run lint` με **0 errors**, `npm audit` χωρίς νέα high/critical. Commit και push απευθείας στο `master`.
- Διαχείριση: ρίζα 89.29%, σώμα `--fs-13` (11,61px), ετικέτες `--fs-12`, μία γραμμή ανά στοιχείο, σταδιακή αποκάλυψη.
- **Ένας** κάθετος scroller ανά οθόνη· εξαίρεση μόνο τα modals.
- Tailwind 4: `text-(length:--fs-12)`, `shadow-xs`, `outline-hidden`, `rounded-xs`, `ring-3`.
- Enum κωδικοί λατινικοί, ελληνικές ετικέτες σε `LABEL` map.
- Τα ποσά στα PDF έρχονται πάντα από τη βάση, ποτέ από το AI.
- Οι χρηματικές τιμές στρογγυλοποιούνται με το υπάρχον `round2`, τα m² δεν στρογγυλοποιούνται.
- Migration: `ADD COLUMN IF NOT EXISTS`, όνομα μετά το `20261225120000_install_note_source`.
- Νέο αρχείο με λογική ⇒ test δίπλα του κάτω από `lib/`. Το vitest βλέπει μόνο `lib/**/*.test.ts`.

## Review Focus

1. **Προσφορά χωρίς κανέναν χώρο** — ο χρήστης προσθέτει γραμμές χωρίς να φτιάξει χώρο. Δεν πρέπει να εμποδίζεται ούτε να σκάει· οι γραμμές ανήκουν σε σιωπηρή εργασία «Λοιπά». *(Task 3)*
2. **Υπάρχουσα προσφορά με κάτοψη και απαντημένες επιλογές Α/Β** — η μετάβαση αλλάζει κλειδιά `room:<roomId>` → `area:<id>`. Καμία επιλογή πελάτη δεν χάνεται, καμία γραμμή δεν γίνεται ξαφνικά ανενεργή. *(Task 2)*
3. **Χώρος χωρίς τετραγωνικά** — ο έλεγχος κατανάλωσης ανά m² δεν διαιρεί με το μηδέν· σιωπά. *(Task 5)*
4. **Κύκλος εξαρτήσεων** (Α μετά Β, Β μετά Α) — το χρονοδιάγραμμα δεν κολλά σε ατέρμονο βρόχο και το λέει στον χρήστη. *(Task 4)*
5. **Σβήσιμο εργασίας με σταλμένο αίτημα ή με γραμμές** — το αίτημα ακυρώνεται, οι γραμμές δεν μένουν ορφανές. *(Task 8)*

## File Structure

| Αρχείο | Ευθύνη |
|---|---|
| `prisma/schema.prisma` + migration | χώροι, πεδία εργασίας, ρόλοι συνταγής, πρότυπα κατανάλωσης |
| `lib/contracts/areas-core.ts` (νέο) | καθαρή λογική χώρων/εργασιών: μετάβαση, κλειδιά επιλογών, σύνολα |
| `lib/contracts/core.ts` | `areas` στο `contractInput` |
| `lib/contracts/service.ts` | σειρά εγγραφής χώροι → εργασίες → γραμμές, καθρεφτισμός ανάθεσης στις γραμμές |
| `lib/install-recipes-core.ts` | ρόλοι, απαιτούμενοι ρόλοι ανά είδος |
| `lib/contracts/checks-core.ts` (νέο) | τι λείπει, τι περισσεύει |
| `lib/contracts/norms.ts` (νέο) | ανάγνωση/γραφή προτύπων κατανάλωσης |
| `lib/contracts/work-research.ts` (νέο) | αναζήτηση σε επίσημες πηγές ανά εργασία |
| `app/admin/projects/contracts/editor/areas-section.tsx` (νέο) | βήμα 2 |
| `app/admin/projects/contracts/editor/work-panel.tsx` (νέο) | μια εργασία: υλικά, ταυτότητα, έλεγχοι |
| `app/admin/projects/contracts/contract-editor.tsx` | τα πέντε βήματα |
| `lib/contracts/documents.ts` | έγγραφα ανά χώρο/εργασία |
| `app/dashboard/customer/contracts/[id]/` | ίδια δομή στην πύλη |

---

### Task 1: Σχήμα και migration

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261226090000_contract_areas/migration.sql`

**Interfaces:**
- Produces: `ContractArea { id, contractId, name, kind: AreaKind, floorM2: Float, wallsM2: Float, roomId: String?, sortOrder: Int }`; `ContractTask` + `areaId: String?`, `partyId: String?`, `crewFee: Float?`, `mtrl/mtrlCode/mtrlName/mtrlUnit: `(υλικό), `recipeId: String?`, `deliverables: String[]`, `weatherDependent: Boolean @default(false)`, `wantedFrom/wantedTo: DateTime? @db.Date`; `ContractLine.taskId: String?`; `Rfp.taskId: String?`; `InstallRecipeLine.role: RecipeLineRole @default(OTHER)`; `RecipeMaterialKind += MOSAIC`; `MaterialNorm { id, mtrl: Int?, kind: RecipeMaterialKind?, role: RecipeLineRole, minPerSqm: Float?, maxPerSqm: Float?, unit: String?, source: NormSource, sourceUrl: String?, sourceQuote: String?, note: String?, createdById, createdAt, updatedAt }`
- Enums: `AreaKind = OUTDOOR | INDOOR | WET`, `RecipeLineRole = ADHESIVE | GROUT | PRIMER | SEALER | WATERPROOFING | REINFORCEMENT | PROFILE | OTHER`, `NormSource = RECIPE | DATASHEET | OWNER | HISTORY`

- [ ] **Step 1: Γράψε τα μοντέλα και τα enums στο `prisma/schema.prisma`**

Σχόλια στα ελληνικά όπως στο υπόλοιπο σχήμα. Δείκτες: `ContractArea @@index([contractId, sortOrder])`, `ContractTask @@index([areaId])`, `ContractLine @@index([taskId])`, `MaterialNorm @@index([mtrl])` και `@@index([kind, role])`.

- [ ] **Step 2: Γράψε το migration SQL με `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`**

Τα νέα enum values με `ALTER TYPE … ADD VALUE IF NOT EXISTS`.

- [ ] **Step 3: Εφάρμοσε και παρήγαγε τον client**

Run: `npx prisma migrate deploy && npx prisma generate`
Expected: εφαρμόστηκε, χωρίς σφάλμα.

- [ ] **Step 4: Επιβεβαίωσε ότι το σχήμα ταιριάζει με τη βάση**

Run: `npx prisma migrate status`
Expected: «Database schema is up to date».

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "προσφορές: χώροι εφαρμογής, εργασίες με υλικό και ρόλοι συνταγής στο σχήμα"
```

---

### Task 2: Μετάβαση υπαρχόντων δεδομένων

**Files:**
- Create: `lib/contracts/areas-core.ts`, `lib/contracts/__tests__/areas-core.test.ts`
- Create: `prisma/migrations/20261226091000_contract_areas_backfill/migration.sql`

**Interfaces:**
- Consumes: τα μοντέλα του Task 1.
- Produces: `isNetworkKey(roomId: string): boolean`; `planAreaMigration(input: { lines: { id: string; roomId: string | null }[]; rooms: { id: string; name: string; floorM2: number; wallsM2: number }[]; optionChoices: Record<string, string> }): { areas: { key: string; name: string; kind: AreaKind; floorM2: number; wallsM2: number; roomId: string | null }[]; lineArea: Record<string, string>; optionChoices: Record<string, string> }`

- [ ] **Step 1: Γράψε τα failing tests**

```ts
it('φτιάχνει έναν χώρο ανά roomId των γραμμών, με τα τετραγωνικά της κάτοψης', …)
it('βγάζει τα ψευδο-κλειδιά δικτύου σε ξεχωριστό χώρο «Δίκτυα»', …)   // roomId 'net:xyz'
it('βάζει τις γραμμές χωρίς χώρο σε έναν χώρο «Γενικά»', …)
it('μεταφέρει τις επιλογές Α/Β από room:<roomId> σε area:<key> χωρίς απώλεια', () => {
  const r = planAreaMigration({ …, optionChoices: { 'room:r1': 'B' } });
  expect(r.optionChoices).toEqual({ 'area:r1': 'B' });
});
it('αφήνει άθικτα τα κλειδιά επιλογών που δεν είναι χώροι', …)        // 'line:k' μένει
```

- [ ] **Step 2: Τρέξε τα tests**

Run: `npx vitest run lib/contracts/__tests__/areas-core.test.ts`
Expected: FAIL — `planAreaMigration is not a function`

- [ ] **Step 3: Υλοποίησε τις δύο συναρτήσεις στο `lib/contracts/areas-core.ts`**

Το `isNetworkKey` αναπαράγει τον κανόνα του `lib/floorplan/network.ts` (πρόθεμα `net:`). Το είδος χώρου μαντεύεται από το όνομα (μπάνιο/πισίνα ⇒ `WET`, αυλή/βεράντα/εξωτερικ ⇒ `OUTDOOR`, αλλιώς `INDOOR`) και διορθώνεται από τον χρήστη.

- [ ] **Step 4: Τρέξε τα tests**

Run: `npx vitest run lib/contracts/__tests__/areas-core.test.ts`
Expected: PASS

- [ ] **Step 5: Γράψε το SQL backfill**

Μία εργασία «Εργασίες» ανά χώρο, `ContractLine.taskId` σε αυτήν, `Contract.optionChoices` ενημερωμένο. Ιδιοπαθές (`IF NOT EXISTS` / `WHERE taskId IS NULL`).

- [ ] **Step 6: Εφάρμοσε και επιβεβαίωσε στη βάση**

Run: `npx prisma migrate deploy`, μετά query που μετρά γραμμές με `taskId IS NULL`
Expected: 0 γραμμές χωρίς εργασία, και οι 2 υπάρχουσες προσφορές έχουν χώρους.

- [ ] **Step 7: Commit**

```bash
git add lib/contracts/areas-core.ts lib/contracts/__tests__/areas-core.test.ts prisma/migrations
git commit -m "προσφορές: μετάβαση υπαρχόντων γραμμών σε χώρους και εργασίες"
```

---

### Task 3: Αποθήκευση — σειρά και καθρεφτισμός

**Files:**
- Modify: `lib/contracts/core.ts`, `lib/contracts/service.ts`
- Modify: `lib/contracts/__tests__/contracts.test.ts`

**Interfaces:**
- Consumes: `planAreaMigration` (Task 2) μόνο για τύπους.
- Produces: `contractInput.areas?: { key: string; name: string; kind: AreaKind; floorM2: number; wallsM2: number; roomId: string | null; sortOrder: number }[]` (max 100, `.optional()` = καμία αλλαγή, όπως το `tasks`)· `planTaskInput` + `areaKey`, `partyKey`, `crewFee`, υλικό, `recipeId`, `deliverables`, `weatherDependent`, `wantedFrom`, `wantedTo`· `lineInput.taskKey`.

- [ ] **Step 1: Γράψε τα failing tests**

```ts
it('δέχεται προσφορά χωρίς χώρους — οι γραμμές πάνε σε σιωπηρή εργασία «Λοιπά»', …)
it('το areas: undefined δεν αγγίζει τους υπάρχοντες χώρους', …)
it('η ανάθεση συνεργείου στην εργασία γράφεται σε όλες τις γραμμές της', …)
it('παλιό snapshot χωρίς areas κάνει ακόμη parse', …)
```

- [ ] **Step 2: Τρέξε τα tests**

Run: `npx vitest run lib/contracts/__tests__/contracts.test.ts`
Expected: FAIL

- [ ] **Step 3: Πρόσθεσε τα σχήματα στο `lib/contracts/core.ts`**

- [ ] **Step 4: Άλλαξε τη σειρά εγγραφής στο `saveChildren` του `lib/contracts/service.ts`**

Χώροι → εργασίες → γραμμές, με χάρτη `key→id` όπως ήδη γίνεται με τα `partyKey`. Πριν τη γραφή των γραμμών, κάθε γραμμή παίρνει `partyId`/`crewFee` από την εργασία της. Το `saveRoomMaterials` συνεχίζει να καθρεφτίζει στην κάτοψη **όταν υπάρχει** `floorPlanId`.

- [ ] **Step 5: Τρέξε τα tests**

Run: `npx vitest run lib/contracts/__tests__/`
Expected: PASS, καμία παλιά δοκιμή σπασμένη.

- [ ] **Step 6: Commit**

```bash
git add lib/contracts/core.ts lib/contracts/service.ts lib/contracts/__tests__/contracts.test.ts
git commit -m "προσφορές: αποθήκευση χώρων και εργασιών με σωστή σειρά"
```

---

### Task 4: Χρονοδιάγραμμα από τις εργασίες

**Files:**
- Modify: `lib/contracts/areas-core.ts`, `lib/contracts/__tests__/areas-core.test.ts`

**Interfaces:**
- Produces: `orderWorks(works: { id: string; areaId: string | null; dependsOn: string[]; durationValue: number; durationUnit: string; weatherDependent: boolean }[]): { order: string[]; cycle: string[] | null }`

- [ ] **Step 1: Γράψε τα failing tests**

```ts
it('βάζει τις εργασίες σε σειρά που σέβεται τις εξαρτήσεις', …)
it('εντοπίζει κύκλο και τον επιστρέφει αντί να κολλήσει', () => {
  const r = orderWorks([{ id: 'a', dependsOn: ['b'], … }, { id: 'b', dependsOn: ['a'], … }]);
  expect(r.cycle).toEqual(expect.arrayContaining(['a', 'b']));
});
it('αγνοεί εξάρτηση σε εργασία που δεν υπάρχει πια', …)
```

- [ ] **Step 2: Τρέξε τα tests** — Expected: FAIL

- [ ] **Step 3: Υλοποίησε το `orderWorks` (τοπολογική ταξινόμηση με ανίχνευση κύκλου)**

- [ ] **Step 4: Τρέξε τα tests** — Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/contracts/areas-core.ts lib/contracts/__tests__/areas-core.test.ts
git commit -m "προσφορές: σειρά εργασιών με ανίχνευση κύκλου"
```

---

### Task 5: Έλεγχοι πληρότητας και υπερβολής

**Files:**
- Modify: `lib/install-recipes-core.ts`
- Create: `lib/contracts/checks-core.ts`, `lib/contracts/checks-core.test.ts`

**Interfaces:**
- Produces στο `install-recipes-core`: `RECIPE_LINE_ROLES`, `ROLE_LABEL: Record<RecipeLineRole, string>`, `REQUIRED_ROLES: Record<RecipeMaterialKind, RecipeLineRole[]>` με τις τιμές του spec (πέτρα: primer, adhesive, grout, sealer· πλακάκι: adhesive, grout· τσιμεντοκονία: primer, sealer· μωσαϊκό = πέτρα), και `requiredRoles(kind, areaKind, scope)` που προσθέτει `WATERPROOFING` σε `WET`/`OUTDOOR` και αφαιρεί τα βοηθητικά όταν `scopeInclude(scope).accessories === false`.
- Produces στο `checks-core`: `type WorkCheck = { level: 'MISSING' | 'HIGH' | 'LOW'; role: RecipeLineRole; text: string; source?: string }`; `checkWork(input: { kind, areaKind, scope, floorM2, wallsM2, lines: { role; qty; unit }[], norms: { role; minPerSqm; maxPerSqm; unit; source; sourceQuote }[] }): WorkCheck[]`

- [ ] **Step 1: Γράψε τα failing tests**

```ts
it('λέει ότι λείπει η κόλλα σε τοποθέτηση πέτρας', …)
it('δεν γκρινιάζει για βοηθητικά όταν το σενάριο είναι μόνο υλικά', …)   // scope MATERIAL
it('ζητά στεγάνωση σε υγρό χώρο, όχι σε εσωτερικό', …)
it('βρίσκει υπερβολή όταν η κατανάλωση ξεπερνά το μέγιστο του προτύπου', () => {
  const r = checkWork({ …, floorM2: 10, lines: [{ role: 'ADHESIVE', qty: 60, unit: 'Κιλά' }], norms: [{ role: 'ADHESIVE', minPerSqm: 4, maxPerSqm: 5, unit: 'Κιλά', source: 'DATASHEET', sourceQuote: '4-5 kg/m²' }] });
  expect(r).toContainEqual(expect.objectContaining({ level: 'HIGH', role: 'ADHESIVE' }));
});
it('σιωπά όταν ο χώρος δεν έχει τετραγωνικά', …)        // floorM2 0 και wallsM2 0 ⇒ []
it('αγνοεί πρότυπο με άλλη μονάδα από τη γραμμή', …)
```

- [ ] **Step 2: Τρέξε τα tests** — Expected: FAIL

- [ ] **Step 3: Υλοποίησε τους ρόλους και το `checkWork`**

Η επιφάνεια αναφοράς είναι `floorM2 + wallsM2`· όταν είναι 0, καμία σύγκριση. Το κείμενο της ειδοποίησης λέει τι βρέθηκε, τι λέει το πρότυπο και από πού.

- [ ] **Step 4: Τρέξε τα tests** — Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/install-recipes-core.ts lib/contracts/checks-core.ts lib/contracts/checks-core.test.ts
git commit -m "προσφορές: έλεγχος τι λείπει και τι περισσεύει σε μια τοποθέτηση"
```

---

### Task 6: Πρότυπα κατανάλωσης

**Files:**
- Create: `lib/contracts/norms.ts`, `app/api/admin/contracts/norms/route.ts`
- Modify: `app/admin/product-data/` (οθόνη συνταγών: ρόλος ανά γραμμή)

**Interfaces:**
- Consumes: `RecipeLineRole` (Task 5).
- Produces: `normsFor(mtrls: number[], kind: RecipeMaterialKind): Promise<MaterialNormDTO[]>`· `upsertNorm(input, userId)` με `requirePermission('projects.manage')`· σπορά από τις συνταγές: `seedNormsFromRecipes(): Promise<number>` (για κάθε `InstallRecipeLine` με ρόλο, πρότυπο `source: RECIPE` με ±25%).

- [ ] **Step 1: Γράψε το failing test για τη σπορά** — `lib/contracts/norms-core.test.ts`, καθαρή `normFromRecipeLine(line): { minPerSqm, maxPerSqm }`.

- [ ] **Step 2: Τρέξε** — Expected: FAIL

- [ ] **Step 3: Υλοποίησε `normFromRecipeLine`, `normsFor`, `upsertNorm`, `seedNormsFromRecipes`**

- [ ] **Step 4: Τρέξε τα tests και σπείρε τη βάση** — Expected: PASS· η σπορά γράφει πρότυπα για τις 12 υπάρχουσες γραμμές συνταγών.

- [ ] **Step 5: Πρόσθεσε τον επιλογέα ρόλου στη φόρμα γραμμής συνταγής** και όρισε ρόλο στις 12 υπάρχουσες γραμμές.

- [ ] **Step 6: Commit**

```bash
git add lib/contracts/norms.ts lib/contracts/norms-core.test.ts app/api/admin/contracts/norms app/admin/product-data
git commit -m "προσφορές: πρότυπα κατανάλωσης ανά τετραγωνικό, με πηγή"
```

---

### Task 7: Αναζήτηση σε επίσημες πηγές ανά εργασία

**Files:**
- Create: `lib/contracts/work-research.ts`, `app/api/admin/contracts/[id]/works/[taskId]/research/route.ts`

**Interfaces:**
- Consumes: `groundedFindings` και το πρότυπο prompt του `lib/install-guide/manual-core.ts` / `manual-search.ts`.
- Produces: `researchWork(work: { name: string; materials: { code: string | null; name: string }[]; areaKind: AreaKind }, query: string | null, userId: string): Promise<{ findings: ManualFinding[]; sources: Source[] }>`

- [ ] **Step 1: Γράψε το failing test** — `lib/contracts/work-research.test.ts`: ότι το ερώτημα που στέλνεται περιέχει τα ονόματα υλικών και το είδος χώρου, και ότι ευρήματα χωρίς πηγή από την αναζήτηση κόβονται (μέσω `groundedFindings`).

- [ ] **Step 2: Τρέξε** — Expected: FAIL

- [ ] **Step 3: Υλοποίησε το `researchWork` επαναχρησιμοποιώντας τον μηχανισμό των ειδών**

Ίδια φίλτρα πηγών (κατασκευαστής, τεχνικό φυλλάδιο, πρότυπα — όχι φόρουμ, καταστήματα), ίδιο `temperature: 0`, operation `contract.work-research`, μία δεύτερη στενότερη προσπάθεια όταν η πρώτη γυρίσει κενή.

- [ ] **Step 4: Τρέξε τα tests** — Expected: PASS

- [ ] **Step 5: Γράψε τη route με `requirePermission('projects.manage')` και audit**

- [ ] **Step 6: Commit**

```bash
git add lib/contracts/work-research.ts lib/contracts/work-research.test.ts "app/api/admin/contracts"
git commit -m "προσφορές: αναζήτηση επίσημων οδηγιών ανά εργασία"
```

---

### Task 8: Βήμα 2 — χώροι και εργασίες

**Files:**
- Create: `app/admin/projects/contracts/editor/areas-section.tsx`
- Modify: `app/admin/projects/contracts/contract-editor.tsx`

**Interfaces:**
- Consumes: `contractInput.areas` (Task 3), `orderWorks` (Task 4).
- Produces: `<AreasSection areas works onAdd onRemove onImportPlan readOnly />`

- [ ] **Step 1: Φτιάξε το `AreasSection`**

Κάρτα ανά χώρο: όνομα, είδος, δάπεδο/τοίχοι σε m², σύνολο· μέσα, μία γραμμή ανά εργασία με όνομα, συνεργείο, ποσό, κουμπί «Άνοιγμα». Χώρος με μία εργασία εμφανίζεται ως μία κάρτα. Ενέργειες: «+ Χώρος», «+ Εργασία», «Από κάτοψη…». Το σβήσιμο εργασίας με σταλμένο αίτημα ζητά επιβεβαίωση και ακυρώνει το αίτημα· οι γραμμές της περνούν στη σιωπηρή «Λοιπά» του χώρου.

- [ ] **Step 2: Αντικατάστησε το βήμα «Χώροι & υλικά» με αυτό στο `contract-editor.tsx`**

Το `RoomsSection` μένει μόνο ως εισαγωγή από κάτοψη.

- [ ] **Step 3: Έλεγξε ζωντανά**

Άνοιξε `/admin/projects/contracts/<id>`, φτιάξε χώρο χωρίς κάτοψη, πρόσθεσε δύο εργασίες, αποθήκευσε, ξαναφόρτωσε.
Expected: οι χώροι και οι εργασίες επιβιώνουν· καμία διπλή μπάρα κύλισης.

- [ ] **Step 4: Commit**

---

### Task 9: Βήμα 3 — υλικά, ταυτότητα και έλεγχοι της εργασίας

**Files:**
- Create: `app/admin/projects/contracts/editor/work-panel.tsx`
- Modify: `app/admin/projects/contracts/contract-editor.tsx`

**Interfaces:**
- Consumes: `checkWork` (Task 5), `normsFor` (Task 6), `researchWork` (Task 7).

- [ ] **Step 1: Φτιάξε το `WorkPanel`** — αριστερά οι γραμμές με «Από συνταγή», «Από το μητρώο», «Ελεύθερη γραμμή»· δεξιά περιγραφή, παραδοτέα, φωτογραφίες, συνεργείο και αμοιβή· από κάτω οι ειδοποιήσεις των ελέγχων και το κουμπί αναζήτησης.
- [ ] **Step 1β: Επίβλεψη στο πλήρες σενάριο** — σε `offerScope: FULL`, η εργασία δέχεται γραμμή υπηρεσίας «Επίβλεψη» από το μητρώο· το σενάριο `FULL` στο `SCOPE_META` το αναφέρει στο κείμενό του, ώστε να βγαίνει και στο χαρτί του πελάτη.
- [ ] **Step 2: Σύνδεσε το βήμα 3 στο `contract-editor.tsx`**
- [ ] **Step 3: Έλεγξε ζωντανά** — εργασία με πέτρα χωρίς κόλλα δείχνει «λείπει η κόλλα»· διπλάσια ποσότητα κόλλας δείχνει υπερβολή με την πηγή.
- [ ] **Step 4: Commit**

---

### Task 10: Βήμα 1 και βήμα 4

**Files:**
- Modify: `app/admin/projects/contracts/contract-editor.tsx`, `app/admin/projects/contracts/editor/schedule-section.tsx`, `components/admin/project-site-dialog.tsx`

- [ ] **Step 1: Ξαναγράψε το βήμα 1** — πελάτης (με δημιουργία επιτόπου από τον φορολογικό αριθμό μέσω του υπάρχοντος `AadeLookupButton`), τοποθεσία με προτάσεις καθώς πληκτρολογείς και διόρθωση σημείου στον χάρτη, το `summary` με την υπαγόρευσή του, και ο επιλογέας σεναρίου. Τα υπόλοιπα πεδία σε «Περισσότερα».
- [ ] **Step 2: Ξαναγράψε το βήμα 4** — οι εργασίες του `orderWorks` με διάρκεια, εξάρτηση, καιρό, επιθυμητό διάστημα, και από κάτω τα αιτήματα με τις απαντήσεις (`RfpRecipient.amount` / `startDate` / `durationDays`) και κουμπί ανάθεσης.
- [ ] **Step 3: Έλεγξε ζωντανά και τα δύο βήματα**
- [ ] **Step 4: Commit**

---

### Task 11: Αιτήματα ανά εργασία

**Files:**
- Modify: `lib/rfp/core.ts`, `lib/rfp/service.ts`

- [ ] **Step 1: Γράψε το failing test** — `rfpDefaults` με `taskId` φτιάχνει τίτλο και αντικείμενο από την εργασία, και τα specs περιέχουν **μόνο** τις γραμμές της.
- [ ] **Step 2: Τρέξε** — Expected: FAIL
- [ ] **Step 3: Υλοποίησε το φιλτράρισμα ανά `taskId` σε `rfpDefaults` και στην παραγωγή specs**
- [ ] **Step 4: Τρέξε τα tests** — Expected: PASS
- [ ] **Step 5: Commit**

---

### Task 12: Έγγραφα και πύλη πελάτη

**Files:**
- Modify: `lib/contracts/documents.ts`, `lib/contracts/pdf.ts`, `app/dashboard/customer/contracts/[id]/page.tsx`

- [ ] **Step 1: Ομαδοποίησε το έγγραφο πελάτη σε χώρους → εργασίες** με τα παραδοτέα και το χρονοδιάγραμμα· το «τι δεν περιλαμβάνεται» από το υπάρχον `scopeExcluded`.
- [ ] **Step 2: Κάνε το έγγραφο συνεργείου ανά εργασία** (παράμετρος `taskId`), κρατώντας το υπάρχον φιλτράρισμα γραμμών ανά `partyId` που ο Task 3 συνεχίζει να γεμίζει.
- [ ] **Step 3: Πρόσθεσε έγγραφο παραγγελίας προμηθευτή** από το υπάρχον `groupBySupplier`.
- [ ] **Step 4: Ενημέρωσε την πύλη πελάτη** — χώροι από το `ContractArea` αντί της κάτοψης, γραμμές κάτω από την εργασία τους, στόχοι σχολίων `AREA:<id>` και `WORK:<id>` με τα παλιά `ROOM:`/`LINE:` να συνεχίζουν να διαβάζονται.
- [ ] **Step 5: Έλεγξε ζωντανά** — παράγωγε και τα τρία PDF και άνοιξε την πύλη ως πελάτης.
- [ ] **Step 6: Commit**

---

### Task 13: Τεχνογνωσία (RAG) πάνω στην υπάρχουσα μηχανή

**Files:**
- Modify: `prisma/schema.prisma` + migration (`KnowhowNote`, enum `KnowhowKind = DATASHEET | OWNER | FIELD`)
- Create: `lib/contracts/knowhow.ts`, `lib/contracts/knowhow-core.ts`, `lib/contracts/knowhow-core.test.ts`
- Create: `app/api/admin/knowhow/route.ts`
- Modify: `lib/assistant/indexer.ts`, `app/admin/projects/contracts/editor/work-panel.tsx`

**Interfaces:**
- Consumes: `searchKnowledge`, `embedQuery` (`lib/assistant/search.ts`), `KnowledgeDoc` και `EntityFilter` (`lib/assistant/indexer.ts`), `researchWork` (Task 7).
- Produces: `knowhowDoc(n: KnowhowNote): KnowledgeDoc` με `source: 'knowhow'`, `refKey: 'knowhow:<id>'`· `knowhowQuery(work: { name: string; materialKind: RecipeMaterialKind | null; materials: { name: string }[]; areaKind: AreaKind }): string`· `saveKnowhow(input, userId)`· `relevantKnowhow(work, limit = 5)`.

- [ ] **Step 1: Γράψε τα failing tests στο `lib/contracts/knowhow-core.test.ts`**

```ts
it('φτιάχνει ερώτημα από το είδος υλικού, τα υλικά και το είδος χώρου', …)
it('το knowhowDoc βάζει refKey knowhow:<id> και κρατά την πηγή στο meta', …)
it('σημείωση χωρίς σώμα δεν ευρετηριάζεται', …)
```

- [ ] **Step 2: Τρέξε τα tests** — Expected: FAIL

- [ ] **Step 3: Πρόσθεσε τον πίνακα, το enum και το migration** (`ADD COLUMN IF NOT EXISTS`, όνομα μετά το `20261226091000_contract_areas_backfill`), και τρέξε `npx prisma migrate deploy && npx prisma generate`.

- [ ] **Step 4: Υλοποίησε `knowhow-core.ts` και `knowhow.ts`, και πρόσθεσε το `knowhow` στις πηγές του `lib/assistant/indexer.ts`** (νέα περίπτωση στο `EntityFilter`: `{ source: 'knowhow'; id: string }`).

- [ ] **Step 5: Τρέξε τα tests** — Expected: PASS

- [ ] **Step 6: Σύνδεσε τις τρεις πηγές γεμίσματος**

Το κράτημα ευρήματος από την αναζήτηση (Task 7) γράφει σημείωση `DATASHEET` με σύνδεσμο και αυτούσιο απόσπασμα· κουμπί «Κράτα το ως γνώση» στην κάρτα εργασίας γράφει `OWNER`· η `FIELD` μένει εκτός.

- [ ] **Step 7: Πρόσθεσε το πλαίσιο «Τεχνογνωσία» στο `work-panel.tsx`** — τρεις ως πέντε σχετικές σημειώσεις με την πηγή τους και κουμπί να περάσουν στην περιγραφή ή στα παραδοτέα.

- [ ] **Step 8: Έλεγξε ζωντανά** — γράψε μια γνώση, άνοιξε άλλη εργασία με το ίδιο είδος υλικού, δες ότι εμφανίζεται.

- [ ] **Step 9: Commit**

```bash
git add prisma lib/contracts/knowhow-core.ts lib/contracts/knowhow-core.test.ts lib/contracts/knowhow.ts lib/assistant/indexer.ts app/admin/projects/contracts/editor/work-panel.tsx "app/api/admin/knowhow"
git commit -m "προσφορές: τεχνογνωσία με αναζήτηση νοήματος πάνω στην υπάρχουσα μηχανή"
```

---

### Task 14: Υπαγόρευση σε κάθε περιγραφή

**Files:**
- Modify: `app/admin/projects/contracts/editor/work-panel.tsx`, `areas-section.tsx`, `contract-editor.tsx`, `app/admin/projects/contracts/editor/notes.tsx`

- [ ] **Step 1: Βάλε το υπάρχον `MicButton` (`editor/pickers.tsx:140`) σε κάθε πεδίο περιγραφής**

Περιγραφή εργασίας, παραδοτέα, σημειώσεις, περιγραφή χώρου, ειδικοί όροι, μήνυμα αιτήματος, και η γνώση του Task 13. Ίδιο μοτίβο με το `summary` (`contract-editor.tsx:915`): το κείμενο **προστίθεται** σε νέα γραμμή, δεν αντικαθιστά.

- [ ] **Step 2: Έλεγξε ζωντανά σε δύο πεδία** — μίλησε, δες ότι το κείμενο μπαίνει στο σωστό πεδίο και ότι η δεύτερη υπαγόρευση δεν σβήνει την πρώτη.

- [ ] **Step 3: Commit**

---

### Task 15: Wiki και πύλη ποιότητας

**Files:**
- Modify: `docs/wiki/operations/contracts.mdx`, `public/wiki/index.json`

- [ ] **Step 1: Ενημέρωσε τη wiki** — τα πέντε βήματα, οι χώροι και οι εργασίες, οι έλεγχοι, η αναζήτηση, τα τρία έγγραφα· `<Callout type="warning">` ότι οι έλεγχοι είναι προειδοποιήσεις και όχι εμπόδιο.
- [ ] **Step 2: `npm run wiki:index`**
- [ ] **Step 3: Πύλη ποιότητας** — `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm audit`. Expected: 0 errors, όλα τα tests περνούν, καμία νέα high/critical.
- [ ] **Step 4: Σβήσε το `public/mockup-offer-steps.html`**
- [ ] **Step 5: Commit και push στο `master`**
