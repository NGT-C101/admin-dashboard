-- CreateEnum
CREATE TYPE "GovNoteKind" AS ENUM ('REJECTED', 'INCOMPLETE', 'NOTE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TxEventType" ADD VALUE 'WAITING';
ALTER TYPE "TxEventType" ADD VALUE 'GOV_NOTE';

-- AlterTable
ALTER TABLE "ServiceType" ADD COLUMN     "slaDays" INTEGER,
ADD COLUMN     "steps" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Stage" ADD COLUMN     "maxDays" INTEGER,
ADD COLUMN     "requireOutput" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "requirePlatformRef" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "pausedDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stageChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "waitingReason" TEXT,
ADD COLUMN     "waitingSince" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TxStep" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3),
    "doneById" TEXT,

    CONSTRAINT "TxStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxGovNote" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "kind" "GovNoteKind" NOT NULL DEFAULT 'REJECTED',
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxGovNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxStep_transactionId_idx" ON "TxStep"("transactionId");

-- CreateIndex
CREATE INDEX "TxGovNote_transactionId_idx" ON "TxGovNote"("transactionId");

-- AddForeignKey
ALTER TABLE "TxStep" ADD CONSTRAINT "TxStep_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxStep" ADD CONSTRAINT "TxStep_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxGovNote" ADD CONSTRAINT "TxGovNote_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxGovNote" ADD CONSTRAINT "TxGovNote_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- دخول المرحلة الحالية = آخر تغيير مرحلة مسجّل (أو تاريخ الإنشاء)
UPDATE "Transaction" t SET "stageChangedAt" = COALESCE(
  (SELECT max(e."createdAt") FROM "TransactionEvent" e WHERE e."transactionId" = t.id AND e."stageId" = t."stageId"), t."createdAt");
