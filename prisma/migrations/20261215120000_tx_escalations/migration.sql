-- CreateEnum
CREATE TYPE "EscalationKind" AS ENUM ('DUE', 'STAGE');

-- CreateTable
CREATE TABLE "TxEscalation" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "kind" "EscalationKind" NOT NULL,
    "level" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "notified" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxEscalation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxEscalation_transactionId_createdAt_idx" ON "TxEscalation"("transactionId", "createdAt");

-- AddForeignKey
ALTER TABLE "TxEscalation" ADD CONSTRAINT "TxEscalation_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

