-- At most one Custom Digest in progress per User (ADR-0015), so two
-- simultaneous requests can never both be charged. Partial index in raw SQL;
-- Prisma does not manage it.
CREATE UNIQUE INDEX "CustomDigest_one_in_progress_per_user_key"
  ON "CustomDigest"("userId")
  WHERE "status" IN ('REQUESTED', 'COLLECTING', 'SYNTHESISING');
