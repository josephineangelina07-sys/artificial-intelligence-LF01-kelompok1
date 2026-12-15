import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import {
  CUSTOM_DIGEST_LEASE_MS,
  CUSTOM_TOPIC_MAX_LENGTH,
  CUSTOM_TOPIC_MIN_LENGTH,
  normalizeCustomTopicSubject,
  type CustomDigestConfig,
} from "../lib/customDigest/config.js";
import {
  failAbandonedCustomDigests,
  runCustomDigest,
  type RunCustomDigestDeps,
} from "../lib/customDigest/pipeline.js";
import { AppError, ok } from "../lib/envelope.js";
import type { WebSearcher } from "../lib/factCheck/tavily.js";
import type { ArticleExtractor } from "../lib/ingest/adapters.js";
import type { CustomTopicSynthesizer } from "../lib/ingest/openrouter.js";
import type { Logger } from "../lib/logger.js";
import {
  getUserQuotaStatus,
  getWibDateString,
  hasUnlimitedQuota,
  refundDailyQuota,
  reserveDailyQuota,
} from "../lib/quota.js";
import {
  findBookmarkedStoryIds,
  STORY_CARD_SELECT,
  toStoryCard,
} from "../lib/storyCard.js";

const DAY_MS = 24 * 60 * 60_000;
const IN_PROGRESS = ["REQUESTED", "COLLECTING", "SYNTHESISING"] as const;

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}
const MAX_LISTED = 100;

export interface CustomDigestsRouterDeps {
  prisma: PrismaClient;
  logger: Logger;
  requireAuth: RequestHandler;
  dailyQuotaLimit: number;
  unlimitedQuotaEmails: ReadonlySet<string>;
  /** `null` switches Custom Topics off. */
  webSearcher: WebSearcher | null;
  articleExtractor: ArticleExtractor;
  customTopicSynthesizer: CustomTopicSynthesizer;
  now: () => Date;
  config: CustomDigestConfig;
}

const requestSchema = z.object({
  subject: z
    .string()
    .transform(normalizeCustomTopicSubject)
    .pipe(z.string().min(CUSTOM_TOPIC_MIN_LENGTH).max(CUSTOM_TOPIC_MAX_LENGTH)),
});

const CUSTOM_DIGEST_SELECT = {
  id: true,
  subject: true,
  dateWib: true,
  requestedAt: true,
  status: true,
  failureReason: true,
  unitsCharged: true,
  refunded: true,
  expiresAt: true,
  _count: { select: { stories: true } },
} as const;

type CustomDigestRow = {
  id: string;
  subject: string;
  dateWib: string;
  requestedAt: Date;
  status: string;
  failureReason: string | null;
  unitsCharged: number;
  refunded: boolean;
  expiresAt: Date;
  _count: { stories: number };
};

function toCustomDigestSummary(row: CustomDigestRow) {
  return {
    id: row.id,
    subject: row.subject,
    date: row.dateWib,
    requestedAt: row.requestedAt,
    status: row.status,
    failureReason: row.failureReason,
    unitsCharged: row.unitsCharged,
    refunded: row.refunded,
    expiresAt: row.expiresAt,
    storyCount: row._count.stories,
  };
}

/** Private, paid Custom Digests for Custom Topics (ADR-0015). */
export function createCustomDigestsRouter(
  deps: CustomDigestsRouterDeps,
): Router {
  const router = Router();
  router.use(deps.requireAuth);

  const quotaOf = (userId: string, email: string) =>
    getUserQuotaStatus(
      deps.prisma,
      userId,
      deps.dailyQuotaLimit,
      deps.now(),
      hasUnlimitedQuota(deps.unlimitedQuotaEmails, email),
    );

  // A request whose runner stopped is failed and refunded on the owner's
  // next read, so it never blocks them for longer than its lease.
  const sweep = (userId: string) =>
    failAbandonedCustomDigests(
      { prisma: deps.prisma, logger: deps.logger, now: deps.now },
      userId,
    );

  router.get("/", async (req, res) => {
    const authUser = req.authUser!;
    await sweep(authUser.id);
    const [rows, quota] = await Promise.all([
      deps.prisma.customDigest.findMany({
        where: { userId: authUser.id, expiresAt: { gt: deps.now() } },
        orderBy: [{ requestedAt: "desc" }, { id: "asc" }],
        take: MAX_LISTED,
        select: CUSTOM_DIGEST_SELECT,
      }),
      quotaOf(authUser.id, authUser.email),
    ]);
    res.status(200).json(
      ok({
        items: rows.map(toCustomDigestSummary),
        quotaCost: deps.config.quotaCost,
        available: deps.webSearcher !== null,
        quota,
      }),
    );
  });

  router.get("/:id", async (req, res) => {
    const authUser = req.authUser!;
    const id = req.params["id"];
    await sweep(authUser.id);
    const row = await deps.prisma.customDigest.findFirst({
      where: { id, userId: authUser.id, expiresAt: { gt: deps.now() } },
      select: {
        ...CUSTOM_DIGEST_SELECT,
        stories: {
          orderBy: [{ sourceCount: "desc" }, { createdAt: "asc" }],
          select: STORY_CARD_SELECT,
        },
      },
    });
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Custom Digest not found");
    }
    const bookmarked = await findBookmarkedStoryIds(
      deps.prisma,
      authUser.id,
      row.stories.map((story) => story.id),
    );
    res.status(200).json(
      ok({
        ...toCustomDigestSummary(row),
        stories: row.stories.map((story) =>
          toStoryCard(story, bookmarked.has(story.id)),
        ),
      }),
    );
  });

  router.post("/", async (req, res) => {
    const authUser = req.authUser!;
    const webSearcher = deps.webSearcher;
    if (!webSearcher) {
      throw new AppError(
        503,
        "FEATURE_UNAVAILABLE",
        "Custom Topics are not available",
      );
    }

    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Subject must be ${CUSTOM_TOPIC_MIN_LENGTH}-${CUSTOM_TOPIC_MAX_LENGTH} characters`,
        z.flattenError(parsed.error),
      );
    }
    const { subject } = parsed.data;
    await sweep(authUser.id);

    const conflict = async () => {
      const running = await deps.prisma.customDigest.findFirst({
        where: { userId: authUser.id, status: { in: [...IN_PROGRESS] } },
        select: CUSTOM_DIGEST_SELECT,
      });
      return new AppError(
        409,
        "CONFLICT",
        "A Custom Digest is already in progress",
        running ? { customDigest: toCustomDigestSummary(running) } : undefined,
      );
    };
    const inProgress = await deps.prisma.customDigest.count({
      where: { userId: authUser.id, status: { in: [...IN_PROGRESS] } },
    });
    if (inProgress > 0) {
      throw await conflict();
    }
    const requestedAt = deps.now();

    const unlimited = hasUnlimitedQuota(
      deps.unlimitedQuotaEmails,
      authUser.email,
    );
    let unitsCharged = 0;
    if (unlimited) {
      deps.logger.info("Unlimited DailyQuota used", {
        userId: authUser.id,
        feature: "customDigest",
      });
    } else {
      const reservation = await reserveDailyQuota(
        deps.prisma,
        authUser.id,
        deps.dailyQuotaLimit,
        requestedAt,
        deps.config.quotaCost,
      );
      if (!reservation.reserved) {
        throw new AppError(
          429,
          "RATE_LIMITED",
          "Daily AI quota exceeded",
          reservation.quota,
        );
      }
      unitsCharged = deps.config.quotaCost;
    }

    let created;
    try {
      created = await deps.prisma.customDigest.create({
        data: {
          userId: authUser.id,
          subject,
          dateWib: getWibDateString(requestedAt),
          requestedAt,
          unitsCharged,
          leaseExpiresAt: new Date(
            requestedAt.getTime() + CUSTOM_DIGEST_LEASE_MS,
          ),
          expiresAt: new Date(
            requestedAt.getTime() + deps.config.retentionDays * DAY_MS,
          ),
        },
        select: CUSTOM_DIGEST_SELECT,
      });
    } catch (err: unknown) {
      if (unitsCharged > 0) {
        await refundDailyQuota(
          deps.prisma,
          authUser.id,
          getWibDateString(requestedAt),
          unitsCharged,
        );
      }
      // Lost a race with a simultaneous request (one in progress per User).
      if (isPrismaUniqueViolation(err)) {
        throw await conflict();
      }
      throw err;
    }
    deps.logger.info("Custom Digest requested", {
      userId: authUser.id,
      customDigestId: created.id,
      unitsCharged,
    });

    const runDeps: RunCustomDigestDeps = {
      prisma: deps.prisma,
      logger: deps.logger,
      webSearcher,
      articleExtractor: deps.articleExtractor,
      customTopicSynthesizer: deps.customTopicSynthesizer,
      now: deps.now,
      config: deps.config,
    };
    void runCustomDigest(runDeps, created.id);

    res.status(202).json(
      ok({
        customDigest: toCustomDigestSummary(created),
        quota: await quotaOf(authUser.id, authUser.email),
      }),
    );
  });

  return router;
}
