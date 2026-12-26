CREATE TABLE IF NOT EXISTS "ItemSameAs" (
  "mtrl" INTEGER NOT NULL,
  "groupKey" TEXT NOT NULL,
  "code" TEXT,
  "userId" TEXT,
  "userEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ItemSameAs_pkey" PRIMARY KEY ("mtrl")
);
CREATE INDEX IF NOT EXISTS "ItemSameAs_groupKey_idx" ON "ItemSameAs"("groupKey");
