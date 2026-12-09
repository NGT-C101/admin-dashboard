-- CreateEnum
CREATE TYPE "GovPayer" AS ENUM ('OFFICE', 'CLIENT');

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "paymentId" TEXT;

-- AlterTable
ALTER TABLE "Stage" ADD COLUMN     "clientNote" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "recurringId" TEXT;

-- CreateTable
CREATE TABLE "TxPayment" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "sadadNo" TEXT,
    "paidAt" DATE NOT NULL,
    "payer" "GovPayer" NOT NULL DEFAULT 'OFFICE',
    "reimbursedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxRecurring" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "companyId" TEXT NOT NULL,
    "serviceTypeId" TEXT,
    "everyMonths" INTEGER NOT NULL DEFAULT 1,
    "dayOfMonth" INTEGER NOT NULL DEFAULT 1,
    "nextRunAt" DATE NOT NULL,
    "assigneeId" TEXT,
    "priority" "TxPriority" NOT NULL DEFAULT 'NORMAL',
    "fee" DECIMAL(12,2),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxRecurring_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxPayment_transactionId_idx" ON "TxPayment"("transactionId");

-- CreateIndex
CREATE INDEX "TxRecurring_companyId_idx" ON "TxRecurring"("companyId");

-- CreateIndex
CREATE INDEX "Document_paymentId_idx" ON "Document"("paymentId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "TxRecurring"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "TxPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxPayment" ADD CONSTRAINT "TxPayment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxPayment" ADD CONSTRAINT "TxPayment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRecurring" ADD CONSTRAINT "TxRecurring_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRecurring" ADD CONSTRAINT "TxRecurring_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRecurring" ADD CONSTRAINT "TxRecurring_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRecurring" ADD CONSTRAINT "TxRecurring_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

