-- Προγραμματισμένες εργασίες: πότε τρέχει η καθεμιά και τι έγινε.
CREATE TABLE IF NOT EXISTS "ScheduledTask" (
  "key"       TEXT NOT NULL,
  "enabled"   BOOLEAN NOT NULL DEFAULT true,
  "everyMin"  INTEGER,
  "dailyAt"   TEXT,
  "lastRunAt" TIMESTAMP(3),
  "lastOkAt"  TIMESTAMP(3),
  "lastMs"    INTEGER,
  "lastError" TEXT,
  CONSTRAINT "ScheduledTask_pkey" PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS "ScheduledTaskRun" (
  "id"        TEXT NOT NULL,
  "key"       TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ms"        INTEGER NOT NULL DEFAULT 0,
  "ok"        BOOLEAN NOT NULL DEFAULT false,
  "message"   TEXT,
  "trigger"   TEXT NOT NULL,
  CONSTRAINT "ScheduledTaskRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ScheduledTaskRun_key_startedAt_idx" ON "ScheduledTaskRun"("key", "startedAt");

ALTER TABLE "ScheduledTaskRun" DROP CONSTRAINT IF EXISTS "ScheduledTaskRun_key_fkey";
ALTER TABLE "ScheduledTaskRun" ADD CONSTRAINT "ScheduledTaskRun_key_fkey"
  FOREIGN KEY ("key") REFERENCES "ScheduledTask"("key") ON DELETE CASCADE ON UPDATE CASCADE;
