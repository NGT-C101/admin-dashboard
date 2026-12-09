-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "verifyToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_verifyToken_key" ON "Transaction"("verifyToken");

