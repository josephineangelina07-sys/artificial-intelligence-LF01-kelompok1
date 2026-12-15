-- Custom FactChecks (ADR-0016): a private FactCheck of a URL or pasted text,
-- paid for by its User and kept 30 days.

-- CreateEnum
CREATE TYPE "CustomFactCheckInputKind" AS ENUM ('URL', 'TEXT');

-- CreateEnum
CREATE TYPE "CustomFactCheckStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "CustomFactCheckFailureReason" AS ENUM ('PAGE_UNREADABLE', 'CHECK_FAILED', 'ABANDONED');

-- CreateTable
CREATE TABLE "CustomFactCheck" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "dateWib" TEXT NOT NULL,
    "inputKind" "CustomFactCheckInputKind" NOT NULL,
    "sourceUrl" TEXT,
    "inputText" TEXT,
    "title" TEXT,
    "status" "CustomFactCheckStatus" NOT NULL DEFAULT 'PENDING',
    "failureReason" "CustomFactCheckFailureReason",
    "unitsCharged" INTEGER NOT NULL,
    "refunded" BOOLEAN NOT NULL DEFAULT false,
    "leaseExpiresAt" TIMESTAMP(3) NOT NULL,
    "claim" TEXT,
    "assessment" "FactCheckAssessment",
    "confidence" "FactCheckConfidence",
    "explanation" TEXT,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "model" TEXT,
    "completedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomFactCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CustomFactCheck_userId_createdAt_idx" ON "CustomFactCheck"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "CustomFactCheck_status_leaseExpiresAt_idx" ON "CustomFactCheck"("status", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "CustomFactCheck_expiresAt_idx" ON "CustomFactCheck"("expiresAt");

-- AddForeignKey
ALTER TABLE "CustomFactCheck" ADD CONSTRAINT "CustomFactCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- At most one Custom FactCheck in progress per User (ADR-0016), so two
-- simultaneous requests can never both be charged. Partial index in raw SQL;
-- Prisma does not manage it.
CREATE UNIQUE INDEX "CustomFactCheck_one_pending_per_user_key"
  ON "CustomFactCheck"("userId")
  WHERE "status" = 'PENDING';
