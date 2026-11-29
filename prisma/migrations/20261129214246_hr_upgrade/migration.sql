-- CreateEnum
CREATE TYPE "HrRequestType" AS ENUM ('SALARY_CERT', 'EMPLOYMENT_CERT', 'EXPERIENCE_CERT', 'SALARY_ADVANCE', 'DATA_UPDATE', 'OTHER');

-- CreateEnum
CREATE TYPE "HrRequestStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LifecycleKind" AS ENUM ('ONBOARDING', 'OFFBOARDING');

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'HR';

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "cardToken" TEXT,
ADD COLUMN     "photoKey" TEXT,
ADD COLUMN     "photoUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "HrRequest" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "employeeId" TEXT NOT NULL,
    "type" "HrRequestType" NOT NULL,
    "addressee" TEXT,
    "amount" DECIMAL(12,2),
    "installments" INTEGER,
    "details" TEXT,
    "status" "HrRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT NOT NULL,
    "handledById" TEXT,
    "handledAt" TIMESTAMP(3),
    "note" TEXT,
    "issuedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HrRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeTask" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" "LifecycleKind" NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TIMESTAMP(3),
    "doneById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HrRequest_number_key" ON "HrRequest"("number");

-- CreateIndex
CREATE INDEX "HrRequest_employeeId_idx" ON "HrRequest"("employeeId");

-- CreateIndex
CREATE INDEX "HrRequest_status_idx" ON "HrRequest"("status");

-- CreateIndex
CREATE INDEX "EmployeeTask_employeeId_kind_idx" ON "EmployeeTask"("employeeId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_cardToken_key" ON "Employee"("cardToken");

-- AddForeignKey
ALTER TABLE "HrRequest" ADD CONSTRAINT "HrRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrRequest" ADD CONSTRAINT "HrRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrRequest" ADD CONSTRAINT "HrRequest_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeTask" ADD CONSTRAINT "EmployeeTask_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeTask" ADD CONSTRAINT "EmployeeTask_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

