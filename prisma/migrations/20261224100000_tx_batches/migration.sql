-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "batchId" TEXT;

-- CreateTable
CREATE TABLE "TxBatch" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "serviceTypeId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxBatch_companyId_idx" ON "TxBatch"("companyId");

-- CreateIndex
CREATE INDEX "TxBatch_createdAt_idx" ON "TxBatch"("createdAt");

-- CreateIndex
CREATE INDEX "Transaction_batchId_idx" ON "Transaction"("batchId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "TxBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxBatch" ADD CONSTRAINT "TxBatch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxBatch" ADD CONSTRAINT "TxBatch_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxBatch" ADD CONSTRAINT "TxBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

