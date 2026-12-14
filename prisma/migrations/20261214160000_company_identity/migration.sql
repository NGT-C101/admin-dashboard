-- CreateEnum
CREATE TYPE "CompanyStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'STRUCK_OFF');

-- CreateEnum
CREATE TYPE "OwnerKind" AS ENUM ('PERSON', 'COMPANY');

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "capital" DECIMAL(16,2),
ADD COLUMN     "foundedAt" DATE,
ADD COLUMN     "status" "CompanyStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE "CompanyOwner" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "OwnerKind" NOT NULL DEFAULT 'PERSON',
    "country" TEXT,
    "share" DECIMAL(5,2) NOT NULL,
    "isParent" BOOLEAN NOT NULL DEFAULT false,
    "capital" DECIMAL(18,2),
    "currency" TEXT NOT NULL DEFAULT 'SAR',
    "order" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyOwner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyOwner_companyId_idx" ON "CompanyOwner"("companyId");

-- AddForeignKey
ALTER TABLE "CompanyOwner" ADD CONSTRAINT "CompanyOwner_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

