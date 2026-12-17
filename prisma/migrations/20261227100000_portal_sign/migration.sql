-- CreateEnum
CREATE TYPE "SignDecision" AS ENUM ('SIGNED', 'DECLINED');

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "clientSignedAt" TIMESTAMP(3),
ADD COLUMN     "signRequestedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PortalSignature" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "quoteId" TEXT,
    "contractId" TEXT,
    "decision" "SignDecision" NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerTitle" TEXT,
    "note" TEXT,
    "image" TEXT,
    "docHash" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortalSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PortalSignature_quoteId_idx" ON "PortalSignature"("quoteId");

-- CreateIndex
CREATE INDEX "PortalSignature_contractId_idx" ON "PortalSignature"("contractId");

-- CreateIndex
CREATE INDEX "PortalSignature_clientId_idx" ON "PortalSignature"("clientId");

-- AddForeignKey
ALTER TABLE "PortalSignature" ADD CONSTRAINT "PortalSignature_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalSignature" ADD CONSTRAINT "PortalSignature_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalSignature" ADD CONSTRAINT "PortalSignature_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

