-- CreateEnum
CREATE TYPE "RuleTrigger" AS ENUM ('CREATED', 'STAGE_CHANGED', 'OVERDUE', 'WAITING', 'CLIENT_UPLOAD', 'CLIENT_DECISION');

-- CreateEnum
CREATE TYPE "RuleAction" AS ENUM ('ASSIGN', 'SET_PRIORITY', 'ADD_PARTICIPANT', 'ADD_STEP', 'NOTIFY_USER', 'NOTIFY_MANAGER', 'MOVE_STAGE');

-- CreateEnum
CREATE TYPE "IntakeStatus" AS ENUM ('NEW', 'CONVERTED', 'REJECTED');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "requestToken" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "intakeId" TEXT;

-- AlterTable
ALTER TABLE "Stage" ADD COLUMN     "wipLimit" INTEGER;

-- CreateTable
CREATE TABLE "TxRule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "trigger" "RuleTrigger" NOT NULL,
    "days" INTEGER,
    "stageId" TEXT,
    "serviceTypeId" TEXT,
    "govEntityId" TEXT,
    "priority" "TxPriority",
    "action" "RuleAction" NOT NULL,
    "userId" TEXT,
    "value" TEXT,
    "runCount" INTEGER NOT NULL DEFAULT 0,
    "lastRunAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TxIntake" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "clientId" TEXT NOT NULL,
    "companyId" TEXT,
    "serviceTypeId" TEXT,
    "serviceName" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT,
    "status" "IntakeStatus" NOT NULL DEFAULT 'NEW',
    "transactionId" TEXT,
    "note" TEXT,
    "handledByName" TEXT,
    "handledAt" TIMESTAMP(3),
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TxIntake_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TxIntake_number_key" ON "TxIntake"("number");

-- CreateIndex
CREATE INDEX "TxIntake_clientId_idx" ON "TxIntake"("clientId");

-- CreateIndex
CREATE INDEX "TxIntake_status_idx" ON "TxIntake"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Client_requestToken_key" ON "Client"("requestToken");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "TxIntake"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxRule" ADD CONSTRAINT "TxRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxIntake" ADD CONSTRAINT "TxIntake_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TxIntake" ADD CONSTRAINT "TxIntake_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

