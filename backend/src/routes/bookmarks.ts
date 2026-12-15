import { Router } from "express";
import { z } from "zod";
import { CANONICAL_TOPIC_SLUGS } from "../db/seedTopics.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import {
  buildPagination,
  positiveIntStringSchema,
  resolvePaging,
  STORY_CARD_SELECT,
  toStoryCard,
  visibleStoryWhere,
} from "../lib/storyCard.js";

export interface BookmarksRouterDeps {
  prisma: PrismaClient;
  now: () => Date;
}

const listBookmarksQuerySchema = z.object({
  topic: z.enum(CANONICAL_TOPIC_SLUGS).optional(),
  page: positiveIntStringSchema.optional(),
  limit: positiveIntStringSchema.optional(),
});

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}

async function requireStoryId(
  prisma: PrismaClient,
  rawStoryId: unknown,
  userId: string,
  now: Date,
): Promise<string> {
  if (typeof rawStoryId !== "string" || rawStoryId.trim() === "") {
    throw new AppError(404, "NOT_FOUND", "Story not found");
  }
  const story = await prisma.story.findFirst({
    where: { id: rawStoryId, ...visibleStoryWhere(userId, now) },
    select: { id: true },
  });
  if (!story) {
    throw new AppError(404, "NOT_FOUND", "Story not found");
  }
  return story.id;
}

/** Mounted behind `requireAuth`, so `req.authUser` is always set. */
export function createBookmarksRouter(deps: BookmarksRouterDeps): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const userId = req.authUser!.id;
    const parsed = listBookmarksQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid bookmark query parameters",
        z.flattenError(parsed.error),
      );
    }

    const { page, limit, skip } = resolvePaging(parsed.data);
    const where: Prisma.BookmarkWhereInput = {
      userId,
      // An expired Custom Digest's Stories vanish before they are deleted.
      story: {
        ...visibleStoryWhere(userId, deps.now()),
        ...(parsed.data.topic !== undefined
          ? { topic: { slug: parsed.data.topic } }
          : {}),
      },
    };

    const [total, bookmarks] = await Promise.all([
      deps.prisma.bookmark.count({ where }),
      deps.prisma.bookmark.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { storyId: "asc" }],
        skip,
        take: limit,
        select: { createdAt: true, story: { select: STORY_CARD_SELECT } },
      }),
    ]);

    res.status(200).json(
      ok({
        items: bookmarks.map((bookmark) => ({
          ...toStoryCard(bookmark.story, true),
          bookmarkedAt: bookmark.createdAt,
        })),
        pagination: buildPagination(page, limit, total),
      }),
    );
  });

  router.post("/:storyId", async (req, res) => {
    const userId = req.authUser!.id;
    const storyId = await requireStoryId(
      deps.prisma,
      req.params["storyId"],
      userId,
      deps.now(),
    );

    const existing = await deps.prisma.bookmark.findUnique({
      where: { userId_storyId: { userId, storyId } },
      select: { createdAt: true },
    });
    if (existing) {
      res
        .status(200)
        .json(
          ok({ storyId, isBookmarked: true, bookmarkedAt: existing.createdAt }),
        );
      return;
    }

    try {
      const created = await deps.prisma.bookmark.create({
        data: { userId, storyId },
        select: { createdAt: true },
      });
      res
        .status(201)
        .json(
          ok({ storyId, isBookmarked: true, bookmarkedAt: created.createdAt }),
        );
    } catch (err: unknown) {
      if (!isPrismaUniqueViolation(err)) {
        throw err;
      }
      // A concurrent request created it first: same idempotent result.
      const raced = await deps.prisma.bookmark.findUniqueOrThrow({
        where: { userId_storyId: { userId, storyId } },
        select: { createdAt: true },
      });
      res
        .status(200)
        .json(
          ok({ storyId, isBookmarked: true, bookmarkedAt: raced.createdAt }),
        );
    }
  });

  router.delete("/:storyId", async (req, res) => {
    const userId = req.authUser!.id;
    const storyId = await requireStoryId(
      deps.prisma,
      req.params["storyId"],
      userId,
      deps.now(),
    );

    const { count } = await deps.prisma.bookmark.deleteMany({
      where: { userId, storyId },
    });

    res.status(200).json(ok({ storyId, removed: count > 0 }));
  });

  return router;
}
