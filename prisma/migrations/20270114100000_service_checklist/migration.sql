-- AlterTable
ALTER TABLE "ServiceType" ADD COLUMN     "checklist" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Stage" ADD COLUMN     "requireChecklist" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "checks" JSONB NOT NULL DEFAULT '{}';

