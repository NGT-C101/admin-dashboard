-- CreateTable
CREATE TABLE "ClientPushSubscription" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMP(3),

    CONSTRAINT "ClientPushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientPushSubscription_endpoint_key" ON "ClientPushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "ClientPushSubscription_clientId_idx" ON "ClientPushSubscription"("clientId");

-- AddForeignKey
ALTER TABLE "ClientPushSubscription" ADD CONSTRAINT "ClientPushSubscription_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

