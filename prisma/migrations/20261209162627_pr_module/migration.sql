-- CreateEnum
CREATE TYPE "PrOrgKind" AS ENUM ('GOVERNMENT', 'SEMI_GOV', 'PRIVATE', 'CHAMBER', 'MEDIA', 'NONPROFIT', 'EDUCATION', 'INTERNATIONAL', 'OTHER');

-- CreateEnum
CREATE TYPE "PrRelation" AS ENUM ('STRATEGIC', 'ACTIVE', 'PROSPECT', 'DORMANT');

-- CreateEnum
CREATE TYPE "PrAgreementKind" AS ENUM ('MOU', 'PARTNERSHIP', 'SPONSORSHIP', 'SERVICE', 'MEMBERSHIP', 'OTHER');

-- CreateEnum
CREATE TYPE "PrActivityKind" AS ENUM ('MEETING', 'VISIT', 'CALL', 'EMAIL', 'LETTER', 'GIFT', 'EVENT', 'OTHER');

-- CreateEnum
CREATE TYPE "PrEventKind" AS ENUM ('HOSTED', 'ATTENDED', 'CONFERENCE', 'EXHIBITION', 'WORKSHOP', 'SPONSORSHIP', 'INTERNAL', 'OTHER');

-- CreateEnum
CREATE TYPE "PrEventStatus" AS ENUM ('PLANNED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PrGuestStatus" AS ENUM ('INVITED', 'CONFIRMED', 'ATTENDED', 'DECLINED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "PrPlatform" AS ENUM ('X', 'INSTAGRAM', 'LINKEDIN', 'TIKTOK', 'SNAPCHAT', 'YOUTUBE', 'WHATSAPP', 'WEBSITE', 'PRESS', 'EMAIL', 'OTHER');

-- CreateEnum
CREATE TYPE "PrCampaignStatus" AS ENUM ('PLANNED', 'ACTIVE', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PrContentType" AS ENUM ('POST', 'VIDEO', 'REEL', 'STORY', 'ARTICLE', 'PRESS_RELEASE', 'DESIGN', 'NEWSLETTER', 'OTHER');

-- CreateEnum
CREATE TYPE "PrContentStatus" AS ENUM ('IDEA', 'DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PrMentionKind" AS ENUM ('NEWS', 'INTERVIEW', 'ARTICLE', 'SOCIAL', 'TV', 'RADIO', 'OTHER');

-- CreateEnum
CREATE TYPE "PrSentiment" AS ENUM ('POSITIVE', 'NEUTRAL', 'NEGATIVE');

-- CreateTable
CREATE TABLE "PrOrg" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "PrOrgKind" NOT NULL DEFAULT 'OTHER',
    "relation" "PrRelation" NOT NULL DEFAULT 'ACTIVE',
    "city" TEXT,
    "website" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "govEntityId" TEXT,
    "ownerId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrOrg_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrContact" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "primary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrAgreement" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" "PrAgreementKind" NOT NULL DEFAULT 'MOU',
    "title" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "value" DECIMAL(12,2),
    "noticeDays" INTEGER NOT NULL DEFAULT 30,
    "benefits" TEXT,
    "terminatedAt" TIMESTAMP(3),
    "terminateReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrActivity" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "contactId" TEXT,
    "kind" "PrActivityKind" NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "summary" TEXT NOT NULL,
    "nextAction" TEXT,
    "nextDate" DATE,
    "nextDone" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrEvent" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "PrEventKind" NOT NULL DEFAULT 'ATTENDED',
    "status" "PrEventStatus" NOT NULL DEFAULT 'PLANNED',
    "orgId" TEXT,
    "location" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),
    "budget" DECIMAL(12,2),
    "actualCost" DECIMAL(12,2),
    "objectives" TEXT,
    "outcome" TEXT,
    "leads" INTEGER,
    "rating" INTEGER,
    "cancelReason" TEXT,
    "completedAt" TIMESTAMP(3),
    "ownerId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrEventMember" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT,

    CONSTRAINT "PrEventMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrEventTask" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "assigneeId" TEXT,
    "dueDate" DATE,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrEventTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrEventGuest" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "organization" TEXT,
    "title" TEXT,
    "phone" TEXT,
    "clientId" TEXT,
    "status" "PrGuestStatus" NOT NULL DEFAULT 'INVITED',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrEventGuest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrCampaign" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "goal" TEXT,
    "audience" TEXT,
    "channels" "PrPlatform"[],
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "budget" DECIMAL(12,2),
    "spent" DECIMAL(12,2),
    "status" "PrCampaignStatus" NOT NULL DEFAULT 'PLANNED',
    "results" TEXT,
    "reach" INTEGER,
    "leads" INTEGER,
    "ownerId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrContent" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "campaignId" TEXT,
    "platforms" "PrPlatform"[],
    "type" "PrContentType" NOT NULL DEFAULT 'POST',
    "publishAt" TIMESTAMP(3),
    "body" TEXT,
    "occasion" TEXT,
    "status" "PrContentStatus" NOT NULL DEFAULT 'IDEA',
    "assigneeId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "publishedAt" TIMESTAMP(3),
    "url" TEXT,
    "views" INTEGER,
    "likes" INTEGER,
    "shares" INTEGER,
    "comments" INTEGER,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrContent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrMention" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "outlet" TEXT NOT NULL,
    "orgId" TEXT,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "kind" "PrMentionKind" NOT NULL DEFAULT 'NEWS',
    "sentiment" "PrSentiment" NOT NULL DEFAULT 'NEUTRAL',
    "reach" INTEGER,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrMention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrFile" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT,
    "eventId" TEXT,
    "campaignId" TEXT,
    "contentId" TEXT,
    "mentionId" TEXT,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrOrg_number_key" ON "PrOrg"("number");

-- CreateIndex
CREATE UNIQUE INDEX "PrOrg_name_key" ON "PrOrg"("name");

-- CreateIndex
CREATE INDEX "PrOrg_kind_idx" ON "PrOrg"("kind");

-- CreateIndex
CREATE INDEX "PrContact_orgId_idx" ON "PrContact"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "PrAgreement_number_key" ON "PrAgreement"("number");

-- CreateIndex
CREATE INDEX "PrAgreement_orgId_idx" ON "PrAgreement"("orgId");

-- CreateIndex
CREATE INDEX "PrAgreement_endDate_idx" ON "PrAgreement"("endDate");

-- CreateIndex
CREATE INDEX "PrActivity_orgId_date_idx" ON "PrActivity"("orgId", "date");

-- CreateIndex
CREATE INDEX "PrActivity_nextDate_idx" ON "PrActivity"("nextDate");

-- CreateIndex
CREATE UNIQUE INDEX "PrEvent_number_key" ON "PrEvent"("number");

-- CreateIndex
CREATE INDEX "PrEvent_startAt_idx" ON "PrEvent"("startAt");

-- CreateIndex
CREATE UNIQUE INDEX "PrEventMember_eventId_userId_key" ON "PrEventMember"("eventId", "userId");

-- CreateIndex
CREATE INDEX "PrEventTask_eventId_idx" ON "PrEventTask"("eventId");

-- CreateIndex
CREATE INDEX "PrEventTask_assigneeId_doneAt_idx" ON "PrEventTask"("assigneeId", "doneAt");

-- CreateIndex
CREATE INDEX "PrEventGuest_eventId_idx" ON "PrEventGuest"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "PrCampaign_number_key" ON "PrCampaign"("number");

-- CreateIndex
CREATE UNIQUE INDEX "PrContent_number_key" ON "PrContent"("number");

-- CreateIndex
CREATE INDEX "PrContent_publishAt_idx" ON "PrContent"("publishAt");

-- CreateIndex
CREATE INDEX "PrContent_status_idx" ON "PrContent"("status");

-- CreateIndex
CREATE INDEX "PrMention_date_idx" ON "PrMention"("date");

-- CreateIndex
CREATE UNIQUE INDEX "PrFile_storageKey_key" ON "PrFile"("storageKey");

-- AddForeignKey
ALTER TABLE "PrOrg" ADD CONSTRAINT "PrOrg_govEntityId_fkey" FOREIGN KEY ("govEntityId") REFERENCES "GovEntity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrOrg" ADD CONSTRAINT "PrOrg_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrOrg" ADD CONSTRAINT "PrOrg_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrContact" ADD CONSTRAINT "PrContact_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "PrOrg"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrAgreement" ADD CONSTRAINT "PrAgreement_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "PrOrg"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrAgreement" ADD CONSTRAINT "PrAgreement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrActivity" ADD CONSTRAINT "PrActivity_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "PrOrg"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrActivity" ADD CONSTRAINT "PrActivity_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "PrContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrActivity" ADD CONSTRAINT "PrActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEvent" ADD CONSTRAINT "PrEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "PrOrg"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEvent" ADD CONSTRAINT "PrEvent_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEvent" ADD CONSTRAINT "PrEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEventMember" ADD CONSTRAINT "PrEventMember_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "PrEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEventMember" ADD CONSTRAINT "PrEventMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEventTask" ADD CONSTRAINT "PrEventTask_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "PrEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEventTask" ADD CONSTRAINT "PrEventTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEventGuest" ADD CONSTRAINT "PrEventGuest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "PrEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrEventGuest" ADD CONSTRAINT "PrEventGuest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrCampaign" ADD CONSTRAINT "PrCampaign_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrCampaign" ADD CONSTRAINT "PrCampaign_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrContent" ADD CONSTRAINT "PrContent_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "PrCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrContent" ADD CONSTRAINT "PrContent_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrContent" ADD CONSTRAINT "PrContent_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrContent" ADD CONSTRAINT "PrContent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrMention" ADD CONSTRAINT "PrMention_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "PrOrg"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrMention" ADD CONSTRAINT "PrMention_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrFile" ADD CONSTRAINT "PrFile_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "PrAgreement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrFile" ADD CONSTRAINT "PrFile_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "PrEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrFile" ADD CONSTRAINT "PrFile_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "PrCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrFile" ADD CONSTRAINT "PrFile_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "PrContent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrFile" ADD CONSTRAINT "PrFile_mentionId_fkey" FOREIGN KEY ("mentionId") REFERENCES "PrMention"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrFile" ADD CONSTRAINT "PrFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

