import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import type { WebSearcher } from "../lib/factCheck/tavily.js";
import type { ArticleExtractor } from "../lib/ingest/adapters.js";
import { isPrismaUniqueViolation } from "../lib/ingest/collector.js";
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
import {
  SUBJECT_LEASE_MS,
  type SubjectConfig,
} from "../lib/subjects/config.js";
import {
  SUBJECT_KEYWORD_MAX_LENGTH,
  SUBJECT_KEYWORD_MIN_LENGTH,
  type SubjectKeywordGuard,
} from "../lib/subjects/keywordGuard.js";
import {
  runSubjectJob,
  type RunSubjectJobDeps,
} from "../lib/subjects/pipeline.js";

export interface SubjectsRouterDeps {
  prisma: PrismaClient;
  logger: Logger;
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
  dailyQuotaLimit: number;
  unlimitedQuotaEmails: ReadonlySet<string>;
  /** `null` (no web search key) switches Subject creation off. */
  webSearcher: WebSearcher | null;
  /** `null` (no LLM configured) switches Subject creation off. */
  keywordGuard: SubjectKeywordGuard | null;
  articleExtractor: ArticleExtractor;
  customTopicSynthesizer: CustomTopicSynthesizer;
  now: () => Date;
  config: SubjectConfig;
}

const requestSchema = z.object({ keyword: z.string() });

// The lease is read to tell a running refresh apart; the creator, payer,
// key and units are never selected for a response.
const SUBJECT_SUMMARY_SELECT = {
  id: true,
  title: true,
  status: true,
  failureReason: true,
  lastCollectedAt: true,
  leaseExpiresAt: true,
  _count: { select: { stories: true } },
} satisfies Prisma.SubjectSelect;

type SubjectSummaryRow = Prisma.SubjectGetPayload<{
  select: typeof SUBJECT_SUMMARY_SELECT;
}>;

function toSubjectSummary(row: SubjectSummaryRow, now: Date) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    failureReason: row.status === "FAILED" ? row.failureReason : null,
    lastCollectedAt: row.lastCollectedAt,
    isRefreshing:
      row.status === "READY" &&
      row.leaseExpiresAt !== null &&
      row.leaseExpiresAt > now,
    storyCount: row._count.stories,
  };
}

function requireSubjectIdParam(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new AppError(404, "NOT_FOUND", "Subject not found");
  }
  return raw;
}

/** Shared, public Subjects created on demand by search (ADR-0017). */
export function createSubjectsRouter(deps: SubjectsRouterDeps): Router {
  const router = Router();

  const quotaOf = (userId: string, email: string) =>
    getUserQuotaStatus(
      deps.prisma,
      userId,
      deps.dailyQuotaLimit,
      deps.now(),
      hasUnlimitedQuota(deps.unlimitedQuotaEmails, email),
    );

  const findSummary = (where: Prisma.SubjectWhereUniqueInput) =>
    deps.prisma.subject.findUnique({ where, select: SUBJECT_SUMMARY_SELECT });

  router.get("/:id", deps.optionalAuth, async (req, res) => {
    const row = await deps.prisma.subject.findUnique({
      where: { id: requireSubjectIdParam(req.params["id"]) },
      select: {
        ...SUBJECT_SUMMARY_SELECT,
        stories: {
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          take: deps.config.storyLimit,
          select: STORY_CARD_SELECT,
        },
      },
    });
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Subject not found");
    }
    const bookmarked = await findBookmarkedStoryIds(
      deps.prisma,
      req.authUser?.id,
      row.stories.map((story) => story.id),
    );
    res.status(200).json(
      ok({
        subject: toSubjectSummary(row, deps.now()),
        stories: row.stories.map((story) =>
          toStoryCard(story, bookmarked.has(story.id)),
        ),
      }),
    );
  });

  router.post("/", deps.requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    const { webSearcher, keywordGuard } = deps;
    if (!webSearcher || !keywordGuard) {
      throw new AppError(
        503,
        "SUBJECTS_UNAVAILABLE",
        "Subjects are not available",
      );
    }

    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Keyword must be a string",
        z.flattenError(parsed.error),
      );
    }

    const guarded = await keywordGuard.check(parsed.data.keyword);
    switch (guarded.kind) {
      case "invalid":
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          `Keyword must be ${SUBJECT_KEYWORD_MIN_LENGTH}-${SUBJECT_KEYWORD_MAX_LENGTH} characters`,
          { reason: guarded.reason },
        );
      case "refused":
        throw new AppError(
          422,
          "SUBJECT_REFUSED",
          "This keyword cannot be made into a Subject",
        );
      case "failed":
        throw new AppError(
          502,
          "SUBJECT_GUARD_FAILED",
          "The keyword could not be checked",
        );
      case "existing": {
        const existing = await findSummary({ id: guarded.subject.id });
        if (!existing) {
          throw new AppError(404, "NOT_FOUND", "Subject not found");
        }
        res.status(200).json(
          ok({
            subject: toSubjectSummary(existing, deps.now()),
            created: false,
            quota: await quotaOf(authUser.id, authUser.email),
          }),
        );
        return;
      }
      case "new":
        break;
    }

    const requestedAt = deps.now();
    const dateWib = getWibDateString(requestedAt);
    const unlimited = hasUnlimitedQuota(
      deps.unlimitedQuotaEmails,
      authUser.email,
    );
    let unitsCharged = 0;
    if (unlimited) {
      deps.logger.info("Unlimited DailyQuota used", {
        userId: authUser.id,
        feature: "subject",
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
      created = await deps.prisma.subject.create({
        data: {
          key: guarded.key,
          title: guarded.title,
          creatorId: authUser.id,
          lastOpenedAt: requestedAt,
          jobUserId: authUser.id,
          jobDateWib: dateWib,
          unitsCharged,
          leaseExpiresAt: new Date(requestedAt.getTime() + SUBJECT_LEASE_MS),
        },
        select: SUBJECT_SUMMARY_SELECT,
      });
    } catch (err: unknown) {
      if (unitsCharged > 0) {
        await refundDailyQuota(deps.prisma, authUser.id, dateWib, unitsCharged);
      }
      if (!isPrismaUniqueViolation(err)) {
        throw err;
      }
      // Lost a race for the same key: the winner's Subject, free.
      const winner = await findSummary({ key: guarded.key });
      if (!winner) {
        throw err;
      }
      res.status(200).json(
        ok({
          subject: toSubjectSummary(winner, deps.now()),
          created: false,
          quota: await quotaOf(authUser.id, authUser.email),
        }),
      );
      return;
    }
    deps.logger.info("Subject requested", {
      userId: authUser.id,
      subjectId: created.id,
      unitsCharged,
    });

    const runDeps: RunSubjectJobDeps = {
      prisma: deps.prisma,
      logger: deps.logger,
      webSearcher,
      articleExtractor: deps.articleExtractor,
      customTopicSynthesizer: deps.customTopicSynthesizer,
      now: deps.now,
      config: deps.config,
    };
    void runSubjectJob(runDeps, created.id, { kind: "create" });

    res.status(202).json(
      ok({
        subject: toSubjectSummary(created, deps.now()),
        created: true,
        quota: await quotaOf(authUser.id, authUser.email),
      }),
    );
  });

  return router;
}
