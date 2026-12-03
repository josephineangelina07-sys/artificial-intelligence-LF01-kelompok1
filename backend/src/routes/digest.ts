import { Router } from "express";
import { z } from "zod";
import { CANONICAL_TOPIC_SLUGS } from "../db/seedTopics.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import { getWibDateString, isValidCalendarDate } from "../lib/wib.js";

export const DEFAULT_DIGEST_PAGE = 1;
export const DEFAULT_DIGEST_LIMIT = 20;
export const MAX_DIGEST_LIMIT = 30;

export interface DigestRouterDeps {
  prisma: PrismaClient;
  now: () => Date;
}

const positiveIntStringSchema = z
  .string()
  .regex(/^[1-9]\d*$/, "Must be a positive integer")
  .transform((val) => Number(val))
  .refine((val) => Number.isSafeInteger(val), "Integer out of range");

const digestQuerySchema = z.object({
  date: z
    .string()
    .refine(isValidCalendarDate, {
      message: "Invalid date format; expected YYYY-MM-DD",
    })
    .optional(),
  topic: z.enum(CANONICAL_TOPIC_SLUGS).optional(),
  personalized: z.enum(["true", "false"]).optional(),
  page: positiveIntStringSchema.optional(),
  limit: positiveIntStringSchema.optional(),
});

const STORY_DIGEST_SELECT = {
  id: true,
  title: true,
  summary: true,
  sourceCount: true,
  updatedAt: true,
  topic: { select: { id: true, slug: true, name: true } },
  sourceArticles: {
    select: { sourceName: true },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
  },
} satisfies Prisma.StorySelect;

export function createDigestRouter(deps: DigestRouterDeps): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const parsed = digestQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid digest query parameters",
        z.flattenError(parsed.error),
      );
    }

    const { date, topic, personalized } = parsed.data;
    const page = parsed.data.page ?? DEFAULT_DIGEST_PAGE;
    const limit = Math.min(
      parsed.data.limit ?? DEFAULT_DIGEST_LIMIT,
      MAX_DIGEST_LIMIT,
    );

    const digestSelect = {
      id: true,
      digestDate: true,
      updatedAt: true,
    } as const;

    let digest: { id: string; digestDate: string; updatedAt: Date } | null;

    if (date !== undefined) {
      digest = await deps.prisma.digest.findUnique({
        where: { digestDate: date },
        select: digestSelect,
      });

      if (!digest) {
        res.status(200).json(
          ok({
            digestDate: date,
            updatedAt: null,
            items: [],
            pagination: {
              page,
              limit,
              total: 0,
              totalPages: 0,
            },
          }),
        );
        return;
      }
    } else {
      const todayWib = getWibDateString(deps.now());
      digest =
        (await deps.prisma.digest.findUnique({
          where: { digestDate: todayWib },
          select: digestSelect,
        })) ??
        (await deps.prisma.digest.findFirst({
          orderBy: { digestDate: "desc" },
          select: digestSelect,
        }));

      if (!digest) {
        res.status(200).json(
          ok({
            digestDate: null,
            updatedAt: null,
            items: [],
            pagination: {
              page,
              limit,
              total: 0,
              totalPages: 0,
            },
          }),
        );
        return;
      }
    }

    let topicFilter: Prisma.StoryWhereInput = {};
    if (topic !== undefined) {
      topicFilter = { topic: { slug: topic } };
    } else if (personalized === "true" && req.authUser) {
      const userTopics = await deps.prisma.userTopic.findMany({
        where: { userId: req.authUser.id },
        select: { topicId: true },
      });
      if (userTopics.length > 0) {
        topicFilter = {
          topicId: { in: userTopics.map((ut) => ut.topicId) },
        };
      }
    }

    const baseWhere: Prisma.StoryWhereInput = {
      digestId: digest.id,
      ...topicFilter,
    };

    const [multiCount, singleCount] = await Promise.all([
      deps.prisma.story.count({
        where: { ...baseWhere, sourceCount: { gte: 2 } },
      }),
      deps.prisma.story.count({
        where: { ...baseWhere, sourceCount: { lt: 2 } },
      }),
    ]);

    const total = multiCount + singleCount;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    const offset = (page - 1) * limit;

    const multiSkip = Math.min(offset, multiCount);
    const multiTake = Math.max(0, Math.min(limit, multiCount - offset));
    const remainingTake = limit - multiTake;
    const singleSkip = Math.max(0, offset - multiCount);
    const singleTake = Math.max(
      0,
      Math.min(remainingTake, singleCount - singleSkip),
    );

    const storyOrderBy = [
      { updatedAt: "desc" as const },
      { id: "asc" as const },
    ];

    const [multiStories, singleStories] = await Promise.all([
      multiTake > 0
        ? deps.prisma.story.findMany({
            where: { ...baseWhere, sourceCount: { gte: 2 } },
            orderBy: storyOrderBy,
            skip: multiSkip,
            take: multiTake,
            select: STORY_DIGEST_SELECT,
          })
        : Promise.resolve([]),
      singleTake > 0
        ? deps.prisma.story.findMany({
            where: { ...baseWhere, sourceCount: { lt: 2 } },
            orderBy: storyOrderBy,
            skip: singleSkip,
            take: singleTake,
            select: STORY_DIGEST_SELECT,
          })
        : Promise.resolve([]),
    ]);

    const items = [...multiStories, ...singleStories].map((story) => ({
      id: story.id,
      digestDate: digest.digestDate,
      title: story.title,
      summary: story.summary,
      topic: story.topic,
      sourceCount: story.sourceCount,
      sourceNames: Array.from(
        new Set(story.sourceArticles.map((a) => a.sourceName)),
      ).sort(),
      isBookmarked: false,
      updatedAt: story.updatedAt,
    }));

    res.status(200).json(
      ok({
        digestDate: digest.digestDate,
        updatedAt: digest.updatedAt,
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages,
        },
      }),
    );
  });

  return router;
}
