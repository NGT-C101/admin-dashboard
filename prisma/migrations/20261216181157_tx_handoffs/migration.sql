-- CreateEnum
CREATE TYPE "HandoffKind" AS ENUM ('TRANSFER', 'REQUEST');

-- CreateEnum
CREATE TYPE "HandoffStatus" AS ENUM ('OPEN', 'DONE', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "ServiceType" ADD COLUMN     "handoffTemplates" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "handoffId" TEXT;

-- AlterTable
ALTER TABLE "OrgSection" ADD COLUMN     "handoffDays" INTEGER;

-- CreateTable
CREATE TABLE "TxHandoff" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "transactionId" TEXT NOT NULL,
    "kind" "HandoffKind" NOT NULL,
    "sectionId" TEXT NOT NULL,
    "unitId" TEXT,
    "assigneeId" TEXT,
    "task" TEXT,
    "dueDate" DATE,
    "status" "HandoffStatus" NOT NULL DEFAULT 'OPEN',
    "result" TEXT,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "claimedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TxHandoff_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TxHandoff_number_key" ON "TxHandoff"("number");

-- CreateIndex
CREATE INDEX "TxHandoff_transactionId_idx" ON "TxHandoff"("transactionId");

-- CreateIndex
CREATE INDEX "TxHandoff_sectionId_status_idx" ON "TxHandoff"("sectionId", "status");

-- CreateIndex
CREATE INDEX "TxHandoff_assigneeId_status_idx" ON "TxHandoff"("assigneeId", "status");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_handoffId_fkey" FOREIGN KEY ("handoffId") REFERENCES "TxHandoff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandoff" ADD CONSTRAINT "TxHandoff_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandoff" ADD CONSTRAINT "TxHandoff_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "OrgSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandoff" ADD CONSTRAINT "TxHandoff_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandoff" ADD CONSTRAINT "TxHandoff_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandoff" ADD CONSTRAINT "TxHandoff_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandoff" ADD CONSTRAINT "TxHandoff_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

