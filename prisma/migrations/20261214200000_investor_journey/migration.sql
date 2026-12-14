-- CreateEnum
CREATE TYPE "JourneyStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED');

-- CreateTable
CREATE TABLE "CompanyJourneyStage" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "status" "JourneyStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" DATE,
    "doneAt" DATE,
    "transactionId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyJourneyStage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyJourneyStage_companyId_idx" ON "CompanyJourneyStage"("companyId");

-- CreateIndex
CREATE INDEX "CompanyJourneyStage_transactionId_idx" ON "CompanyJourneyStage"("transactionId");

-- AddForeignKey
ALTER TABLE "CompanyJourneyStage" ADD CONSTRAINT "CompanyJourneyStage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyJourneyStage" ADD CONSTRAINT "CompanyJourneyStage_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

