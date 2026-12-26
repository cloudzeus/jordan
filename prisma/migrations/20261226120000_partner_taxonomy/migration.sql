-- Κατηγορίες συνεργατών και κατάλογος εργασιών: λίστες που κρατά ο χρήστης, όχι enum.
CREATE TABLE IF NOT EXISTS "PartnerCategory" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PartnerCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PartnerCategory_name_key" ON "PartnerCategory"("name");
CREATE INDEX IF NOT EXISTS "PartnerCategory_isActive_sortOrder_idx" ON "PartnerCategory"("isActive", "sortOrder");

CREATE TABLE IF NOT EXISTS "WorkType" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkType_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WorkType_name_key" ON "WorkType"("name");
CREATE INDEX IF NOT EXISTS "WorkType_isActive_sortOrder_idx" ON "WorkType"("isActive", "sortOrder");

CREATE TABLE IF NOT EXISTS "PartnerWork" (
  "partnerId" TEXT NOT NULL,
  "workId" TEXT NOT NULL,
  CONSTRAINT "PartnerWork_pkey" PRIMARY KEY ("partnerId", "workId")
);
CREATE INDEX IF NOT EXISTS "PartnerWork_workId_idx" ON "PartnerWork"("workId");

ALTER TABLE "Partner" ADD COLUMN IF NOT EXISTS "categoryId" TEXT;

DO $$ BEGIN
  ALTER TABLE "Partner" ADD CONSTRAINT "Partner_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "PartnerCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "PartnerWork" ADD CONSTRAINT "PartnerWork_partnerId_fkey"
    FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "PartnerWork" ADD CONSTRAINT "PartnerWork_workId_fkey"
    FOREIGN KEY ("workId") REFERENCES "WorkType"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Αρχικές τιμές: όσες είπε ο ιδιοκτήτης, συν οι προφανείς. Ο χρήστης προσθέτει κι άλλες από την οθόνη.
INSERT INTO "PartnerCategory" ("id", "name", "color", "sortOrder", "updatedAt") VALUES
  ('pcat_architect',  'Αρχιτεκτονικό γραφείο', '#2F7FBF', 10, CURRENT_TIMESTAMP),
  ('pcat_study',      'Μελετητικό γραφείο',    '#3B82F6', 20, CURRENT_TIMESTAMP),
  ('pcat_builder',    'Κατασκευαστής',         '#8A6D1F', 30, CURRENT_TIMESTAMP),
  ('pcat_techfirm',   'Τεχνική εταιρία',       '#0E7490', 40, CURRENT_TIMESTAMP),
  ('pcat_crew',       'Συνεργείο',             '#2A7F7F', 50, CURRENT_TIMESTAMP),
  ('pcat_materials',  'Υλικά οικοδομών',       '#B45309', 60, CURRENT_TIMESTAMP),
  ('pcat_transport',  'Μεταφορική',            '#6B4EA8', 70, CURRENT_TIMESTAMP),
  ('pcat_service',    'Υπηρεσίες υποστήριξης', '#64748B', 80, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "WorkType" ("id", "name", "sortOrder", "updatedAt") VALUES
  ('wt_demolition', 'Καθαιρέσεις',                 10, CURRENT_TIMESTAMP),
  ('wt_screed',     'Τσιμεντοκονία / υπόστρωμα',   20, CURRENT_TIMESTAMP),
  ('wt_waterproof', 'Στεγάνωση',                   30, CURRENT_TIMESTAMP),
  ('wt_tiles',      'Τοποθέτηση πλακιδίων',        40, CURRENT_TIMESTAMP),
  ('wt_stone',      'Τοποθέτηση πέτρας',           50, CURRENT_TIMESTAMP),
  ('wt_marble',     'Μάρμαρα',                     60, CURRENT_TIMESTAMP),
  ('wt_floor',      'Τοποθέτηση δαπέδου',          70, CURRENT_TIMESTAMP),
  ('wt_plaster',    'Σοβάδες / γυψοσανίδα',        80, CURRENT_TIMESTAMP),
  ('wt_paint',      'Ελαιοχρωματισμοί',            90, CURRENT_TIMESTAMP),
  ('wt_electrical', 'Ηλεκτρολογικά',              100, CURRENT_TIMESTAMP),
  ('wt_plumbing',   'Υδραυλικά',                  110, CURRENT_TIMESTAMP),
  ('wt_carpentry',  'Ξυλουργικά / έπιπλα',        120, CURRENT_TIMESTAMP),
  ('wt_alu',        'Κουφώματα',                  130, CURRENT_TIMESTAMP),
  ('wt_landscape',  'Διαμόρφωση εξωτερικού χώρου',140, CURRENT_TIMESTAMP),
  ('wt_cleaning',   'Καθαρισμός παράδοσης',       150, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;
