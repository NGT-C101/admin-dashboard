-- CreateEnum
CREATE TYPE "TaskOwner" AS ENUM ('HR', 'MANAGER', 'EMPLOYEE', 'IT', 'ADMIN', 'ACCOUNTS');

-- CreateEnum
CREATE TYPE "ProbationDecision" AS ENUM ('CONFIRMED', 'EXTENDED', 'NOT_CONFIRMED');

-- AlterTable
ALTER TABLE "EmployeeTask" ADD COLUMN     "dueDate" DATE,
ADD COLUMN     "owner" "TaskOwner" NOT NULL DEFAULT 'HR';

-- CreateTable
CREATE TABLE "LifecycleTemplate" (
    "id" TEXT NOT NULL,
    "kind" "LifecycleKind" NOT NULL,
    "title" TEXT NOT NULL,
    "owner" "TaskOwner" NOT NULL DEFAULT 'HR',
    "dueOffset" INTEGER NOT NULL DEFAULT 0,
    "order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LifecycleTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProbationReview" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "decision" "ProbationDecision" NOT NULL,
    "newEnd" DATE,
    "notes" TEXT,
    "decidedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProbationReview_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ProbationReview" ADD CONSTRAINT "ProbationReview_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProbationReview" ADD CONSTRAINT "ProbationReview_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

