-- Subjects (ADR-0017): shared, public Stories about a keyword a signed-in
-- User searched for. A Story and a SourceArticle now belong to exactly one of
-- a Digest, a Custom Digest or a Subject.

-- CreateEnum
CREATE TYPE "SubjectStatus" AS ENUM ('REQUESTED', 'COLLECTING', 'SYNTHESISING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "SubjectFailureReason" AS ENUM ('NOT_ENOUGH_COVERAGE', 'SEARCH_FAILED', 'SYNTHESIS_FAILED', 'ABANDONED');

-- CreateTable
CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "SubjectStatus" NOT NULL DEFAULT 'REQUESTED',
    "failureReason" "SubjectFailureReason",
    "creatorId" UUID,
    "lastCollectedAt" TIMESTAMP(3),
    "lastOpenedAt" TIMESTAMP(3) NOT NULL,
    "jobUserId" UUID,
    "jobDateWib" TEXT,
    "unitsCharged" INTEGER NOT NULL DEFAULT 0,
    "refunded" BOOLEAN NOT NULL DEFAULT false,
    "leaseExpiresAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Subject_key_key" ON "Subject"("key");

-- CreateIndex
CREATE INDEX "Subject_lastOpenedAt_idx" ON "Subject"("lastOpenedAt");

-- CreateIndex
CREATE INDEX "Subject_leaseExpiresAt_idx" ON "Subject"("leaseExpiresAt");

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_jobUserId_fkey" FOREIGN KEY ("jobUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "subjectId" TEXT;

-- CreateIndex
CREATE INDEX "Story_subjectId_updatedAt_idx" ON "Story"("subjectId", "updatedAt" DESC);

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A Digest Story has a Topic; a Custom Digest or Subject Story has none.
ALTER TABLE "Story" DROP CONSTRAINT "Story_owner_check";
ALTER TABLE "Story" ADD CONSTRAINT "Story_owner_check" CHECK (
  ("digestId" IS NOT NULL AND "customDigestId" IS NULL AND "subjectId" IS NULL AND "topicId" IS NOT NULL)
  OR ("digestId" IS NULL AND "customDigestId" IS NOT NULL AND "subjectId" IS NULL AND "topicId" IS NULL)
  OR ("digestId" IS NULL AND "customDigestId" IS NULL AND "subjectId" IS NOT NULL AND "topicId" IS NULL)
);

-- AlterTable
ALTER TABLE "SourceArticle" ADD COLUMN     "subjectId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SourceArticle_subjectId_canonicalUrl_key" ON "SourceArticle"("subjectId", "canonicalUrl");

-- AddForeignKey
ALTER TABLE "SourceArticle" ADD CONSTRAINT "SourceArticle_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SourceArticle" DROP CONSTRAINT "SourceArticle_owner_check";
ALTER TABLE "SourceArticle" ADD CONSTRAINT "SourceArticle_owner_check" CHECK (
  ("digestId" IS NOT NULL AND "customDigestId" IS NULL AND "subjectId" IS NULL)
  OR ("digestId" IS NULL AND "customDigestId" IS NOT NULL AND "subjectId" IS NULL)
  OR ("digestId" IS NULL AND "customDigestId" IS NULL AND "subjectId" IS NOT NULL)
);

-- URL uniqueness stays global across Digest articles. The old partial index
-- keyed on "customDigestId" IS NULL would now also cover Subject articles, so
-- it is rebuilt keyed on the Digest owner. Every existing row satisfies the
-- new predicate exactly where it satisfied the old one (no Subject rows yet).
CREATE UNIQUE INDEX "SourceArticle_digest_canonicalUrl_key_v2" ON "SourceArticle"("canonicalUrl") WHERE "digestId" IS NOT NULL;
DROP INDEX "SourceArticle_digest_canonicalUrl_key";
ALTER INDEX "SourceArticle_digest_canonicalUrl_key_v2" RENAME TO "SourceArticle_digest_canonicalUrl_key";
