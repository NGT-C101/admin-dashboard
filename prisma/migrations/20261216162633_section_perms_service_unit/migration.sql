-- AlterTable
ALTER TABLE "ServiceType" ADD COLUMN     "orgUnitId" TEXT;

-- AlterTable
ALTER TABLE "OrgSection" ADD COLUMN     "defaultPerms" JSONB;

-- AddForeignKey
ALTER TABLE "ServiceType" ADD CONSTRAINT "ServiceType_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

