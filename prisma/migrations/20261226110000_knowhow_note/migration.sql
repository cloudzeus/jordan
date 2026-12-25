-- Τεχνογνωσία: τι ξέρουμε για ένα υλικό/χώρο και από πού το μάθαμε.
DO $$ BEGIN
  CREATE TYPE "KnowhowKind" AS ENUM ('DATASHEET', 'OWNER', 'FIELD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "KnowhowNote" (
  "id"           TEXT NOT NULL,
  "kind"         "KnowhowKind" NOT NULL DEFAULT 'OWNER',
  "title"        TEXT NOT NULL,
  "body"         TEXT NOT NULL,
  "materialKind" "RecipeMaterialKind",
  "areaKind"     "AreaKind",
  "tags"         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "sourceUrl"    TEXT,
  "sourceTitle"  TEXT,
  "mtrl"         INTEGER,
  "contractId"   TEXT,
  "taskId"       TEXT,
  "createdById"  TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KnowhowNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "KnowhowNote_materialKind_areaKind_idx" ON "KnowhowNote" ("materialKind", "areaKind");
CREATE INDEX IF NOT EXISTS "KnowhowNote_createdAt_idx" ON "KnowhowNote" ("createdAt");
