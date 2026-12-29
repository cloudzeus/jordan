-- Περιθώριο κέρδους ανά συνταγή: τιμή πώλησης = κόστος × (1 + marginPct/100).
ALTER TABLE "InstallRecipe" ADD COLUMN IF NOT EXISTS "marginPct" DOUBLE PRECISION NOT NULL DEFAULT 0;
