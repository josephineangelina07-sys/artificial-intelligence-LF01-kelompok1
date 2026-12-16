import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { CANONICAL_TOPIC_SLUGS } from "../db/seedTopics.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import { parseStoredStoryBrief } from "../lib/ingest/synthesizer.js";
import type { Logger } from "../lib/logger.js";
import { getUserQuotaStatus, hasUnlimitedQuota } from "../lib/quota.js";
import { WIB_OFFSET_MS } from "../lib/wib.js";
import {
  buildPagination,
  findBookmarkedStoryIds,
  positiveIntStringSchema,
  resolvePaging,
  STORY_CARD_SELECT,
  storyDateOf,
  toStoryCard,
  visibleStoryWhere,
} from "../lib/storyCard.js";
import { countSubjectJobsToday } from "../lib/subjects/ceiling.js";
import type { SubjectConfig } from "../lib/subjects/config.js";
import {
  SUBJECT_SUMMARY_SELECT,
  toSubjectSummary,
} from "../lib/subjects/summary.js";

export interface StoriesRouterDeps {
  prisma: PrismaClient;
  optionalAuth: RequestHandler;
  now: () => Date;
  logger: Logger;
  dailyQuotaLimit: number;
  unlimitedQuotaEmails: ReadonlySet<string>;
  subjectConfig: SubjectConfig;
  /** A web searcher and the Subject LLM are both configured. */
  subjectsConfigured: boolean;
}

const MAX_TIMELINE_ENTRIES = 14;
const MAX_WALK_STEPS = 13;
const MIN_SEARCH_QUERY_LENGTH = 2;
const MAX_SEARCH_QUERY_LENGTH = 100;
const MAX_SEARCH_TOKENS = 10;
const MAX_SEARCH_SUBJECTS = 5;

const searchStoriesQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(MIN_SEARCH_QUERY_LENGTH)
    .max(MAX_SEARCH_QUERY_LENGTH),
  topic: z.enum(CANONICAL_TOPIC_SLUGS).optional(),
  page: positiveIntStringSchema.optional(),
  limit: positiveIntStringSchema.optional(),
});

function escapeLikePattern(token: string): string {
  return token.replace(/[\\%_]/g, "\\$&");
}

function buildSearchLikePatterns(query: string): string[] {
  const seen = new Set<string>();
  const patterns: string[] = [];
  for (const rawToken of query.trim().split(/\s+/)) {
    const normalized = rawToken.toLowerCase();
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    patterns.push(`%${escapeLikePattern(normalized)}%`);
    if (patterns.length >= MAX_SEARCH_TOKENS) {
      break;
    }
  }
  return patterns;
}

const STORY_LINK_SELECT = {
  id: true,
  title: true,
  digest: { select: { digestDate: true } },
} satisfies Prisma.StorySelect;

type StoryLinkRecord = Prisma.StoryGetPayload<{
  select: typeof STORY_LINK_SELECT;
}>;

const STORY_DETAIL_SELECT = {
  id: true,
  title: true,
  summary: true,
  keyPoints: true,
  brief: true,
  perspectiveComparison: true,
  sourceCount: true,
  whatsNew: true,
  updatedAt: true,
  digest: { select: { digestDate: true } },
  customDigest: { select: { dateWib: true, subject: true } },
  subject: { select: { id: true, title: true } },
  topic: { select: { id: true, slug: true, name: true } },
  previousStory: { select: STORY_LINK_SELECT },
  nextStory: { select: STORY_LINK_SELECT },
  sourceArticles: {
    select: {
      id: true,
      sourceName: true,
      title: true,
      canonicalUrl: true,
      imageUrl: true,
      isExcerptOnly: true,
      publishedAt: true,
    },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
  },
} satisfies Prisma.StorySelect;

interface TimelineCteRow {
  id: string;
  digestDate: string;
  title: string;
  whatsNew: string | null;
  sourceCount: number;
  offset: number;
}

function requireStoryIdParam(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new AppError(404, "NOT_FOUND", "Story not found");
  }
  return raw;
}

function toStoryLink(link: StoryLinkRecord | null) {
  if (!link) {
    return null;
  }
  return {
    id: link.id,
    digestDate: storyDateOf(link),
    title: link.title,
  };
}

function sliceCentredTimeline(
  rows: readonly TimelineCteRow[],
  currentId: string,
): TimelineCteRow[] {
  const seen = new Set<string>();
  const uniqueRows: TimelineCteRow[] = [];
  for (const row of rows) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      uniqueRows.push(row);
    }
  }

  if (uniqueRows.length <= MAX_TIMELINE_ENTRIES) {
    return uniqueRows;
  }

  const currentIdx = uniqueRows.findIndex((row) => row.id === currentId);
  if (currentIdx === -1) {
    return uniqueRows.slice(0, MAX_TIMELINE_ENTRIES);
  }

  const halfBefore = Math.floor((MAX_TIMELINE_ENTRIES - 1) / 2);
  const maxStart = uniqueRows.length - MAX_TIMELINE_ENTRIES;
  const start = Math.max(0, Math.min(currentIdx - halfBefore, maxStart));
  return uniqueRows.slice(start, start + MAX_TIMELINE_ENTRIES);
}

/**
 * Upserts the User's ReadingHistory row for a Story. Never throws: a failure
 * here must not break reading the Story itself.
 */
async function recordReadingHistory(
  deps: Pick<StoriesRouterDeps, "prisma" | "now" | "logger">,
  userId: string,
  storyId: string,
): Promise<void> {
  const readAt = deps.now();
  try {
    await deps.prisma.readingHistory.upsert({
      where: { userId_storyId: { userId, storyId } },
      create: { userId, storyId, firstReadAt: readAt, lastReadAt: readAt },
      update: { lastReadAt: readAt },
    });
  } catch (err: unknown) {
    deps.logger.error("Failed to record ReadingHistory", {
      storyId,
      errorName: err instanceof Error ? err.name : "UnknownError",
    });
  }
}

/**
 * A Subject Story has no Storyline (ADR-0017), so its timeline is the Story
 * alone. Empty when `id` is not a Subject Story.
 */
async function findSubjectStoryTimeline(
  prisma: PrismaClient,
  id: string,
): Promise<TimelineCteRow[]> {
  const story = await prisma.story.findFirst({
    where: { id, subjectId: { not: null } },
    select: {
      id: true,
      title: true,
      whatsNew: true,
      sourceCount: true,
      updatedAt: true,
      digest: { select: { digestDate: true } },
      subject: { select: { id: true } },
    },
  });
  if (!story) {
    return [];
  }
  return [
    {
      id: story.id,
      digestDate: storyDateOf(story),
      title: story.title,
      whatsNew: story.whatsNew,
      sourceCount: story.sourceCount,
      offset: 0,
    },
  ];
}

/** READY Subjects whose title contains every search token, newest first. */
async function findSubjectsByTitle(
  prisma: PrismaClient,
  likePatterns: readonly string[],
  now: Date,
) {
  const titleMatchesAll = Prisma.join(
    likePatterns.map(
      (pattern) => Prisma.sql`sub."title" ILIKE ${pattern} ESCAPE '\\'`,
    ),
    " AND ",
  );
  const idRows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT sub."id"
    FROM "Subject" sub
    WHERE sub."status" = 'READY' AND ${titleMatchesAll}
    ORDER BY sub."lastCollectedAt" DESC NULLS LAST, sub."id" ASC
    LIMIT ${MAX_SEARCH_SUBJECTS}
  `);
  if (idRows.length === 0) {
    return [];
  }
  const ids = idRows.map((row) => row.id);
  const rows = await prisma.subject.findMany({
    where: { id: { in: ids } },
    select: SUBJECT_SUMMARY_SELECT,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [toSubjectSummary(row, now)] : [];
  });
}

/**
 * Whether the search page may offer to create a Subject (ADR-0017): web
 * search and the Subject LLM are configured and today's WIB job ceiling is
 * not reached. `quota` is the caller's DailyQuota, null for a Guest.
 */
async function readSubjectCreation(
  deps: Pick<
    StoriesRouterDeps,
    | "prisma"
    | "dailyQuotaLimit"
    | "unlimitedQuotaEmails"
    | "subjectConfig"
    | "subjectsConfigured"
  >,
  authUser: { id: string; email: string } | undefined,
  now: Date,
) {
  const [available, quota] = await Promise.all([
    deps.subjectsConfigured
      ? countSubjectJobsToday(deps.prisma, now).then(
          (jobs) => jobs < deps.subjectConfig.dailyJobCeiling,
        )
      : false,
    authUser
      ? getUserQuotaStatus(
          deps.prisma,
          authUser.id,
          deps.dailyQuotaLimit,
          now,
          hasUnlimitedQuota(deps.unlimitedQuotaEmails, authUser.email),
        )
      : null,
  ]);
  return { quotaCost: deps.subjectConfig.quotaCost, available, quota };
}

export function createStoriesRouter(deps: StoriesRouterDeps): Router {
  const router = Router();

  router.get("/", deps.optionalAuth, async (req, res) => {
    const parsed = searchStoriesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid story search query parameters",
        z.flattenError(parsed.error),
      );
    }

    const { q, topic } = parsed.data;
    const { page, limit, skip } = resolvePaging(parsed.data);
    const likePatterns = buildSearchLikePatterns(q);

    const tsvExpr = Prisma.sql`(setweight(to_tsvector('indonesian', coalesce(s."title", '')), 'A') || setweight(to_tsvector('indonesian', coalesce(s."summary", '')), 'B'))`;
    const ilikeMatchAll = Prisma.join(
      likePatterns.map(
        (pattern) =>
          Prisma.sql`(s."title" ILIKE ${pattern} ESCAPE '\\' OR s."summary" ILIKE ${pattern} ESCAPE '\\')`,
      ),
      " AND ",
    );
    const titleIlikeAll = Prisma.join(
      likePatterns.map(
        (pattern) => Prisma.sql`s."title" ILIKE ${pattern} ESCAPE '\\'`,
      ),
      " AND ",
    );

    const topicJoin =
      topic !== undefined
        ? Prisma.sql`JOIN "Topic" t ON t."id" = s."topicId"`
        : Prisma.empty;
    const topicCondition =
      topic !== undefined ? Prisma.sql`AND t."slug" = ${topic}` : Prisma.empty;

    // Digest and Subject Stories are public; Custom Digest Stories never
    // appear in search. A Topic filter drops Subject Stories (no Topic).
    const fromAndWhere = Prisma.sql`
      FROM "Story" s
      LEFT JOIN "Digest" d ON d."id" = s."digestId"
      ${topicJoin}
      CROSS JOIN (SELECT websearch_to_tsquery('indonesian', ${q}) AS query) tsq
      WHERE (s."digestId" IS NOT NULL OR s."subjectId" IS NOT NULL)
      AND (
        (numnode(tsq.query) > 0 AND ${tsvExpr} @@ tsq.query)
        OR (${ilikeMatchAll})
      )
      ${topicCondition}
    `;
    // The Story's WIB date, as `storyDateOf` gives it: the Digest's date, or
    // the WIB date of `updatedAt` for a Subject Story.
    const storyDateExpr = Prisma.sql`COALESCE(d."digestDate", to_char(s."updatedAt" + make_interval(secs => ${WIB_OFFSET_MS / 1000}), 'YYYY-MM-DD'))`;

    const [countRows, idRows] = await Promise.all([
      deps.prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS total
        ${fromAndWhere}
      `),
      deps.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT s."id"
        ${fromAndWhere}
        ORDER BY
          CASE
            WHEN (numnode(tsq.query) > 0 AND to_tsvector('indonesian', coalesce(s."title", '')) @@ tsq.query)
              OR (${titleIlikeAll})
            THEN 1
            ELSE 0
          END DESC,
          CASE
            WHEN numnode(tsq.query) > 0 AND ${tsvExpr} @@ tsq.query
            THEN ts_rank_cd(${tsvExpr}, tsq.query)
            ELSE 0
          END DESC,
          ${storyDateExpr} DESC,
          s."updatedAt" DESC,
          s."id" ASC
        LIMIT ${limit}
        OFFSET ${skip}
      `),
    ]);

    const total = Number(countRows[0]?.total ?? 0);
    const ids = idRows.map((row) => row.id);

    let items: ReturnType<typeof toStoryCard>[] = [];
    if (ids.length > 0) {
      const [stories, bookmarkedIds] = await Promise.all([
        deps.prisma.story.findMany({
          where: { id: { in: ids } },
          select: STORY_CARD_SELECT,
        }),
        findBookmarkedStoryIds(deps.prisma, req.authUser?.id, ids),
      ]);
      const storyById = new Map(stories.map((story) => [story.id, story]));
      items = ids.flatMap((id) => {
        const story = storyById.get(id);
        return story ? [toStoryCard(story, bookmarkedIds.has(story.id))] : [];
      });
    }

    const now = deps.now();
    const [subjects, subjectCreation] = await Promise.all([
      findSubjectsByTitle(deps.prisma, likePatterns, now),
      readSubjectCreation(deps, req.authUser, now),
    ]);

    res.status(200).json(
      ok({
        items,
        pagination: buildPagination(page, limit, total),
        subjects,
        subjectCreation,
      }),
    );
  });

  router.get("/:id/timeline", deps.optionalAuth, async (req, res) => {
    const id = requireStoryIdParam(req.params["id"]);

    const rows = await deps.prisma.$queryRaw<TimelineCteRow[]>`
      WITH RECURSIVE
        ancestors AS (
          SELECT
            s."id",
            d."digestDate",
            s."title",
            s."whatsNew",
            s."sourceCount",
            s."previousStoryId",
            0 AS depth,
            ARRAY[s."id"] AS visited
          FROM "Story" s
          JOIN "Digest" d ON d."id" = s."digestId"
          WHERE s."id" = ${id}
          UNION ALL
          SELECT
            p."id",
            d."digestDate",
            p."title",
            p."whatsNew",
            p."sourceCount",
            p."previousStoryId",
            a.depth + 1,
            a.visited || p."id"
          FROM "Story" p
          JOIN "Digest" d ON d."id" = p."digestId"
          JOIN ancestors a ON p."id" = a."previousStoryId"
          WHERE a.depth < ${MAX_WALK_STEPS}
            AND NOT (p."id" = ANY(a.visited))
        ),
        descendants AS (
          SELECT
            s."id",
            d."digestDate",
            s."title",
            s."whatsNew",
            s."sourceCount",
            0 AS depth,
            ARRAY[s."id"] AS visited
          FROM "Story" s
          JOIN "Digest" d ON d."id" = s."digestId"
          WHERE s."id" = ${id}
          UNION ALL
          SELECT
            c."id",
            d."digestDate",
            c."title",
            c."whatsNew",
            c."sourceCount",
            descendants.depth + 1,
            descendants.visited || c."id"
          FROM "Story" c
          JOIN "Digest" d ON d."id" = c."digestId"
          JOIN descendants ON c."previousStoryId" = descendants."id"
          WHERE descendants.depth < ${MAX_WALK_STEPS}
            AND NOT (c."id" = ANY(descendants.visited))
        ),
        combined AS (
          SELECT "id", "digestDate", "title", "whatsNew", "sourceCount", -depth AS "offset"
          FROM ancestors
          UNION ALL
          SELECT "id", "digestDate", "title", "whatsNew", "sourceCount", depth AS "offset"
          FROM descendants
          WHERE depth > 0
        )
      SELECT "id", "digestDate", "title", "whatsNew", "sourceCount", "offset"
      FROM combined
      ORDER BY "offset" ASC
    `;

    if (rows.length === 0) {
      rows.push(...(await findSubjectStoryTimeline(deps.prisma, id)));
    }
    if (rows.length === 0) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    const windowed = sliceCentredTimeline(rows, id);
    let readIds = new Set<string>();
    const userId = req.authUser?.id;
    if (userId) {
      const readRows = await deps.prisma.readingHistory.findMany({
        where: {
          userId,
          storyId: { in: windowed.map((entry) => entry.id) },
        },
        select: { storyId: true },
      });
      readIds = new Set(readRows.map((row) => row.storyId));
    }

    res.status(200).json(
      ok(
        windowed.map((entry) => ({
          id: entry.id,
          digestDate: entry.digestDate,
          title: entry.title,
          whatsNew: entry.whatsNew,
          sourceCount: Number(entry.sourceCount),
          isCurrent: entry.id === id,
          isRead: readIds.has(entry.id),
        })),
      ),
    );
  });

  router.get("/:id", deps.optionalAuth, async (req, res) => {
    const id = requireStoryIdParam(req.params["id"]);

    const story = await deps.prisma.story.findFirst({
      where: { id, ...visibleStoryWhere(req.authUser?.id, deps.now()) },
      select: STORY_DETAIL_SELECT,
    });

    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    let isBookmarked = false;
    const userId = req.authUser?.id;
    if (userId) {
      const [bookmark] = await Promise.all([
        deps.prisma.bookmark.findUnique({
          where: { userId_storyId: { userId, storyId: story.id } },
          select: { storyId: true },
        }),
        recordReadingHistory(deps, userId, story.id),
      ]);
      isBookmarked = bookmark !== null;
    }

    res.status(200).json(
      ok({
        id: story.id,
        digestDate: storyDateOf(story),
        title: story.title,
        summary: story.summary,
        keyPoints: story.keyPoints,
        brief: parseStoredStoryBrief(story.brief),
        perspectiveComparison: story.perspectiveComparison,
        whatsNew: story.whatsNew,
        previousStory: toStoryLink(story.previousStory),
        nextStory: toStoryLink(story.nextStory),
        topic: story.topic,
        customTopic: story.customDigest?.subject ?? null,
        subject: story.subject,
        sourceCount: story.sourceCount,
        imageUrl:
          story.sourceArticles.find((a) => a.imageUrl !== null)?.imageUrl ??
          null,
        sourceArticles: story.sourceArticles.map((article) => ({
          id: article.id,
          sourceName: article.sourceName,
          title: article.title,
          url: article.canonicalUrl,
          imageUrl: article.imageUrl,
          isExcerptOnly: article.isExcerptOnly,
          publishedAt: article.publishedAt,
        })),
        isBookmarked,
        updatedAt: story.updatedAt,
      }),
    );
  });

  return router;
}
