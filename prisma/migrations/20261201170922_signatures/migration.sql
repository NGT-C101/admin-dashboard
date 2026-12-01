-- CreateEnum
CREATE TYPE "SignatureKind" AS ENUM ('CUSTODY', 'VIOLATION_REPLY', 'REVIEW_ACK', 'GOALS_AGREE', 'ANNOUNCEMENT_ACK', 'TX_ACCEPT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "signatureKey" TEXT,
ADD COLUMN     "signatureUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Signature" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "kind" "SignatureKind" NOT NULL,
    "refId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "imageKey" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Signature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Signature_number_key" ON "Signature"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Signature_token_key" ON "Signature"("token");

-- CreateIndex
CREATE INDEX "Signature_kind_refId_idx" ON "Signature"("kind", "refId");

-- CreateIndex
CREATE INDEX "Signature_userId_idx" ON "Signature"("userId");

-- AddForeignKey
ALTER TABLE "Signature" ADD CONSTRAINT "Signature_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

