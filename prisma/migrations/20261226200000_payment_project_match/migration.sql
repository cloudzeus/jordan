CREATE TABLE IF NOT EXISTS "PaymentProjectMatch" (
  "findoc" INTEGER NOT NULL,
  "trdr" INTEGER NOT NULL,
  "prjc" INTEGER NOT NULL,
  "note" TEXT,
  "userId" TEXT,
  "userEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentProjectMatch_pkey" PRIMARY KEY ("findoc")
);
CREATE INDEX IF NOT EXISTS "PaymentProjectMatch_trdr_idx" ON "PaymentProjectMatch"("trdr");
CREATE INDEX IF NOT EXISTS "PaymentProjectMatch_prjc_idx" ON "PaymentProjectMatch"("prjc");
