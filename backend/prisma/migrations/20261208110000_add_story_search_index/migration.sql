-- Add GIN expression index for Indonesian Full-Text Search on Story.title (A)
-- and Story.summary (B). Managed via SQL-only migration because Prisma schema
-- does not declare expression indexes.
CREATE INDEX "Story_search_tsv_idx" ON "Story" USING GIN (
  (
    setweight(to_tsvector('indonesian', coalesce("title", '')), 'A') ||
    setweight(to_tsvector('indonesian', coalesce("summary", '')), 'B')
  )
);
