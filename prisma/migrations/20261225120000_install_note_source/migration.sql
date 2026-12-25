-- Οδηγίες εγκατάστασης από επίσημο manual: πηγή και αυτούσιο απόσπασμα ανά σημείωση.
ALTER TABLE "ItemInstallNote" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "ItemInstallNote" ADD COLUMN IF NOT EXISTS "sourceTitle" TEXT;
ALTER TABLE "ItemInstallNote" ADD COLUMN IF NOT EXISTS "sourceQuote" TEXT;
