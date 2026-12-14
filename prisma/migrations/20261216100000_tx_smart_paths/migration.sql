-- AlterTable
ALTER TABLE "ServiceType" ADD COLUMN     "sequentialSteps" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "stepDetails" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "sequentialSteps" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TxStep" ADD COLUMN     "days" INTEGER,
ADD COLUMN     "description" TEXT;

