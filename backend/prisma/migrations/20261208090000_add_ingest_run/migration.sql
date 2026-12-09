-- CreateEnum
CREATE TYPE "IngestRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "IngestRun" (
    "id" TEXT NOT NULL,
    "digestDate" TEXT NOT NULL,
    "force" BOOLEAN NOT NULL DEFAULT false,
    "status" "IngestRunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseExpiresAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "succeededSources" JSONB,
    "failedSources" JSONB,
    "articleCount" INTEGER,
    "storyCount" INTEGER,
    "durationMs" INTEGER,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IngestRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IngestRun_status_leaseExpiresAt_idx" ON "IngestRun"("status", "leaseExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IngestRun_single_running_idx" ON "IngestRun"("status") WHERE "status" = 'RUNNING';
