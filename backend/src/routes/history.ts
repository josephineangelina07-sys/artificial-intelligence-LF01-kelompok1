import { Router } from "express";
import { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import {
  buildPagination,
  findBookmarkedStoryIds,
  positiveIntStringSchema,
  resolvePaging,
  STORY_CARD_SELECT,
  toStoryCard,
  visibleStoryWhere,
} from "../lib/storyCard.js";
import { isValidCalendarDate, WIB_OFFSET_MS } from "../lib/wib.js";

export interface HistoryRouterDeps {
  prisma: PrismaClient;
  now: () => Date;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const listHistoryQuerySchema = z.object({
  date: z
    .string()
    .refine(isValidCalendarDate, {
      message: "Invalid date format; expected YYYY-MM-DD",
    })
    .optional(),
  page: positiveIntStringSchema.optional(),
  limit: positiveIntStringSchema.optional(),
});

/** UTC instants bounding one WIB calendar day: [00:00 WIB, next 00:00 WIB). */
function wibDayRange(date: string): { gte: Date; lt: Date } {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const start = Date.UTC(year, month - 1, day) - WIB_OFFSET_MS;
  return { gte: new Date(start), lt: new Date(start + ONE_DAY_MS) };
}

/** Mounted behind `requireAuth`, so `req.authUser` is always set. */
export function createHistoryRouter(deps: HistoryRouterDeps): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const userId = req.authUser!.id;
    const parsed = listHistoryQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid history query parameters",
        z.flattenError(parsed.error),
      );
    }

    const { page, limit, skip } = resolvePaging(parsed.data);
    const where: Prisma.ReadingHistoryWhereInput = {
      userId,
      // An expired Custom Digest's Stories vanish before they are deleted.
      story: visibleStoryWhere(userId, deps.now()),
      ...(parsed.data.date !== undefined
        ? { lastReadAt: wibDayRange(parsed.data.date) }
        : {}),
    };

    const [total, rows] = await Promise.all([
      deps.prisma.readingHistory.count({ where }),
      deps.prisma.readingHistory.findMany({
        where,
        orderBy: [{ lastReadAt: "desc" }, { storyId: "asc" }],
        skip,
        take: limit,
        select: { lastReadAt: true, story: { select: STORY_CARD_SELECT } },
      }),
    ]);

    const bookmarkedIds = await findBookmarkedStoryIds(
      deps.prisma,
      userId,
      rows.map((row) => row.story.id),
    );

    res.status(200).json(
      ok({
        items: rows.map((row) => ({
          ...toStoryCard(row.story, bookmarkedIds.has(row.story.id)),
          lastReadAt: row.lastReadAt,
        })),
        pagination: buildPagination(page, limit, total),
      }),
    );
  });

  return router;
}
