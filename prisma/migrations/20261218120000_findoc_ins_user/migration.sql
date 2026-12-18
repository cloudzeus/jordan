-- Ποιος καταχώρησε / άλλαξε το παραστατικό στο SoftOne (FINDOC.INSUSER / UPDUSER).
ALTER TABLE "SoftoneFindoc" ADD COLUMN IF NOT EXISTS "insUser" INTEGER;
ALTER TABLE "SoftoneFindoc" ADD COLUMN IF NOT EXISTS "updUser" INTEGER;
CREATE INDEX IF NOT EXISTS "SoftoneFindoc_insUser_idx" ON "SoftoneFindoc"("insUser");
