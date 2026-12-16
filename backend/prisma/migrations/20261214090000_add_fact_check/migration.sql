-- CreateEnum
CREATE TYPE "FactCheckVerdict" AS ENUM ('VERIFIED', 'NEEDS_CONTEXT', 'MISLEADING', 'UNVERIFIED');

-- CreateEnum
CREATE TYPE "FactCheckStatus" AS ENUM ('PENDING', 'COMPLETED');

-- CreateTable
CREATE TABLE "FactCheck" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "checkerId" UUID,
    "status" "FactCheckStatus" NOT NULL,
    "leaseExpiresAt" TIMESTAMP(3) NOT NULL,
    "claim" TEXT,
    "verdict" "FactCheckVerdict",
    "explanation" TEXT,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "storyUpdatedAtChecked" TIMESTAMP(3) NOT NULL,
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "FactCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FactCheck_storyId_key" ON "FactCheck"("storyId");

-- CreateIndex
CREATE INDEX "FactCheck_status_completedAt_idx" ON "FactCheck"("status", "completedAt" DESC);

-- CreateIndex
CREATE INDEX "FactCheck_verdict_completedAt_idx" ON "FactCheck"("verdict", "completedAt" DESC);

-- AddForeignKey
ALTER TABLE "FactCheck" ADD CONSTRAINT "FactCheck_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactCheck" ADD CONSTRAINT "FactCheck_checkerId_fkey" FOREIGN KEY ("checkerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
