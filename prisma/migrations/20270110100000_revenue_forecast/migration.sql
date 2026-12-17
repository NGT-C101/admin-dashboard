-- CreateTable
CREATE TABLE "RevenueForecastSnapshot" (
    "id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "madeOn" DATE NOT NULL,
    "low" DECIMAL(14,2) NOT NULL,
    "base" DECIMAL(14,2) NOT NULL,
    "high" DECIMAL(14,2) NOT NULL,
    "parts" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevenueForecastSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RevenueForecastSnapshot_month_idx" ON "RevenueForecastSnapshot"("month");

-- CreateIndex
CREATE UNIQUE INDEX "RevenueForecastSnapshot_month_madeOn_key" ON "RevenueForecastSnapshot"("month", "madeOn");

