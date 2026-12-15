import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import {
  FACT_CHECK_FALLBACK_CHECKER_NAME,
  FACT_CHECK_LEASE_MS,
  FACT_CHECK_TOTAL_BUDGET_MS,
} from "../lib/factCheck/config.js";
import {
  UnusableCompletionError,
  type FactChecker,
} from "../lib/factCheck/openrouter.js";
import { runFactCheckPipeline } from "../lib/factCheck/pipeline.js";
import {
  getRecheckStatus,
  hasFactCheckResult,
  RECHECK_NOT_ALLOWED,
  type RecheckReason,
  type RecheckStatus,
} from "../lib/factCheck/recheck.js";
import { SOURCE_TIERS } from "../lib/factCheck/sourceTiers.js";
import type { StanceLabeller } from "../lib/factCheck/stanceLabeller.js";
import type { WebSearcher } from "../lib/factCheck/tavily.js";
import { AppError, ok } from "../lib/envelope.js";
import { parseStoredStoryBrief } from "../lib/ingest/synthesizer.js";
import { visibleStoryWhere } from "../lib/storyCard.js";
import type { Logger } from "../lib/logger.js";
import {
  getUserQuotaStatus,
  getWibDateString,
  hasUnlimitedQuota,
  refundDailyQuota,
  reserveDailyQuota,
} from "../lib/quota.js";

export interface StoryFactCheckRouterDeps {
  prisma: PrismaClient;
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
  dailyQuotaLimit: number;
  unlimitedQuotaEmails: ReadonlySet<string>;
  /** Hours after an UNCLEAR or LOW result before it may be re-checked. */
  recheckCooldownHours: number;
  /** DailyQuota units one run costs: charged, and refunded, per run. */
  quotaCost: number;
  now: () => Date;
  factChecker: FactChecker;
  stanceLabeller: StanceLabeller;
  webSearcher: WebSearcher | null;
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

// Never select a Checker's email: only the display name is public.
const FACT_CHECK_SELECT = {
  id: true,
  storyId: true,
  status: true,
  leaseExpiresAt: true,
  claim: true,
  assessment: true,
  confidence: true,
  explanation: true,
  evidence: true,
  completedAt: true,
  storyUpdatedAtChecked: true,
  checker: { select: { displayName: true } },
  previousChecker: { select: { displayName: true } },
} satisfies Prisma.FactCheckSelect;

type FactCheckRecord = Prisma.FactCheckGetPayload<{
  select: typeof FACT_CHECK_SELECT;
}>;

const evidenceSchema = z.array(
  z.object({
    title: z.string(),
    url: z.string(),
    siteName: z.string(),
    stance: z.enum(["SUPPORTS", "CONTRADICTS"]),
    tier: z.enum(SOURCE_TIERS),
    isFactChecker: z.boolean(),
  }),
);

/**
 * The current result: a COMPLETED row, or the previous result a PENDING
 * re-check keeps readable, credited to its own Checker. A corrupt COMPLETED
 * row with no assessment counts as no FactCheck at all.
 */
function toFactCheck(record: FactCheckRecord) {
  if (
    !hasFactCheckResult(record) ||
    record.claim === null ||
    record.assessment === null ||
    record.explanation === null ||
    record.completedAt === null
  ) {
    return null;
  }
  const checker =
    record.status === "PENDING" ? record.previousChecker : record.checker;

  return {
    id: record.id,
    storyId: record.storyId,
    claim: record.claim,
    assessment: record.assessment,
    confidence: record.confidence,
    explanation: record.explanation,
    evidence: evidenceSchema.catch([]).parse(record.evidence),
    completedAt: record.completedAt.toISOString(),
    checker: {
      displayName:
        checker?.displayName?.trim() || FACT_CHECK_FALLBACK_CHECKER_NAME,
    },
  };
}

/** Whether a row's current result may be replaced now, and why. */
function toRecheckStatus(
  record: {
    assessment: FactCheckRecord["assessment"];
    confidence: FactCheckRecord["confidence"];
    completedAt: FactCheckRecord["completedAt"];
    storyUpdatedAtChecked: Date;
  },
  storyUpdatedAt: Date,
  now: Date,
  cooldownHours: number,
): RecheckStatus {
  if (
    !hasFactCheckResult(record) ||
    record.assessment === null ||
    record.completedAt === null
  ) {
    return RECHECK_NOT_ALLOWED;
  }
  return getRecheckStatus(
    {
      assessment: record.assessment,
      confidence: record.confidence,
      completedAt: record.completedAt,
      storyUpdatedAtChecked: record.storyUpdatedAtChecked,
    },
    storyUpdatedAt,
    now,
    cooldownHours,
  );
}

// The predecessor in the Storyline; its result is linked, never inherited.
const PREVIOUS_STORY_FACT_CHECK_SELECT = {
  id: true,
  factCheck: {
    select: { assessment: true, confidence: true },
  },
} satisfies Prisma.StorySelect;

function toPreviousStoryFactCheck(
  previousStory: Prisma.StoryGetPayload<{
    select: typeof PREVIOUS_STORY_FACT_CHECK_SELECT;
  }> | null,
) {
  const factCheck = previousStory?.factCheck;
  if (
    !previousStory ||
    !factCheck ||
    factCheck.assessment === null ||
    !hasFactCheckResult(factCheck)
  ) {
    return null;
  }
  return {
    storyId: previousStory.id,
    assessment: factCheck.assessment,
    confidence: factCheck.confidence,
  };
}

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}

/** The result of trying to claim a Story's FactCheck for one run. */
type ClaimOutcome =
  | {
      kind: "claimed";
      factCheckId: string;
      /** The lease this claim was taken with; with `checkerId` it proves ownership. */
      leaseExpiresAt: Date;
      /** The expired claim this one replaced, if any. */
      reclaimedFrom: { checkerId: string | null; leaseExpiresAt: Date } | null;
      /** Why this claim replaces a current result; null for a first run. */
      recheckReason: RecheckReason | null;
    }
  | { kind: "pending" }
  | { kind: "completed" };

/** The run outlived its lease and another reader reclaimed the row. */
class LostClaimError extends Error {
  override name = "LostClaimError";
  constructor() {
    super("FactCheck claim was reclaimed before the run finished");
  }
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

  async function requireStory(storyId: string, userId: string) {
    const story = await deps.prisma.story.findFirst({
      where: { id: storyId, ...visibleStoryWhere(userId, deps.now()) },
      select: FACT_CHECK_STORY_SELECT,
    });
    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }
    return story;
  }

  async function readCurrentState(story: { id: string; updatedAt: Date }) {
    const record = await deps.prisma.factCheck.findUnique({
      where: { storyId: story.id },
      select: FACT_CHECK_SELECT,
    });
    const now = deps.now();
    const pending =
      record?.status === "PENDING" &&
      record.leaseExpiresAt.getTime() > now.getTime();
    return {
      factCheck: record ? toFactCheck(record) : null,
      pending,
      quotaCost: deps.quotaCost,
      recheck:
        record && !pending
          ? toRecheckStatus(
              record,
              story.updatedAt,
              now,
              deps.recheckCooldownHours,
            )
          : RECHECK_NOT_ALLOWED,
    };
  }

  /**
   * Puts a re-check's previous result and Checker back, for the claim with
   * this Checker and lease. Returns whether it did. `previousCheckerId` is
   * cleared if that User is deleted meanwhile, so a mismatch re-reads once.
   */
  async function restorePreviousResult(claim: {
    id: string;
    checkerId: string | null;
    leaseExpiresAt: Date;
  }): Promise<boolean> {
    const where = { ...claim, status: "PENDING" as const };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const row = await deps.prisma.factCheck.findFirst({
        where,
        select: { previousCheckerId: true },
      });
      if (!row) {
        return false;
      }
      const restored = await deps.prisma.factCheck.updateMany({
        where: { ...where, previousCheckerId: row.previousCheckerId },
        data: {
          status: "COMPLETED",
          checkerId: row.previousCheckerId,
          previousCheckerId: null,
        },
      });
      if (restored.count === 1) {
        return true;
      }
    }
    return false;
  }

  /**
   * Claims the Story's FactCheck for `checkerId`. Every write is a single
   * atomic statement: the insert is guarded by the unique `storyId`, and the
   * reclaim of an expired lease is a compare-and-set on the old lease, and a
   * re-check of a COMPLETED row is a compare-and-set on its Checker and
   * `completedAt`, so of two concurrent readers only one ever wins the claim.
   */
  async function claimStory(
    story: { id: string; updatedAt: Date },
    checkerId: string,
  ): Promise<ClaimOutcome> {
    const now = deps.now();
    const lease = {
      checkerId,
      leaseExpiresAt: new Date(now.getTime() + FACT_CHECK_LEASE_MS),
      storyUpdatedAtChecked: story.updatedAt,
    };

    // A lost race re-reads the row once; the winner's claim is then visible.
    // Clearing a corrupt COMPLETED row, or restoring the result of
    // an expired re-check, takes one more pass.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await deps.prisma.factCheck.findUnique({
        where: { storyId: story.id },
        select: {
          id: true,
          status: true,
          assessment: true,
          confidence: true,
          completedAt: true,
          storyUpdatedAtChecked: true,
          checkerId: true,
          leaseExpiresAt: true,
        },
      });

      if (!current) {
        try {
          const created = await deps.prisma.factCheck.create({
            data: { storyId: story.id, status: "PENDING", ...lease },
            select: { id: true },
          });
          return {
            kind: "claimed",
            factCheckId: created.id,
            leaseExpiresAt: lease.leaseExpiresAt,
            reclaimedFrom: null,
            recheckReason: null,
          };
        } catch (err: unknown) {
          if (!isPrismaUniqueViolation(err)) {
            throw err;
          }
          continue;
        }
      }

      if (current.status === "COMPLETED") {
        if (!hasFactCheckResult(current)) {
          // A corrupt COMPLETED row with no assessment counts as no
          // FactCheck. Delete it (compare-and-set on its id) and claim the
          // Story afresh. Its Checker is not refunded: those units bought a
          // delivered result.
          await deps.prisma.factCheck.deleteMany({
            where: { id: current.id, status: "COMPLETED", assessment: null },
          });
          continue;
        }

        const recheck = toRecheckStatus(
          current,
          story.updatedAt,
          now,
          deps.recheckCooldownHours,
        );
        if (!recheck.allowed) {
          return { kind: "completed" };
        }
        // A re-check keeps the previous result on the row, so readers still
        // see it, and parks its Checker in `previousCheckerId` for a restore.
        // `storyUpdatedAtChecked` only moves when the new result lands.
        const rechecking = await deps.prisma.factCheck.updateMany({
          where: {
            id: current.id,
            status: "COMPLETED",
            checkerId: current.checkerId,
            completedAt: current.completedAt,
          },
          data: {
            status: "PENDING",
            checkerId,
            leaseExpiresAt: lease.leaseExpiresAt,
            previousCheckerId: current.checkerId,
          },
        });
        if (rechecking.count === 1) {
          return {
            kind: "claimed",
            factCheckId: current.id,
            leaseExpiresAt: lease.leaseExpiresAt,
            reclaimedFrom: null,
            recheckReason: recheck.reason,
          };
        }
        continue;
      }
      if (current.leaseExpiresAt.getTime() > now.getTime()) {
        return { kind: "pending" };
      }

      if (hasFactCheckResult(current)) {
        // An expired re-check: restore the previous result before anything
        // else, then apply the re-check rule to it on the next pass.
        const stale = {
          checkerId: current.checkerId,
          leaseExpiresAt: current.leaseExpiresAt,
        };
        if (await restorePreviousResult({ id: current.id, ...stale })) {
          await refundStaleChecker(story.id, current.id, stale, true);
        }
        continue;
      }

      const reclaimed = await deps.prisma.factCheck.updateMany({
        where: {
          id: current.id,
          status: "PENDING",
          leaseExpiresAt: current.leaseExpiresAt,
        },
        data: lease,
      });
      if (reclaimed.count === 1) {
        return {
          kind: "claimed",
          factCheckId: current.id,
          leaseExpiresAt: lease.leaseExpiresAt,
          reclaimedFrom: {
            checkerId: current.checkerId,
            leaseExpiresAt: current.leaseExpiresAt,
          },
          recheckReason: null,
        };
      }
    }

    return { kind: "pending" };
  }

  /**
   * Best effort: gives the crashed run's Checker back the units it reserved.
   * They were reserved on the WIB day the lease started. An unlimited
   * Checker reserved nothing but is refunded too: the row does not record
   * that, and the refund is floored at 0.
   */
  async function refundStaleChecker(
    storyId: string,
    factCheckId: string,
    stale: { checkerId: string | null; leaseExpiresAt: Date },
    restoredPreviousResult: boolean,
  ): Promise<void> {
    let staleCheckerRefunded = false;
    if (stale.checkerId !== null) {
      const claimedAt = new Date(
        stale.leaseExpiresAt.getTime() - FACT_CHECK_LEASE_MS,
      );
      try {
        await refundDailyQuota(
          deps.prisma,
          stale.checkerId,
          getWibDateString(claimedAt),
          deps.quotaCost,
        );
        staleCheckerRefunded = true;
      } catch (err: unknown) {
        deps.logger.error("Failed to refund stale FactCheck Checker", {
          storyId,
          factCheckId,
          errorName: err instanceof Error ? err.name : "UnknownError",
        });
      }
    }
    deps.logger.warn("Reclaimed expired FactCheck lease", {
      storyId,
      factCheckId,
      staleLeaseExpiresAt: stale.leaseExpiresAt.toISOString(),
      staleCheckerRefunded,
      restoredPreviousResult,
    });
  }

  router.get("/:id/fact-check", deps.optionalAuth, async (req, res) => {
    const storyId = parseStoryIdParam(req.params["id"]);
    const story = await deps.prisma.story.findFirst({
      where: {
        id: storyId,
        ...visibleStoryWhere(req.authUser?.id, deps.now()),
      },
      select: {
        id: true,
        updatedAt: true,
        previousStory: { select: PREVIOUS_STORY_FACT_CHECK_SELECT },
      },
    });
    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    const state = await readCurrentState(story);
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

    const story = await requireStory(
      parseStoryIdParam(req.params["id"]),
      authUser.id,
    );
    const startedAtMs = Date.now();

    const claim = await claimStory(story, authUser.id);
    if (claim.kind === "pending") {
      res.status(202).json(ok({ status: "PENDING" as const }));
      return;
    }
    if (claim.kind === "completed") {
      throw new AppError(
        409,
        "CONFLICT",
        "Story already has a fact-check",
        await readCurrentState(story),
      );
    }
    const claimed = { id: claim.factCheckId };
    if (claim.reclaimedFrom) {
      await refundStaleChecker(
        story.id,
        claimed.id,
        claim.reclaimedFrom,
        false,
      );
    }
    const isRecheck = claim.recheckReason !== null;

    // A PENDING row whose `checkerId` is set means "this Checker may still
    // hold reserved units": whoever reclaims the expired row refunds them.
    // So a runner that gives up first disowns its claim (compare-and-set
    // `checkerId` to null), and refunds itself only if that succeeded.
    // Otherwise a reclaimer has already refunded it, or will.
    const ownClaim = {
      id: claim.factCheckId,
      status: "PENDING" as const,
      checkerId: authUser.id,
      leaseExpiresAt: claim.leaseExpiresAt,
    };

    /** Returns true when the claim was still ours and is now disowned. */
    const disownClaim = async (): Promise<boolean> => {
      try {
        const disowned = await deps.prisma.factCheck.updateMany({
          where: ownClaim,
          data: { checkerId: null },
        });
        return disowned.count === 1;
      } catch (err: unknown) {
        deps.logger.error("Failed to disown FactCheck claim", {
          storyId: story.id,
          factCheckId: claimed.id,
          errorName: err instanceof Error ? err.name : "UnknownError",
        });
        return false;
      }
    };

    /**
     * Gives the claim up: a re-check restores the previous result and its
     * Checker in one step; a first run disowns, then deletes, the row.
     * Returns whether the claim was still ours.
     */
    const releaseClaim = async (): Promise<boolean> => {
      if (isRecheck) {
        try {
          return await restorePreviousResult(ownClaim);
        } catch (err: unknown) {
          // The row stays PENDING with our Checker: the next reader reclaims
          // it once the lease expires, refunds us and restores the result.
          deps.logger.error("Failed to restore the previous FactCheck", {
            storyId: story.id,
            factCheckId: claimed.id,
            errorName: err instanceof Error ? err.name : "UnknownError",
          });
          return false;
        }
      }
      const wasOurs = await disownClaim();
      if (!wasOurs) {
        return false;
      }
      try {
        await deps.prisma.factCheck.deleteMany({
          where: { ...ownClaim, checkerId: null },
        });
      } catch (err: unknown) {
        // The row stays PENDING without a Checker: the next reader reclaims
        // it once the lease expires, and refunds nobody.
        deps.logger.error("Failed to release FactCheck claim", {
          storyId: story.id,
          factCheckId: claimed.id,
          errorName: err instanceof Error ? err.name : "UnknownError",
        });
      }
      return true;
    };

    // An unlimited User is never charged, so a failed run refunds nothing.
    const unlimited = hasUnlimitedQuota(
      deps.unlimitedQuotaEmails,
      authUser.email,
    );
    let reservedDateWib: string | null = null;
    if (unlimited) {
      deps.logger.info("Unlimited DailyQuota used", {
        userId: authUser.id,
        storyId: story.id,
        feature: "factCheck",
      });
    } else {
      let reservation: Awaited<ReturnType<typeof reserveDailyQuota>>;
      try {
        reservation = await reserveDailyQuota(
          deps.prisma,
          authUser.id,
          deps.dailyQuotaLimit,
          deps.now(),
          deps.quotaCost,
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
      reservedDateWib = reservation.dateWib;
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
          stanceLabeller: deps.stanceLabeller,
          webSearcher,
          logger: deps.logger,
          signal,
        }),
      );

      // Write only while the claim is still ours: a run that outlived its
      // lease must not overwrite the reader who reclaimed the row.
      const written = await deps.prisma.factCheck.updateMany({
        where: ownClaim,
        data: {
          status: "COMPLETED",
          claim: result.claim,
          assessment: result.assessment,
          confidence: result.confidence,
          explanation: result.explanation,
          evidence: result.evidence as unknown as Prisma.InputJsonValue,
          model: result.models.explainer ?? result.models.claim,
          completedAt: deps.now(),
          storyUpdatedAtChecked: story.updatedAt,
          previousCheckerId: null,
        },
      });
      if (written.count !== 1) {
        throw new LostClaimError();
      }
      const completed = await deps.prisma.factCheck.findUniqueOrThrow({
        where: { id: claimed.id },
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
        isRecheck,
        recheckReason: claim.recheckReason,
        assessment: result.assessment,
        confidence: result.confidence,
        generalResultCount: result.generalResultCount,
        factCheckerResultCount: result.factCheckerResultCount,
        evidenceCount: result.evidence.length,
        droppedOwnSourceCount: result.droppedOwnSourceCount,
        droppedPublisherSiteCount: result.droppedPublisherSiteCount,
        siteCounts: result.siteCounts,
        degradedBatches: result.degradedBatches,
        claimModel: result.models.claim,
        labellerModel: result.models.labeller,
        explainerModel: result.models.explainer,
        durationMs: Date.now() - startedAtMs,
        ...(result.usage ?? {}),
      });
    } catch (err: unknown) {
      deps.logger.error("Fact-check failed", {
        storyId: story.id,
        errorName: err instanceof Error ? err.name : "UnknownError",
        ...(err instanceof UnusableCompletionError
          ? {
              operation: err.operation,
              reason: err.reason,
              provider: err.provider,
            }
          : {}),
      });

      // Refund only if the claim was still ours; if it was reclaimed, the
      // reclaimer has already refunded these units.
      const stillOurs = await releaseClaim();
      try {
        if (stillOurs && reservedDateWib !== null) {
          await refundDailyQuota(
            deps.prisma,
            authUser.id,
            reservedDateWib,
            deps.quotaCost,
          );
        }
      } catch (refundErr: unknown) {
        deps.logger.error("Failed to refund DailyQuota", {
          storyId: story.id,
          dateWib: reservedDateWib,
          errorName:
            refundErr instanceof Error ? refundErr.name : "UnknownError",
        });
      }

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
      unlimited,
    );
    res.status(201).json(ok({ factCheck, quota }));
  });

  return router;
}
