-- CreateEnum
CREATE TYPE "ServiceTier" AS ENUM ('GOLD', 'SILVER', 'STANDARD');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "tier" "ServiceTier" NOT NULL DEFAULT 'STANDARD';

