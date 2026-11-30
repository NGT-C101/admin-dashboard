-- CreateEnum
CREATE TYPE "ViolationCategory" AS ENUM ('ATTENDANCE', 'WORK', 'CONDUCT');

-- CreateEnum
CREATE TYPE "ViolationStatus" AS ENUM ('PENDING_REPLY', 'REPLIED', 'DECIDED', 'DISMISSED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Payslip" ADD COLUMN     "penaltyDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ViolationType" (
    "id" TEXT NOT NULL,
    "category" "ViolationCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ViolationType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Violation" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "employeeId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "occurredAt" DATE NOT NULL,
    "discoveredAt" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "reportedById" TEXT NOT NULL,
    "status" "ViolationStatus" NOT NULL DEFAULT 'PENDING_REPLY',
    "replyDeadline" DATE NOT NULL,
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "replyPaper" BOOLEAN NOT NULL DEFAULT false,
    "occurrence" INTEGER,
    "penaltyKind" TEXT,
    "penaltyValue" DECIMAL(8,2),
    "penaltyText" TEXT,
    "deductionAmount" DECIMAL(12,2),
    "deductFrom" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Violation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ViolationDeduction" (
    "id" TEXT NOT NULL,
    "violationId" TEXT NOT NULL,
    "payslipId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ViolationDeduction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Violation_number_key" ON "Violation"("number");

-- CreateIndex
CREATE INDEX "Violation_employeeId_status_idx" ON "Violation"("employeeId", "status");

-- CreateIndex
CREATE INDEX "Violation_status_idx" ON "Violation"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ViolationDeduction_violationId_payslipId_key" ON "ViolationDeduction"("violationId", "payslipId");

-- AddForeignKey
ALTER TABLE "Violation" ADD CONSTRAINT "Violation_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Violation" ADD CONSTRAINT "Violation_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "ViolationType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Violation" ADD CONSTRAINT "Violation_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Violation" ADD CONSTRAINT "Violation_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ViolationDeduction" ADD CONSTRAINT "ViolationDeduction_violationId_fkey" FOREIGN KEY ("violationId") REFERENCES "Violation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ViolationDeduction" ADD CONSTRAINT "ViolationDeduction_payslipId_fkey" FOREIGN KEY ("payslipId") REFERENCES "Payslip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

