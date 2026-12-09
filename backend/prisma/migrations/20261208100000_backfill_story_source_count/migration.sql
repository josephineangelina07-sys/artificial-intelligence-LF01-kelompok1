-- Backfill Story.sourceCount to count distinct publishers (sourceName) across
-- linked SourceArticle rows (0 when none are linked) instead of raw row count.
UPDATE "Story" AS s
SET "sourceCount" = computed.distinct_count
FROM (
    SELECT
        st."id",
        COALESCE(sa.distinct_count, 0) AS distinct_count
    FROM "Story" AS st
    LEFT JOIN (
        SELECT
            "storyId",
            COUNT(DISTINCT "sourceName")::INTEGER AS distinct_count
        FROM "SourceArticle"
        WHERE "storyId" IS NOT NULL
        GROUP BY "storyId"
    ) AS sa
        ON sa."storyId" = st."id"
) AS computed
WHERE s."id" = computed."id"
  AND s."sourceCount" IS DISTINCT FROM computed.distinct_count;
