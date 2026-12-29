-- Ανά συνταγή: μπαίνει αναλυτικά στην προσφορά ή ως μία γραμμή. Προεπιλογή «αναλυτικά».
ALTER TABLE "InstallRecipe" ADD COLUMN IF NOT EXISTS "offerDetail" BOOLEAN NOT NULL DEFAULT true;
