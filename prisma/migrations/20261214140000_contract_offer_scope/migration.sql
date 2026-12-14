-- Τι περιλαμβάνει η προσφορά (σενάρια 1-4): MATERIAL | MATERIAL_PLUS | FULL | NO_ACCESSORIES.
-- Οι υπάρχουσες προσφορές είναι πλήρεις, ώστε να μην αλλάξει καμία τιμή αναδρομικά.
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "offerScope" TEXT NOT NULL DEFAULT 'FULL';
