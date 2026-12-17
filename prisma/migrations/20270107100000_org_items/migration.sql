-- CreateEnum
CREATE TYPE "OrgItemType" AS ENUM ('LICENSE', 'CERTIFICATE', 'SUBSCRIPTION', 'DOMAIN', 'INSURANCE', 'CONTRACT', 'OTHER');

-- CreateEnum
CREATE TYPE "OrgItemStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "orgItemId" TEXT;

-- CreateTable
CREATE TABLE "OrgItem" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "type" "OrgItemType" NOT NULL,
    "title" TEXT NOT NULL,
    "provider" TEXT,
    "reference" TEXT,
    "website" TEXT,
    "startDate" DATE,
    "expiryDate" DATE,
    "cost" DECIMAL(12,2),
    "everyMonths" INTEGER,
    "autoRenew" BOOLEAN NOT NULL DEFAULT false,
    "seats" INTEGER,
    "seatsUsed" INTEGER,
    "remindDays" INTEGER NOT NULL DEFAULT 30,
    "ownerId" TEXT,
    "status" "OrgItemStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgItemRenewal" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "prevExpiry" DATE,
    "newExpiry" DATE NOT NULL,
    "cost" DECIMAL(12,2),
    "expenseId" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgItemRenewal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgItem_number_key" ON "OrgItem"("number");

-- CreateIndex
CREATE INDEX "OrgItem_status_expiryDate_idx" ON "OrgItem"("status", "expiryDate");

-- CreateIndex
CREATE INDEX "OrgItem_ownerId_idx" ON "OrgItem"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "OrgItemRenewal_expenseId_key" ON "OrgItemRenewal"("expenseId");

-- CreateIndex
CREATE INDEX "OrgItemRenewal_itemId_idx" ON "OrgItemRenewal"("itemId");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_orgItemId_fkey" FOREIGN KEY ("orgItemId") REFERENCES "OrgItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgItem" ADD CONSTRAINT "OrgItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgItem" ADD CONSTRAINT "OrgItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgItemRenewal" ADD CONSTRAINT "OrgItemRenewal_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "OrgItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgItemRenewal" ADD CONSTRAINT "OrgItemRenewal_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgItemRenewal" ADD CONSTRAINT "OrgItemRenewal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

