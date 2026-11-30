-- CreateEnum
CREATE TYPE "TrainingKind" AS ENUM ('INTERNAL', 'EXTERNAL', 'ONLINE');

-- CreateEnum
CREATE TYPE "TrainingStatus" AS ENUM ('PLANNED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TraineeStatus" AS ENUM ('ENROLLED', 'COMPLETED', 'ABSENT', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "TrainingCourse" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "provider" TEXT,
    "kind" "TrainingKind" NOT NULL DEFAULT 'INTERNAL',
    "category" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "hours" DECIMAL(6,1),
    "cost" DECIMAL(12,2),
    "location" TEXT,
    "description" TEXT,
    "status" "TrainingStatus" NOT NULL DEFAULT 'PLANNED',
    "certName" TEXT,
    "certValidMonths" INTEGER,
    "completedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingEnrollment" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "status" "TraineeStatus" NOT NULL DEFAULT 'ENROLLED',
    "score" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeCertificate" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "employeeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "issuer" TEXT,
    "certNumber" TEXT,
    "issuedAt" DATE,
    "expiresAt" DATE,
    "hours" DECIMAL(6,1),
    "note" TEXT,
    "enrollmentId" TEXT,
    "fileName" TEXT,
    "mimeType" TEXT,
    "size" INTEGER,
    "storageKey" TEXT,
    "addedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrainingCourse_number_key" ON "TrainingCourse"("number");

-- CreateIndex
CREATE INDEX "TrainingCourse_startDate_idx" ON "TrainingCourse"("startDate");

-- CreateIndex
CREATE INDEX "TrainingCourse_status_idx" ON "TrainingCourse"("status");

-- CreateIndex
CREATE INDEX "TrainingEnrollment_employeeId_idx" ON "TrainingEnrollment"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingEnrollment_courseId_employeeId_key" ON "TrainingEnrollment"("courseId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeCertificate_number_key" ON "EmployeeCertificate"("number");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeCertificate_enrollmentId_key" ON "EmployeeCertificate"("enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeCertificate_storageKey_key" ON "EmployeeCertificate"("storageKey");

-- CreateIndex
CREATE INDEX "EmployeeCertificate_employeeId_idx" ON "EmployeeCertificate"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeCertificate_expiresAt_idx" ON "EmployeeCertificate"("expiresAt");

-- AddForeignKey
ALTER TABLE "TrainingCourse" ADD CONSTRAINT "TrainingCourse_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingEnrollment" ADD CONSTRAINT "TrainingEnrollment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "TrainingCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingEnrollment" ADD CONSTRAINT "TrainingEnrollment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeCertificate" ADD CONSTRAINT "EmployeeCertificate_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeCertificate" ADD CONSTRAINT "EmployeeCertificate_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "TrainingEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeCertificate" ADD CONSTRAINT "EmployeeCertificate_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

