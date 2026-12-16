-- ترقيم المعاملات السنوي: NGT2026-00001 (يُخزَّن 202600001 = السنة × 100000 + التسلسل)
ALTER TABLE "Transaction" ADD COLUMN "legacyNumber" INTEGER,
ALTER COLUMN "number" DROP DEFAULT;

CREATE TABLE "TxCounter" (
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TxCounter_pkey" PRIMARY KEY ("year")
);

-- حفظ الرقم القديم للبحث، ثم إعادة ترقيم المعاملات الحالية حسب سنة الإنشاء (توقيت الرياض) وبترتيبها القديم
UPDATE "Transaction" SET "legacyNumber" = "number" WHERE "number" < 100000;

WITH r AS (
  SELECT "id",
         EXTRACT(YEAR FROM ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Riyadh'))::int AS y,
         ROW_NUMBER() OVER (PARTITION BY EXTRACT(YEAR FROM ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Riyadh')) ORDER BY "number") AS seq
  FROM "Transaction" WHERE "number" < 100000
)
UPDATE "Transaction" t SET "number" = r.y * 100000 + r.seq FROM r WHERE t."id" = r."id";

INSERT INTO "TxCounter" ("year", "last")
SELECT "number" / 100000, MAX("number" % 100000) FROM "Transaction" WHERE "number" >= 100000 GROUP BY "number" / 100000
ON CONFLICT ("year") DO UPDATE SET "last" = GREATEST("TxCounter"."last", EXCLUDED."last");
