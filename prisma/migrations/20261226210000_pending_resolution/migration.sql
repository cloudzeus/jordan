DO $$ BEGIN
  CREATE TYPE "PendingResolutionKind" AS ENUM ('IN_CONTRACT', 'WRITE_OFF', 'IGNORE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "PendingResolution" (
  "mtrl" INTEGER NOT NULL,
  "prjc" INTEGER NOT NULL,
  "kind" "PendingResolutionKind" NOT NULL,
  "note" TEXT,
  "userId" TEXT,
  "userEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PendingResolution_pkey" PRIMARY KEY ("mtrl", "prjc")
);
CREATE INDEX IF NOT EXISTS "PendingResolution_prjc_idx" ON "PendingResolution"("prjc");
