-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "logoKey" TEXT,
ADD COLUMN     "logoUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "number" SERIAL NOT NULL;

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "logoKey" TEXT,
ADD COLUMN     "logoUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "number" SERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Client_number_key" ON "Client"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Company_number_key" ON "Company"("number");

