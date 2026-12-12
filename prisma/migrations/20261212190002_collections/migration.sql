-- CreateEnum
CREATE TYPE "CollectionKind" AS ENUM ('REMINDER', 'CALL', 'PROMISE', 'DISPUTE', 'NOTE');

-- AlterEnum
ALTER TYPE "InvoiceKind" ADD VALUE 'DEBIT_NOTE';

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "debited" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CollectionNote" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "kind" "CollectionKind" NOT NULL,
    "note" TEXT,
    "promisedOn" DATE,
    "amount" DECIMAL(12,2),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CollectionNote_clientId_createdAt_idx" ON "CollectionNote"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "CollectionNote_kind_promisedOn_idx" ON "CollectionNote"("kind", "promisedOn");

-- AddForeignKey
ALTER TABLE "CollectionNote" ADD CONSTRAINT "CollectionNote_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionNote" ADD CONSTRAINT "CollectionNote_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionNote" ADD CONSTRAINT "CollectionNote_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

