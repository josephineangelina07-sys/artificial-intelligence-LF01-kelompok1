import { Router, type RequestHandler } from "express";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";

export interface StoriesRouterDeps {
  prisma: PrismaClient;
  optionalAuth: RequestHandler;
}

const STORY_DETAIL_SELECT = {
  id: true,
  title: true,
  summary: true,
  keyPoints: true,
  perspectiveComparison: true,
  sourceCount: true,
  updatedAt: true,
  digest: { select: { digestDate: true } },
  topic: { select: { id: true, slug: true, name: true } },
  sourceArticles: {
    select: {
      id: true,
      sourceName: true,
      title: true,
      canonicalUrl: true,
      isExcerptOnly: true,
      publishedAt: true,
    },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
  },
} satisfies Prisma.StorySelect;

export function createStoriesRouter(deps: StoriesRouterDeps): Router {
  const router = Router();

  router.get("/:id", deps.optionalAuth, async (req, res) => {
    const id = req.params["id"];
    if (typeof id !== "string" || id.trim() === "") {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    const story = await deps.prisma.story.findUnique({
      where: { id },
      select: STORY_DETAIL_SELECT,
    });

    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    res.status(200).json(
      ok({
        id: story.id,
        digestDate: story.digest.digestDate,
        title: story.title,
        summary: story.summary,
        keyPoints: story.keyPoints,
        perspectiveComparison: story.perspectiveComparison,
        topic: story.topic,
        sourceCount: story.sourceCount,
        sourceArticles: story.sourceArticles.map((article) => ({
          id: article.id,
          sourceName: article.sourceName,
          title: article.title,
          url: article.canonicalUrl,
          isExcerptOnly: article.isExcerptOnly,
          publishedAt: article.publishedAt,
        })),
        isBookmarked: false,
        updatedAt: story.updatedAt,
      }),
    );
  });

  return router;
}
