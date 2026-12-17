-- CreateEnum
CREATE TYPE "BookingKind" AS ENUM ('OFFICE', 'VIDEO', 'CALL');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'DONE');

-- CreateTable
CREATE TABLE "ClientBooking" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "kind" "BookingKind" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "topic" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "phone" TEXT,
    "status" "BookingStatus" NOT NULL DEFAULT 'REQUESTED',
    "staffNote" TEXT,
    "handledById" TEXT,
    "handledAt" TIMESTAMP(3),
    "interactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientBooking_interactionId_key" ON "ClientBooking"("interactionId");

-- CreateIndex
CREATE INDEX "ClientBooking_startsAt_idx" ON "ClientBooking"("startsAt");

-- CreateIndex
CREATE INDEX "ClientBooking_clientId_status_idx" ON "ClientBooking"("clientId", "status");

-- CreateIndex
CREATE INDEX "ClientBooking_status_idx" ON "ClientBooking"("status");

-- AddForeignKey
ALTER TABLE "ClientBooking" ADD CONSTRAINT "ClientBooking_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBooking" ADD CONSTRAINT "ClientBooking_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBooking" ADD CONSTRAINT "ClientBooking_interactionId_fkey" FOREIGN KEY ("interactionId") REFERENCES "Interaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

