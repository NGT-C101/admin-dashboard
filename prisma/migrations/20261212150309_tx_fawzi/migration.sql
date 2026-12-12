
-- CreateTable
CREATE TABLE "TxAiLog" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxAiLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxAiLog_userId_createdAt_idx" ON "TxAiLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "TxAiLog_transactionId_idx" ON "TxAiLog"("transactionId");

-- AddForeignKey
ALTER TABLE "TxAiLog" ADD CONSTRAINT "TxAiLog_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxAiLog" ADD CONSTRAINT "TxAiLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

