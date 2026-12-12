-- CreateEnum
CREATE TYPE "ZatcaStatus" AS ENUM ('CLEARED', 'PENDING', 'REJECTED');

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "buildingNumber" TEXT,
ADD COLUMN     "district" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "streetName" TEXT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "zatcaAt" TIMESTAMP(3),
ADD COLUMN     "zatcaDeviceId" TEXT,
ADD COLUMN     "zatcaHash" TEXT,
ADD COLUMN     "zatcaIcv" INTEGER,
ADD COLUMN     "zatcaMessages" JSONB,
ADD COLUMN     "zatcaQr" TEXT,
ADD COLUMN     "zatcaStatus" "ZatcaStatus",
ADD COLUMN     "zatcaXml" TEXT;

-- CreateTable
CREATE TABLE "ZatcaDevice" (
    "id" TEXT NOT NULL,
    "env" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "serial" TEXT NOT NULL,
    "commonName" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "csr" TEXT NOT NULL,
    "complianceToken" TEXT,
    "complianceSecret" TEXT,
    "complianceRequestId" TEXT,
    "productionToken" TEXT,
    "productionSecret" TEXT,
    "certExpiry" TIMESTAMP(3),
    "icv" INTEGER NOT NULL DEFAULT 0,
    "lastHash" TEXT,
    "lastError" TEXT,
    "createdById" TEXT NOT NULL,
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ZatcaDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Invoice_zatcaStatus_idx" ON "Invoice"("zatcaStatus");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_zatcaDeviceId_fkey" FOREIGN KEY ("zatcaDeviceId") REFERENCES "ZatcaDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ZatcaDevice" ADD CONSTRAINT "ZatcaDevice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

