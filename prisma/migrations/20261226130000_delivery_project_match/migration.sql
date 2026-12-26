-- Αντιστοίχιση δελτίου αποστολής με έργο, μόνο στην εφαρμογή (το SoftOne δεν αλλάζει).
CREATE TABLE IF NOT EXISTS "DeliveryProjectMatch" (
    "findoc" INTEGER NOT NULL,
    "prjc" INTEGER NOT NULL,
    "note" TEXT,
    "userId" TEXT,
    "userEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryProjectMatch_pkey" PRIMARY KEY ("findoc")
);

CREATE INDEX IF NOT EXISTS "DeliveryProjectMatch_prjc_idx" ON "DeliveryProjectMatch"("prjc");
