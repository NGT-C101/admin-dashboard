-- AlterTable
ALTER TABLE "User" ADD COLUMN     "txBackupId" TEXT;

-- CreateTable
CREATE TABLE "TxHandover" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "leaveId" TEXT NOT NULL,
    "returnUntil" DATE NOT NULL,
    "returnedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxHandover_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxHandover_transactionId_idx" ON "TxHandover"("transactionId");

-- CreateIndex
CREATE INDEX "TxHandover_returnedAt_idx" ON "TxHandover"("returnedAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_txBackupId_fkey" FOREIGN KEY ("txBackupId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandover" ADD CONSTRAINT "TxHandover_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandover" ADD CONSTRAINT "TxHandover_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxHandover" ADD CONSTRAINT "TxHandover_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

