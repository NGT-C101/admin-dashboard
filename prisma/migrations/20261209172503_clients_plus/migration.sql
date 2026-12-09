-- CreateEnum
CREATE TYPE "ClientAlertLevel" AS ENUM ('INFO', 'WARNING', 'DANGER');

-- CreateEnum
CREATE TYPE "WorkerStatus" AS ENUM ('ACTIVE', 'VACATION', 'ABSCONDED', 'TRANSFERRED', 'EXITED');

-- CreateEnum
CREATE TYPE "ComplianceKind" AS ENUM ('MUNICIPAL', 'CIVIL_DEFENSE', 'ZAKAT', 'GOSI', 'SAUDIZATION', 'CHAMBER', 'NATIONAL_ADDRESS', 'VAT', 'WAGE_PROTECTION', 'OTHER');

-- CreateEnum
CREATE TYPE "DealStage" AS ENUM ('NEW', 'CONTACTED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "alertLevel" "ClientAlertLevel",
ADD COLUMN     "alertNote" TEXT,
ADD COLUMN     "alertUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "complianceId" TEXT,
ADD COLUMN     "workerId" TEXT;

-- CreateTable
CREATE TABLE "CompanyWorker" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "iqamaNumber" TEXT,
    "nationality" TEXT,
    "occupation" TEXT,
    "phone" TEXT,
    "passportNumber" TEXT,
    "passportExpiry" DATE,
    "iqamaExpiry" DATE,
    "workPermitExpiry" DATE,
    "insuranceExpiry" DATE,
    "status" "WorkerStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyWorker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyCompliance" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "ComplianceKind" NOT NULL,
    "title" TEXT NOT NULL,
    "number" TEXT,
    "issueDate" DATE,
    "expiryDate" DATE,
    "notApplicable" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyCompliance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deal" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "stage" "DealStage" NOT NULL DEFAULT 'NEW',
    "value" DECIMAL(12,2),
    "expectedClose" DATE,
    "source" TEXT,
    "serviceTypeId" TEXT,
    "quoteId" TEXT,
    "transactionId" TEXT,
    "ownerId" TEXT,
    "nextStep" TEXT,
    "nextStepAt" DATE,
    "lostReason" TEXT,
    "notes" TEXT,
    "stageChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "opportunityKey" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DealStageLog" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "from" "DealStage",
    "to" "DealStage" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byId" TEXT,

    CONSTRAINT "DealStageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityDismissal" (
    "key" TEXT NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "byId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityDismissal_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "CompanyWorker_iqamaExpiry_idx" ON "CompanyWorker"("iqamaExpiry");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyWorker_companyId_iqamaNumber_key" ON "CompanyWorker"("companyId", "iqamaNumber");

-- CreateIndex
CREATE INDEX "CompanyCompliance_expiryDate_idx" ON "CompanyCompliance"("expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyCompliance_companyId_title_key" ON "CompanyCompliance"("companyId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "Deal_number_key" ON "Deal"("number");

-- CreateIndex
CREATE INDEX "Deal_stage_idx" ON "Deal"("stage");

-- CreateIndex
CREATE INDEX "Deal_clientId_idx" ON "Deal"("clientId");

-- CreateIndex
CREATE INDEX "DealStageLog_dealId_idx" ON "DealStageLog"("dealId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "CompanyWorker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_complianceId_fkey" FOREIGN KEY ("complianceId") REFERENCES "CompanyCompliance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyWorker" ADD CONSTRAINT "CompanyWorker_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyWorker" ADD CONSTRAINT "CompanyWorker_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyCompliance" ADD CONSTRAINT "CompanyCompliance_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyCompliance" ADD CONSTRAINT "CompanyCompliance_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealStageLog" ADD CONSTRAINT "DealStageLog_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealStageLog" ADD CONSTRAINT "DealStageLog_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityDismissal" ADD CONSTRAINT "OpportunityDismissal_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

