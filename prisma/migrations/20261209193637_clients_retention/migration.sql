-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "lostAt" TIMESTAMP(3),
ADD COLUMN     "lostNote" TEXT,
ADD COLUMN     "lostReason" TEXT,
ADD COLUMN     "onboardedAt" TIMESTAMP(3),
ADD COLUMN     "wonBackAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Interaction" ADD COLUMN     "attendees" TEXT,
ADD COLUMN     "minutes" TEXT;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "renewalOfId" TEXT;

-- CreateTable
CREATE TABLE "MeetingAction" (
    "id" TEXT NOT NULL,
    "interactionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "assigneeId" TEXT,
    "dueAt" DATE,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MeetingAction_interactionId_idx" ON "MeetingAction"("interactionId");

-- CreateIndex
CREATE INDEX "MeetingAction_assigneeId_doneAt_idx" ON "MeetingAction"("assigneeId", "doneAt");

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_renewalOfId_fkey" FOREIGN KEY ("renewalOfId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingAction" ADD CONSTRAINT "MeetingAction_interactionId_fkey" FOREIGN KEY ("interactionId") REFERENCES "Interaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingAction" ADD CONSTRAINT "MeetingAction_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- العملاء الحاليون يُعدّون مستلَمين (قائمة الاستلام للعملاء الجدد فقط)
UPDATE "Client" SET "onboardedAt" = "createdAt" WHERE "onboardedAt" IS NULL;
