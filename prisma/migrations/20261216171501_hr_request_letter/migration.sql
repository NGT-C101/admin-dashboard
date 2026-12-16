-- AlterTable
ALTER TABLE "HrRequest" ADD COLUMN     "letterId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "HrRequest_letterId_key" ON "HrRequest"("letterId");

-- AddForeignKey
ALTER TABLE "HrRequest" ADD CONSTRAINT "HrRequest_letterId_fkey" FOREIGN KEY ("letterId") REFERENCES "Letter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

