-- CreateTable
CREATE TABLE "PerfSample" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "path" TEXT NOT NULL,
    "ms" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,

    CONSTRAINT "PerfSample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PerfSample_createdAt_idx" ON "PerfSample"("createdAt");
