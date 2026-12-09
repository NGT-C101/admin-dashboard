-- CreateEnum
CREATE TYPE "SurveyStatus" AS ENUM ('PENDING', 'ANSWERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SurveyChannel" AS ENUM ('LINK', 'PHONE');

-- AlterEnum
ALTER TYPE "GoalMetric" ADD VALUE 'CLIENT_SATISFACTION';

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'PR';

-- CreateTable
CREATE TABLE "Survey" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "token" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "companyId" TEXT,
    "transactionId" TEXT,
    "employeeId" TEXT,
    "status" "SurveyStatus" NOT NULL DEFAULT 'PENDING',
    "channel" "SurveyChannel",
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "recordedById" TEXT,
    "overall" INTEGER,
    "speed" INTEGER,
    "communication" INTEGER,
    "quality" INTEGER,
    "nps" INTEGER,
    "comment" TEXT,
    "wantsContact" BOOLEAN NOT NULL DEFAULT false,
    "low" BOOLEAN NOT NULL DEFAULT false,
    "followUpId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolution" TEXT,
    "cancelReason" TEXT,

    CONSTRAINT "Survey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Survey_number_key" ON "Survey"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Survey_token_key" ON "Survey"("token");

-- CreateIndex
CREATE UNIQUE INDEX "Survey_transactionId_key" ON "Survey"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "Survey_followUpId_key" ON "Survey"("followUpId");

-- CreateIndex
CREATE INDEX "Survey_clientId_idx" ON "Survey"("clientId");

-- CreateIndex
CREATE INDEX "Survey_employeeId_answeredAt_idx" ON "Survey"("employeeId", "answeredAt");

-- CreateIndex
CREATE INDEX "Survey_status_answeredAt_idx" ON "Survey"("status", "answeredAt");

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "Interaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survey" ADD CONSTRAINT "Survey_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

