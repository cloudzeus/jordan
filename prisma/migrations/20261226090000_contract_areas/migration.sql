-- Χώροι εφαρμογής και εργασίες: η προσφορά σπάει σε υπο-έργα χωρίς να απαιτείται κάτοψη.

-- Νέα enums
DO $$ BEGIN CREATE TYPE "AreaKind" AS ENUM ('OUTDOOR', 'INDOOR', 'WET'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "RecipeLineRole" AS ENUM ('ADHESIVE', 'GROUT', 'PRIMER', 'SEALER', 'WATERPROOFING', 'REINFORCEMENT', 'PROFILE', 'OTHER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "NormSource" AS ENUM ('RECIPE', 'DATASHEET', 'OWNER', 'HISTORY'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Το μωσαϊκό λείπει από τα είδη υλικού (core business)
ALTER TYPE "RecipeMaterialKind" ADD VALUE IF NOT EXISTS 'MOSAIC';

-- Χώρος εφαρμογής
CREATE TABLE IF NOT EXISTS "ContractArea" (
  "id"         TEXT NOT NULL,
  "contractId" TEXT NOT NULL,
  "name"       TEXT NOT NULL,
  "kind"       "AreaKind" NOT NULL DEFAULT 'INDOOR',
  "floorM2"    DOUBLE PRECISION NOT NULL DEFAULT 0,
  "wallsM2"    DOUBLE PRECISION NOT NULL DEFAULT 0,
  "roomId"     TEXT,
  "sortOrder"  INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ContractArea_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ContractArea_contractId_sortOrder_idx" ON "ContractArea"("contractId", "sortOrder");
DO $$ BEGIN
  ALTER TABLE "ContractArea" ADD CONSTRAINT "ContractArea_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Η εργασία αποκτά χώρο, συνεργείο, υλικό, παραδοτέα, καιρό και επιθυμητό διάστημα
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "areaId" TEXT;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "partyId" TEXT;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "crewFee" DOUBLE PRECISION;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "mtrl" INTEGER;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "mtrlCode" TEXT;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "mtrlName" TEXT;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "mtrlUnit" TEXT;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "recipeId" TEXT;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "deliverables" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "weatherDependent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "wantedFrom" DATE;
ALTER TABLE "ContractTask" ADD COLUMN IF NOT EXISTS "wantedTo" DATE;
CREATE INDEX IF NOT EXISTS "ContractTask_areaId_idx" ON "ContractTask"("areaId");
CREATE INDEX IF NOT EXISTS "ContractTask_partyId_idx" ON "ContractTask"("partyId");
DO $$ BEGIN
  ALTER TABLE "ContractTask" ADD CONSTRAINT "ContractTask_areaId_fkey"
    FOREIGN KEY ("areaId") REFERENCES "ContractArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ContractTask" ADD CONSTRAINT "ContractTask_partyId_fkey"
    FOREIGN KEY ("partyId") REFERENCES "ContractParty"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Η γραμμή κρέμεται από την εργασία
ALTER TABLE "ContractLine" ADD COLUMN IF NOT EXISTS "taskId" TEXT;
CREATE INDEX IF NOT EXISTS "ContractLine_taskId_idx" ON "ContractLine"("taskId");
DO $$ BEGIN
  ALTER TABLE "ContractLine" ADD CONSTRAINT "ContractLine_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "ContractTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Το αίτημα αφορά μία εργασία
ALTER TABLE "Rfp" ADD COLUMN IF NOT EXISTS "taskId" TEXT;
CREATE INDEX IF NOT EXISTS "Rfp_taskId_idx" ON "Rfp"("taskId");
DO $$ BEGIN
  ALTER TABLE "Rfp" ADD CONSTRAINT "Rfp_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "ContractTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Η γραμμή συνταγής ξέρει τι είναι
ALTER TABLE "InstallRecipeLine" ADD COLUMN IF NOT EXISTS "role" "RecipeLineRole" NOT NULL DEFAULT 'OTHER';

-- Πρότυπα κατανάλωσης ανά τετραγωνικό
CREATE TABLE IF NOT EXISTS "MaterialNorm" (
  "id"          TEXT NOT NULL,
  "mtrl"        INTEGER,
  "kind"        "RecipeMaterialKind",
  "role"        "RecipeLineRole" NOT NULL,
  "minPerSqm"   DOUBLE PRECISION,
  "maxPerSqm"   DOUBLE PRECISION,
  "unit"        TEXT,
  "source"      "NormSource" NOT NULL,
  "sourceUrl"   TEXT,
  "sourceQuote" TEXT,
  "note"        TEXT,
  "createdById" TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MaterialNorm_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MaterialNorm_mtrl_idx" ON "MaterialNorm"("mtrl");
CREATE INDEX IF NOT EXISTS "MaterialNorm_kind_role_idx" ON "MaterialNorm"("kind", "role");
