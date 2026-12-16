-- AlterTable
ALTER TABLE "Letter" ADD COLUMN     "transactionId" TEXT;

-- CreateIndex
CREATE INDEX "Letter_transactionId_idx" ON "Letter"("transactionId");

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

