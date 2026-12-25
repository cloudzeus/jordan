-- Έγγραφο ανάθεσης ανά εργασία: το συνεργείο παίρνει μόνο τη δική του δουλειά.
ALTER TABLE "ContractDocument" ADD COLUMN IF NOT EXISTS "taskId" TEXT;
DO $$ BEGIN
  ALTER TABLE "ContractDocument" ADD CONSTRAINT "ContractDocument_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "ContractTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DROP INDEX IF EXISTS "ContractDocument_contractId_audience_partyId_idx";
CREATE INDEX IF NOT EXISTS "ContractDocument_contractId_audience_partyId_taskId_idx"
  ON "ContractDocument" ("contractId", "audience", "partyId", "taskId");
