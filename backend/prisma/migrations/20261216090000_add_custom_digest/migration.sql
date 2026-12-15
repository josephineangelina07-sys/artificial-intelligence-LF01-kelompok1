-- Custom Digests (ADR-0015): private Stories one paid Custom Topic request
-- produced for its User. A Story and a SourceArticle now belong to exactly one
-- of a Digest or a Custom Digest.

-- CreateEnum
CREATE TYPE "CustomDigestStatus" AS ENUM ('REQUESTED', 'COLLECTING', 'SYNTHESISING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "CustomDigestFailureReason" AS ENUM ('NO_ARTICLES', 'SEARCH_FAILED', 'SYNTHESIS_FAILED', 'ABANDONED');

-- CreateTable
CREATE TABLE "CustomDigest" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "dateWib" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL,
    "status" "CustomDigestStatus" NOT NULL DEFAULT 'REQUESTED',
    "failureReason" "CustomDigestFailureReason",
    "unitsCharged" INTEGER NOT NULL,
    "refunded" BOOLEAN NOT NULL DEFAULT false,
    "leaseExpiresAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomDigest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CustomDigest_userId_requestedAt_idx" ON "CustomDigest"("userId", "requestedAt" DESC);

-- CreateIndex
CREATE INDEX "CustomDigest_status_leaseExpiresAt_idx" ON "CustomDigest"("status", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "CustomDigest_expiresAt_idx" ON "CustomDigest"("expiresAt");

-- AddForeignKey
ALTER TABLE "CustomDigest" ADD CONSTRAINT "CustomDigest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "customDigestId" TEXT,
ALTER COLUMN "digestId" DROP NOT NULL,
ALTER COLUMN "topicId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "Story_customDigestId_idx" ON "Story"("customDigestId");

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_customDigestId_fkey" FOREIGN KEY ("customDigestId") REFERENCES "CustomDigest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A Digest Story has a Topic; a Custom Digest Story has none.
ALTER TABLE "Story" ADD CONSTRAINT "Story_owner_check" CHECK (
  ("digestId" IS NOT NULL AND "customDigestId" IS NULL AND "topicId" IS NOT NULL)
  OR ("digestId" IS NULL AND "customDigestId" IS NOT NULL AND "topicId" IS NULL)
);

-- AlterTable
ALTER TABLE "SourceArticle" ADD COLUMN     "customDigestId" TEXT,
ALTER COLUMN "digestId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "SourceArticle" ADD CONSTRAINT "SourceArticle_customDigestId_fkey" FOREIGN KEY ("customDigestId") REFERENCES "CustomDigest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SourceArticle" ADD CONSTRAINT "SourceArticle_owner_check" CHECK (
  ("digestId" IS NOT NULL AND "customDigestId" IS NULL)
  OR ("digestId" IS NULL AND "customDigestId" IS NOT NULL)
);

-- URL uniqueness: global across Digest articles (as before), per Custom Digest
-- for custom ones, so the same article may appear in both.
CREATE UNIQUE INDEX "SourceArticle_digest_canonicalUrl_key" ON "SourceArticle"("canonicalUrl") WHERE "customDigestId" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "SourceArticle_customDigestId_canonicalUrl_key" ON "SourceArticle"("customDigestId", "canonicalUrl");

-- DropIndex (replaced by the partial index above)
DROP INDEX "SourceArticle_canonicalUrl_key";
