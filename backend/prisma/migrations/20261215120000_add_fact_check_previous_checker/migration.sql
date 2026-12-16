-- Expand-only (ADR-0014 re-check rule): a nullable column the previous
-- release never reads. While a re-check is PENDING it holds the Checker of
-- the previous result, which stays on the row and is restored on failure.

-- AlterTable
ALTER TABLE "FactCheck" ADD COLUMN     "previousCheckerId" UUID;

-- AddForeignKey
ALTER TABLE "FactCheck" ADD CONSTRAINT "FactCheck_previousCheckerId_fkey" FOREIGN KEY ("previousCheckerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
