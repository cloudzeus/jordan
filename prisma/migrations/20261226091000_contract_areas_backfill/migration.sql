-- Μετάβαση: κάθε υπάρχουσα γραμμή αποκτά χώρο και εργασία, ώστε η νέα οθόνη να μη βρει ορφανά.
-- Ομαδοποίηση: ανά roomId της κάτοψης· τα ψευδο-κλειδιά δικτύου («net:…») σε δικό τους χώρο·
-- οι γραμμές χωρίς χώρο σε έναν «Γενικά». Ιδιοπαθές: τρέχει μόνο για γραμμές χωρίς taskId.

WITH grp AS (
  SELECT DISTINCT
    l."contractId",
    CASE
      WHEN l."roomId" IS NULL THEN '__general__'
      WHEN l."roomId" LIKE 'net:%' THEN '__network__'
      ELSE l."roomId"
    END AS gkey
  FROM "ContractLine" l
  WHERE l."taskId" IS NULL
)
INSERT INTO "ContractArea" ("id", "contractId", "name", "kind", "floorM2", "wallsM2", "roomId", "sortOrder")
SELECT
  'ca_' || md5(g."contractId" || ':' || g.gkey),
  g."contractId",
  -- Ο χώρος της κάτοψης μένει ΑΝΩΝΥΜΟΣ: το όνομα, το είδος και τα τετραγωνικά του τα συμπληρώνει
  -- το άνοιγμα της κάτοψης (contract-editor applyPlan). Ένα ψεύτικο «Χώρος κάτοψης» θα κολλούσε.
  CASE g.gkey WHEN '__general__' THEN 'Γενικά' WHEN '__network__' THEN 'Δίκτυα' ELSE '' END,
  'INDOOR'::"AreaKind",
  0, 0,
  CASE WHEN g.gkey IN ('__general__', '__network__') THEN NULL ELSE g.gkey END,
  0
FROM grp g
ON CONFLICT ("id") DO NOTHING;

-- Μία εργασία ανά χώρο που μόλις φτιάχτηκε· εκεί κρεμιούνται οι γραμμές του. `customerVisible`
-- false: η εργασία υπάρχει για να μη μείνουν ορφανές οι γραμμές, όχι για να μπει στο
-- χρονοδιάγραμμα που βλέπει ο πελάτης — το υπάρχον χρονοδιάγραμμα της σύμβασης μένει όπως ήταν.
INSERT INTO "ContractTask" ("id", "contractId", "name", "areaId", "durationValue", "durationUnit", "sortOrder", "customerVisible")
SELECT 'ct_' || md5(a."id"), a."contractId", 'Εργασίες', a."id", 1, 'DAYS', 0, false
FROM "ContractArea" a
WHERE NOT EXISTS (SELECT 1 FROM "ContractTask" t WHERE t."areaId" = a."id")
ON CONFLICT ("id") DO NOTHING;

UPDATE "ContractLine" l
SET "taskId" = t."id"
FROM "ContractArea" a
JOIN "ContractTask" t ON t."areaId" = a."id"
WHERE l."taskId" IS NULL
  AND a."contractId" = l."contractId"
  AND a."id" = 'ca_' || md5(l."contractId" || ':' || CASE
        WHEN l."roomId" IS NULL THEN '__general__'
        WHEN l."roomId" LIKE 'net:%' THEN '__network__'
        ELSE l."roomId"
      END);
