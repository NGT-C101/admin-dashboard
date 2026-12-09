-- AlterTable
ALTER TABLE "Stage" ADD COLUMN     "requireReview" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TransactionEvent" ADD COLUMN     "byClient" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TxReview" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "note" TEXT,
    "reviewerId" TEXT,
    "approved" BOOLEAN,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxChange" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxReview_transactionId_idx" ON "TxReview"("transactionId");

-- CreateIndex
CREATE INDEX "TxChange_transactionId_idx" ON "TxChange"("transactionId");

-- AddForeignKey
ALTER TABLE "TxReview" ADD CONSTRAINT "TxReview_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxReview" ADD CONSTRAINT "TxReview_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxReview" ADD CONSTRAINT "TxReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxChange" ADD CONSTRAINT "TxChange_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxChange" ADD CONSTRAINT "TxChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

