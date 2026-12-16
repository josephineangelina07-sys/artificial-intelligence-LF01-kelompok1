-- Deleting a User clears Subject.creatorId and Subject.jobUserId (SET NULL);
-- index both so that lookup does not scan Subject (ADR-0017).

-- CreateIndex
CREATE INDEX "Subject_creatorId_idx" ON "Subject"("creatorId");

-- CreateIndex
CREATE INDEX "Subject_jobUserId_idx" ON "Subject"("jobUserId");
