import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import {
  FACT_CHECK_FALLBACK_CHECKER_NAME,
  FACT_CHECK_LEASE_MS,
  FACT_CHECK_TOTAL_BUDGET_MS,
} from "../lib/factCheck/config.js";
import type { FactChecker } from "../lib/factCheck/openrouter.js";
import { runFactCheckPipeline } from "../lib/factCheck/pipeline.js";
import type { WebSearcher } from "../lib/factCheck/tavily.js";
import { AppError, ok } from "../lib/envelope.js";
import { parseStoredStoryBrief } from "../lib/ingest/synthesizer.js";
import type { Logger } from "../lib/logger.js";
import {
  getUserQuotaStatus,
  refundDailyQuota,
  reserveDailyQuota,
} from "../lib/quota.js";

export interface StoryFactCheckRouterDeps {
  prisma: PrismaClient;
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
  dailyQuotaLimit: number;
  now: () => Date;
  factChecker: FactChecker;
  webSearcher: WebSearcher | null;
  maxWebResults: number;
  logger: Logger;
}

const FACT_CHECK_STORY_SELECT = {
  id: true,
  title: true,
  summary: true,
  keyPoints: true,
  brief: true,
  updatedAt: true,
  sourceArticles: { select: { canonicalUrl: true } },
} satisfies Prisma.StorySelect;

// Never select `checker.email`: only the display name is public.
const FACT_CHECK_SELECT = {
  id: true,
  storyId: true,
  status: true,
  claim: true,
  verdict: true,
  explanation: true,
  evidence: true,
  completedAt: true,
  checker: { select: { displayName: true } },
} satisfies Prisma.FactCheckSelect;

type FactCheckRecord = Prisma.FactCheckGetPayload<{
  select: typeof FACT_CHECK_SELECT;
}>;

const evidenceSchema = z.array(
  z.object({ title: z.string(), url: z.string(), siteName: z.string() }),
);

function toFactCheck(record: FactCheckRecord) {
  if (
    record.status !== "COMPLETED" ||
    record.claim === null ||
    record.verdict === null ||
    record.explanation === null ||
    record.completedAt === null
  ) {
    return null;
  }

  return {
    id: record.id,
    storyId: record.storyId,
    claim: record.claim,
    verdict: record.verdict,
    explanation: record.explanation,
    evidence: evidenceSchema.catch([]).parse(record.evidence),
    completedAt: record.completedAt.toISOString(),
    checker: {
      displayName:
        record.checker?.displayName?.trim() || FACT_CHECK_FALLBACK_CHECKER_NAME,
    },
  };
}

// The predecessor in the Storyline; its verdict is linked, never inherited.
const PREVIOUS_STORY_FACT_CHECK_SELECT = {
  id: true,
  factCheck: { select: { status: true, verdict: true } },
} satisfies Prisma.StorySelect;

function toPreviousStoryFactCheck(
  previousStory: Prisma.StoryGetPayload<{
    select: typeof PREVIOUS_STORY_FACT_CHECK_SELECT;
  }> | null,
) {
  const factCheck = previousStory?.factCheck;
  if (
    !previousStory ||
    factCheck?.status !== "COMPLETED" ||
    !factCheck.verdict
  ) {
    return null;
  }
  return { storyId: previousStory.id, verdict: factCheck.verdict };
}

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function parseStoryIdParam(rawId: unknown): string {
  if (typeof rawId !== "string" || rawId.trim() === "") {
    throw new AppError(404, "NOT_FOUND", "Story not found");
  }
  return rawId;
}

function budgetExceededError(): Error {
  const err = new Error(
    `Fact-check exceeded ${FACT_CHECK_TOTAL_BUDGET_MS / 1000}s total budget`,
  );
  err.name = "TimeoutError";
  return err;
}

/** Runs `work` with a signal that aborts, and a promise that rejects, at the budget. */
async function withTotalBudget<T>(
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const err = budgetExceededError();
      controller.abort(err);
      reject(err);
    }, FACT_CHECK_TOTAL_BUDGET_MS);
  });

  const running = work(controller.signal);
  // If the deadline wins, the abandoned work must not surface as unhandled.
  void running.catch(() => {});
  try {
    return await Promise.race([running, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function createStoryFactCheckRouter(
  deps: StoryFactCheckRouterDeps,
): Router {
  const router = Router();

  async function requireStory(storyId: string) {
    const story = await deps.prisma.story.findUnique({
      where: { id: storyId },
      select: FACT_CHECK_STORY_SELECT,
    });
    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }
    return story;
  }

  async function readCurrentState(storyId: string) {
    const record = await deps.prisma.factCheck.findUnique({
      where: { storyId },
      select: FACT_CHECK_SELECT,
    });
    return {
      factCheck: record ? toFactCheck(record) : null,
      pending: record?.status === "PENDING",
    };
  }

  router.get("/:id/fact-check", deps.optionalAuth, async (req, res) => {
    const storyId = parseStoryIdParam(req.params["id"]);
    const story = await deps.prisma.story.findUnique({
      where: { id: storyId },
      select: {
        id: true,
        previousStory: { select: PREVIOUS_STORY_FACT_CHECK_SELECT },
      },
    });
    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    const state = await readCurrentState(story.id);
    res.status(200).json(
      ok({
        ...state,
        previousStoryFactCheck: toPreviousStoryFactCheck(story.previousStory),
        enabled: deps.webSearcher !== null,
      }),
    );
  });

  router.post("/:id/fact-check", deps.requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    const webSearcher = deps.webSearcher;
    if (!webSearcher) {
      throw new AppError(
        503,
        "FEATURE_UNAVAILABLE",
        "Fact-checking is not available",
      );
    }

    const story = await requireStory(parseStoryIdParam(req.params["id"]));
    const startedAtMs = Date.now();

    let claimed: { id: string };
    try {
      claimed = await deps.prisma.factCheck.create({
        data: {
          storyId: story.id,
          checkerId: authUser.id,
          status: "PENDING",
          leaseExpiresAt: new Date(deps.now().getTime() + FACT_CHECK_LEASE_MS),
          storyUpdatedAtChecked: story.updatedAt,
        },
        select: { id: true },
      });
    } catch (err: unknown) {
      if (!isPrismaUniqueViolation(err)) {
        throw err;
      }
      throw new AppError(
        409,
        "CONFLICT",
        "Story already has a fact-check",
        await readCurrentState(story.id),
      );
    }

    const releaseClaim = async (): Promise<void> => {
      try {
        await deps.prisma.factCheck.deleteMany({
          where: { id: claimed.id, status: "PENDING" },
        });
      } catch (err: unknown) {
        deps.logger.error("Failed to release FactCheck claim", {
          storyId: story.id,
          factCheckId: claimed.id,
          errorName: err instanceof Error ? err.name : "UnknownError",
        });
      }
    };

    let reservation: Awaited<ReturnType<typeof reserveDailyQuota>>;
    try {
      reservation = await reserveDailyQuota(
        deps.prisma,
        authUser.id,
        deps.dailyQuotaLimit,
        deps.now(),
      );
    } catch (err: unknown) {
      await releaseClaim();
      throw err;
    }
    if (!reservation.reserved) {
      await releaseClaim();
      throw new AppError(
        429,
        "RATE_LIMITED",
        "Daily AI quota exceeded",
        reservation.quota,
      );
    }

    let factCheck: NonNullable<ReturnType<typeof toFactCheck>>;
    try {
      const result = await withTotalBudget((signal) =>
        runFactCheckPipeline({
          storyId: story.id,
          story: {
            title: story.title,
            summary: story.summary,
            keyPoints: asStringArray(story.keyPoints),
            brief: parseStoredStoryBrief(story.brief),
          },
          ownSourceUrls: story.sourceArticles.map((a) => a.canonicalUrl),
          factChecker: deps.factChecker,
          webSearcher,
          maxWebResults: deps.maxWebResults,
          logger: deps.logger,
          signal,
        }),
      );

      const completed = await deps.prisma.factCheck.update({
        where: { id: claimed.id },
        data: {
          status: "COMPLETED",
          claim: result.claim,
          verdict: result.verdict,
          explanation: result.explanation,
          evidence: result.evidence as unknown as Prisma.InputJsonValue,
          model: result.model,
          completedAt: deps.now(),
        },
        select: FACT_CHECK_SELECT,
      });
      const stored = toFactCheck(completed);
      if (!stored) {
        throw new Error("Completed FactCheck is missing result fields");
      }
      factCheck = stored;

      deps.logger.info("Fact-check completed", {
        factCheckId: completed.id,
        storyId: story.id,
        verdict: result.verdict,
        webResultCount: result.webResultCount,
        evidenceCount: result.evidence.length,
        droppedOwnSourceCount: result.droppedOwnSourceCount,
        durationMs: Date.now() - startedAtMs,
        ...(result.usage ?? {}),
      });
    } catch (err: unknown) {
      deps.logger.error("Fact-check failed", {
        storyId: story.id,
        errorName: err instanceof Error ? err.name : "UnknownError",
      });

      try {
        await refundDailyQuota(deps.prisma, authUser.id, reservation.dateWib);
      } catch (refundErr: unknown) {
        deps.logger.error("Failed to refund DailyQuota", {
          storyId: story.id,
          dateWib: reservation.dateWib,
          errorName:
            refundErr instanceof Error ? refundErr.name : "UnknownError",
        });
      }
      await releaseClaim();

      throw new AppError(
        502,
        "AI_PROVIDER_ERROR",
        "Failed to run the fact-check",
      );
    }

    const quota = await getUserQuotaStatus(
      deps.prisma,
      authUser.id,
      deps.dailyQuotaLimit,
      deps.now(),
    );
    res.status(201).json(ok({ factCheck, quota }));
  });

  return router;
}
