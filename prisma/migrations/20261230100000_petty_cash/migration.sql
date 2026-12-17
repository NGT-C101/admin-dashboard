-- CreateEnum
CREATE TYPE "PettyMoveKind" AS ENUM ('FUND', 'RETURN');

-- CreateEnum
CREATE TYPE "PettySpendStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "JournalSource" ADD VALUE 'PETTY_FUND';

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "pettySpendId" TEXT;

-- CreateTable
CREATE TABLE "PettyFund" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "custodianId" TEXT NOT NULL,
    "limit" DECIMAL(12,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PettyFund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PettyMove" (
    "id" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "kind" "PettyMoveKind" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "date" DATE NOT NULL,
    "method" "PaymentMethod" NOT NULL DEFAULT 'BANK_TRANSFER',
    "reference" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PettyMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PettySpend" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "fundId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "vatAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "supplierVat" TEXT,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "payee" TEXT,
    "status" "PettySpendStatus" NOT NULL DEFAULT 'PENDING',
    "rejectReason" TEXT,
    "expenseId" TEXT,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PettySpend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PettyFund_custodianId_idx" ON "PettyFund"("custodianId");

-- CreateIndex
CREATE INDEX "PettyMove_fundId_date_idx" ON "PettyMove"("fundId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "PettySpend_number_key" ON "PettySpend"("number");

-- CreateIndex
CREATE UNIQUE INDEX "PettySpend_expenseId_key" ON "PettySpend"("expenseId");

-- CreateIndex
CREATE INDEX "PettySpend_fundId_status_idx" ON "PettySpend"("fundId", "status");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_pettySpendId_fkey" FOREIGN KEY ("pettySpendId") REFERENCES "PettySpend"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PettyFund" ADD CONSTRAINT "PettyFund_custodianId_fkey" FOREIGN KEY ("custodianId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PettyMove" ADD CONSTRAINT "PettyMove_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "PettyFund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PettyMove" ADD CONSTRAINT "PettyMove_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PettySpend" ADD CONSTRAINT "PettySpend_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "PettyFund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PettySpend" ADD CONSTRAINT "PettySpend_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PettySpend" ADD CONSTRAINT "PettySpend_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PettySpend" ADD CONSTRAINT "PettySpend_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

