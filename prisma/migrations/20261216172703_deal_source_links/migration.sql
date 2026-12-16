-- AlterTable
ALTER TABLE "PrMention" ADD COLUMN     "clientId" TEXT;

-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "campaignId" TEXT,
ADD COLUMN     "eventId" TEXT;

-- CreateIndex
CREATE INDEX "Deal_campaignId_idx" ON "Deal"("campaignId");

-- CreateIndex
CREATE INDEX "Deal_eventId_idx" ON "Deal"("eventId");

-- AddForeignKey
ALTER TABLE "PrMention" ADD CONSTRAINT "PrMention_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "PrCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "PrEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

