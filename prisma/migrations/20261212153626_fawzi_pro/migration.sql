-- AlterTable
ALTER TABLE "TxAiLog" ADD COLUMN     "cacheTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rating" INTEGER,
ADD COLUMN     "tools" TEXT;

