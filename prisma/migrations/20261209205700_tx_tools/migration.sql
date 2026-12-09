-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "TxTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "serviceTypeId" TEXT,
    "priority" "TxPriority" NOT NULL DEFAULT 'NORMAL',
    "fee" DECIMAL(12,2),
    "govFees" DECIMAL(12,2),
    "confidential" BOOLEAN NOT NULL DEFAULT false,
    "steps" TEXT[],
    "assigneeId" TEXT,
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TxTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxSavedFilter" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxSavedFilter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxApproval" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "amount" DECIMAL(12,2),
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "clientName" TEXT,
    "clientNote" TEXT,
    "ip" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxTimeLog" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER,
    "startedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxTimeLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TxSavedFilter_userId_idx" ON "TxSavedFilter"("userId");

-- CreateIndex
CREATE INDEX "TxApproval_transactionId_idx" ON "TxApproval"("transactionId");

-- CreateIndex
CREATE INDEX "TxTimeLog_transactionId_idx" ON "TxTimeLog"("transactionId");

-- CreateIndex
CREATE INDEX "TxTimeLog_userId_idx" ON "TxTimeLog"("userId");

-- AddForeignKey
ALTER TABLE "TxTemplate" ADD CONSTRAINT "TxTemplate_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxTemplate" ADD CONSTRAINT "TxTemplate_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxTemplate" ADD CONSTRAINT "TxTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxSavedFilter" ADD CONSTRAINT "TxSavedFilter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxApproval" ADD CONSTRAINT "TxApproval_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxApproval" ADD CONSTRAINT "TxApproval_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxTimeLog" ADD CONSTRAINT "TxTimeLog_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxTimeLog" ADD CONSTRAINT "TxTimeLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

