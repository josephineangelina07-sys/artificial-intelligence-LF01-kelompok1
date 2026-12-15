-- Expand-only (ADR-0014): the previous release keeps using "verdict", so the
-- column, its index and the "FactCheckVerdict" enum stay until ticket 06.

-- CreateEnum
CREATE TYPE "FactCheckAssessment" AS ENUM ('SUPPORTED', 'DISPUTED', 'CONTRADICTED', 'UNCLEAR');

-- CreateEnum
CREATE TYPE "FactCheckConfidence" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- Verdict FactChecks have no per-source stance or tier, so they cannot be
-- mapped to an Assessment: delete them and their Story items show as
-- unchecked. Nobody is refunded; the quota bought a delivered result.
-- PENDING rows stay: a run the previous release has in flight keeps its
-- refund path, and the new code treats a COMPLETED row with a null
-- "assessment" as no FactCheck.
DELETE FROM "FactCheck" WHERE "status" = 'COMPLETED';

-- AlterTable
ALTER TABLE "FactCheck" ADD COLUMN     "assessment" "FactCheckAssessment",
ADD COLUMN     "confidence" "FactCheckConfidence";

-- CreateIndex
CREATE INDEX "FactCheck_assessment_completedAt_idx" ON "FactCheck"("assessment", "completedAt" DESC);
