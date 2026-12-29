-- Ανά υλικό: σπάει η συσκευασία ή όχι. Προεπιλογή «δεν σπάει», όπως δούλευε μέχρι τώρα.
ALTER TABLE "InstallRecipe" ADD COLUMN IF NOT EXISTS "packBreaks" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "InstallRecipeLine" ADD COLUMN IF NOT EXISTS "packBreaks" BOOLEAN NOT NULL DEFAULT false;
