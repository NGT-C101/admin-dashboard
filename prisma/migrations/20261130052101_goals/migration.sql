-- CreateEnum
CREATE TYPE "GoalMetric" AS ENUM ('MANUAL', 'TX_COMPLETED', 'TX_ON_TIME_PCT', 'ATTENDANCE_PCT', 'TX_RATING_AVG', 'QUOTES_ACCEPTED');

-- CreateEnum
CREATE TYPE "GoalPlanStatus" AS ENUM ('DRAFT', 'SENT', 'AGREED');

-- CreateTable
CREATE TABLE "GoalPlan" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "status" "GoalPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "setById" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "agreedAt" TIMESTAMP(3),
    "employeeComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoalPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "metric" "GoalMetric" NOT NULL DEFAULT 'MANUAL',
    "target" DECIMAL(10,2) NOT NULL,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "manualValue" DECIMAL(10,2),
    "progressNote" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GoalPlan_month_idx" ON "GoalPlan"("month");

-- CreateIndex
CREATE UNIQUE INDEX "GoalPlan_employeeId_month_key" ON "GoalPlan"("employeeId", "month");

-- AddForeignKey
ALTER TABLE "GoalPlan" ADD CONSTRAINT "GoalPlan_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalPlan" ADD CONSTRAINT "GoalPlan_setById_fkey" FOREIGN KEY ("setById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_planId_fkey" FOREIGN KEY ("planId") REFERENCES "GoalPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

