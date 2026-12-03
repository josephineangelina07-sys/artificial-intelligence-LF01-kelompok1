import { Router } from "express";
import { z } from "zod";
import { CANONICAL_TOPIC_SLUGS } from "../db/seedTopics.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import { buildQuotaStatus, getWibDateString } from "../lib/quota.js";

export interface UsersRouterDeps {
  prisma: PrismaClient;
  dailyQuotaLimit: number;
  now: () => Date;
}

const TOPIC_SELECT = {
  id: true,
  slug: true,
  name: true,
  isCustom: true,
  createdAt: true,
} as const;

const updateTopicsSchema = z.object({
  topicSlugs: z.array(z.enum(CANONICAL_TOPIC_SLUGS)),
});

export function createUsersRouter(deps: UsersRouterDeps): Router {
  const router = Router();

  router.get("/me", async (req, res) => {
    const authUser = req.authUser!;
    const currentNow = deps.now();
    const dateWib = getWibDateString(currentNow);

    const [userTopics, dailyQuota] = await Promise.all([
      deps.prisma.userTopic.findMany({
        where: { userId: authUser.id },
        orderBy: { topic: { slug: "asc" } },
        select: { topic: { select: TOPIC_SELECT } },
      }),
      deps.prisma.dailyQuota.findUnique({
        where: {
          userId_dateWib: {
            userId: authUser.id,
            dateWib,
          },
        },
        select: { usedCount: true },
      }),
    ]);

    const used = dailyQuota?.usedCount ?? 0;

    res.status(200).json(
      ok({
        id: authUser.id,
        email: authUser.email,
        displayName: authUser.displayName,
        createdAt: authUser.createdAt,
        updatedAt: authUser.updatedAt,
        topics: userTopics.map((ut) => ut.topic),
        quota: buildQuotaStatus(used, deps.dailyQuotaLimit, currentNow),
      }),
    );
  });

  router.patch("/me/topics", async (req, res) => {
    const authUser = req.authUser!;
    const parsed = updateTopicsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid topic preferences",
        z.flattenError(parsed.error),
      );
    }

    const uniqueSlugs = Array.from(new Set(parsed.data.topicSlugs));

    const topics = await deps.prisma.$transaction(async (tx) => {
      const matchedTopics =
        uniqueSlugs.length > 0
          ? await tx.topic.findMany({
              where: {
                slug: { in: uniqueSlugs },
                isCustom: false,
              },
              orderBy: { slug: "asc" },
              select: TOPIC_SELECT,
            })
          : [];

      if (matchedTopics.length !== uniqueSlugs.length) {
        throw new Error(
          "Canonical topics missing from database; run seed before updating preferences",
        );
      }

      await tx.userTopic.deleteMany({
        where: { userId: authUser.id },
      });

      if (matchedTopics.length > 0) {
        await tx.userTopic.createMany({
          data: matchedTopics.map((topic) => ({
            userId: authUser.id,
            topicId: topic.id,
          })),
        });
      }

      return matchedTopics;
    });

    res.status(200).json(ok({ topics }));
  });

  return router;
}
