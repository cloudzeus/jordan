-- Συνταγές τοποθέτησης: η ποσότητα γράφεται όπως τη λέει ο πελάτης (ανά m², ανά σετ, ή ως απόδοση
-- m²/μονάδα), με χέρια και συσκευασίες· η συνταγή κρατά φορμά, πλάτος αρμού και m² ανά κιβώτιο.
DO $$ BEGIN
  CREATE TYPE "RecipeQtyBasis" AS ENUM ('PER_SQM', 'PER_SET', 'YIELD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "InstallRecipe"
  ADD COLUMN IF NOT EXISTS "format" TEXT,
  ADD COLUMN IF NOT EXISTS "jointMinMm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "jointMaxMm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "sqmPerPack" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "packLabel" TEXT;

ALTER TABLE "InstallRecipeLine"
  ADD COLUMN IF NOT EXISTS "qty" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "basis" "RecipeQtyBasis" NOT NULL DEFAULT 'PER_SQM',
  ADD COLUMN IF NOT EXISTS "setSqm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "coats" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "packSize" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "packLabel" TEXT;

-- Ό,τι υπάρχει ήδη γράφτηκε ως «ποσότητα ανά m²» με ένα χέρι.
UPDATE "InstallRecipeLine" SET "qty" = "qtyPerSqm" WHERE "qty" = 0;
