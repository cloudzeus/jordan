CREATE TABLE IF NOT EXISTS "PendingInvoiceSplit" (
  "id" TEXT NOT NULL,
  "mtrl" INTEGER NOT NULL,
  "fromPrjc" INTEGER,
  "trdr" INTEGER NOT NULL,
  "prjc" INTEGER,
  "qty" DOUBLE PRECISION NOT NULL,
  "note" TEXT,
  "userId" TEXT,
  "userEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PendingInvoiceSplit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PendingInvoiceSplit_mtrl_fromPrjc_idx" ON "PendingInvoiceSplit"("mtrl", "fromPrjc");
CREATE INDEX IF NOT EXISTS "PendingInvoiceSplit_trdr_idx" ON "PendingInvoiceSplit"("trdr");
CREATE INDEX IF NOT EXISTS "PendingInvoiceSplit_prjc_idx" ON "PendingInvoiceSplit"("prjc");
