-- AlterTable
ALTER TABLE "ServiceType" ADD COLUMN     "guide" TEXT,
ADD COLUMN     "guideUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "officialUrl" TEXT,
ADD COLUMN     "stdFee" DECIMAL(12,2),
ADD COLUMN     "stdGovFees" DECIMAL(12,2);

-- CreateTable
CREATE TABLE "ServiceGuideChange" (
    "id" TEXT NOT NULL,
    "serviceTypeId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "effectiveOn" DATE,
    "notified" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceGuideChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServiceGuideChange_serviceTypeId_createdAt_idx" ON "ServiceGuideChange"("serviceTypeId", "createdAt");

-- AddForeignKey
ALTER TABLE "ServiceGuideChange" ADD CONSTRAINT "ServiceGuideChange_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceGuideChange" ADD CONSTRAINT "ServiceGuideChange_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

