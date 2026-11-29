-- CreateEnum
CREATE TYPE "ExternalStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TxEventType" ADD VALUE 'SHARE';
ALTER TYPE "TxEventType" ADD VALUE 'EXTERNAL';
ALTER TYPE "TxEventType" ADD VALUE 'RATING';

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "eventId" TEXT;

-- CreateTable
CREATE TABLE "TxParticipant" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxRating" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ratedById" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TxRating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxExternal" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "contact" TEXT,
    "task" TEXT NOT NULL,
    "cost" DECIMAL(12,2),
    "dueDate" DATE,
    "status" "ExternalStatus" NOT NULL DEFAULT 'OPEN',
    "result" TEXT,
    "createdById" TEXT NOT NULL,
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxExternal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxParticipant_userId_idx" ON "TxParticipant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TxParticipant_transactionId_userId_key" ON "TxParticipant"("transactionId", "userId");

-- CreateIndex
CREATE INDEX "TxRating_userId_idx" ON "TxRating"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TxRating_transactionId_userId_key" ON "TxRating"("transactionId", "userId");

-- CreateIndex
CREATE INDEX "TxExternal_transactionId_idx" ON "TxExternal"("transactionId");

-- CreateIndex
CREATE INDEX "TxExternal_status_idx" ON "TxExternal"("status");

-- CreateIndex
CREATE INDEX "Document_eventId_idx" ON "Document"("eventId");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "TransactionEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxParticipant" ADD CONSTRAINT "TxParticipant_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxParticipant" ADD CONSTRAINT "TxParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxParticipant" ADD CONSTRAINT "TxParticipant_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRating" ADD CONSTRAINT "TxRating_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRating" ADD CONSTRAINT "TxRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRating" ADD CONSTRAINT "TxRating_ratedById_fkey" FOREIGN KEY ("ratedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxExternal" ADD CONSTRAINT "TxExternal_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxExternal" ADD CONSTRAINT "TxExternal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxExternal" ADD CONSTRAINT "TxExternal_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

