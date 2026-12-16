-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "assetId" TEXT;

-- CreateIndex
CREATE INDEX "Expense_assetId_idx" ON "Expense"("assetId");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

