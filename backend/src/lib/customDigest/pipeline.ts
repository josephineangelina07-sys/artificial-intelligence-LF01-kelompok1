import type {
  CustomDigestFailureReason,
  PrismaClient,
} from "../../generated/prisma/client.js";
import type { WebSearcher } from "../factCheck/tavily.js";
import type { ArticleExtractor } from "../ingest/adapters.js";
import type { CustomTopicSynthesizer } from "../ingest/openrouter.js";
import type { Logger } from "../logger.js";
import {
  collectPublisherArticles,
  PublisherStoriesError,
  savePublisherArticles,
  synthesizePublisherStories,
  writePublisherStories,
  type SynthesizedPublisherStories,
} from "../publisherStories.js";
import { refundDailyQuota } from "../quota.js";
import {
  CUSTOM_DIGEST_FRESHNESS_MS,
  type CustomDigestConfig,
} from "./config.js";

export interface RunCustomDigestDeps {
  prisma: PrismaClient;
  logger: Logger;
  webSearcher: WebSearcher;
  articleExtractor: ArticleExtractor;
  customTopicSynthesizer: CustomTopicSynthesizer;
  now: () => Date;
  config: CustomDigestConfig;
}

const IN_PROGRESS = ["REQUESTED", "COLLECTING", "SYNTHESISING"] as const;

class CustomDigestFailure extends Error {
  constructor(readonly reason: CustomDigestFailureReason) {
    super(reason);
    this.name = "CustomDigestFailure";
  }
}

/**
 * Fails an in-progress Custom Digest and refunds its units, once. Returns
 * false when it had already finished (or another runner failed it first).
 */
export async function failCustomDigest(
  deps: Pick<RunCustomDigestDeps, "prisma" | "logger" | "now">,
  customDigestId: string,
  reason: CustomDigestFailureReason,
): Promise<boolean> {
  // One transaction, so nobody sees `refunded: true` before the units are
  // back, and a crash in between cannot lose the refund.
  const refundedUnits = await deps.prisma.$transaction(async (tx) => {
    const failed = await tx.customDigest.updateMany({
      where: { id: customDigestId, status: { in: [...IN_PROGRESS] } },
      data: {
        status: "FAILED",
        failureReason: reason,
        refunded: true,
        finishedAt: deps.now(),
      },
    });
    if (failed.count !== 1) {
      return null;
    }
    // Delete whatever was half-written so a failed Custom Digest holds nothing.
    await tx.story.deleteMany({ where: { customDigestId } });
    await tx.sourceArticle.deleteMany({ where: { customDigestId } });

    const row = await tx.customDigest.findUniqueOrThrow({
      where: { id: customDigestId },
      select: { userId: true, dateWib: true, unitsCharged: true },
    });
    if (row.unitsCharged > 0) {
      await refundDailyQuota(tx, row.userId, row.dateWib, row.unitsCharged);
    }
    return row.unitsCharged;
  });
  if (refundedUnits === null) {
    return false;
  }
  deps.logger.warn("Custom Digest failed", {
    customDigestId,
    reason,
    refundedUnits,
  });
  return true;
}

/**
 * Fails and refunds in-progress Custom Digests whose lease has run out (the
 * process running them stopped). Scoped to one User when given.
 */
export async function failAbandonedCustomDigests(
  deps: Pick<RunCustomDigestDeps, "prisma" | "logger" | "now">,
  userId?: string,
): Promise<number> {
  const stale = await deps.prisma.customDigest.findMany({
    where: {
      ...(userId ? { userId } : {}),
      status: { in: [...IN_PROGRESS] },
      leaseExpiresAt: { lt: deps.now() },
    },
    select: { id: true },
  });
  let failed = 0;
  for (const row of stale) {
    if (await failCustomDigest(deps, row.id, "ABANDONED")) {
      failed += 1;
    }
  }
  return failed;
}

async function moveTo(
  prisma: PrismaClient,
  customDigestId: string,
  from: (typeof IN_PROGRESS)[number],
  to: "COLLECTING" | "SYNTHESISING",
): Promise<void> {
  const moved = await prisma.customDigest.updateMany({
    where: { id: customDigestId, status: from },
    data: { status: to },
  });
  if (moved.count !== 1) {
    // Abandoned and failed by someone else meanwhile: stop quietly.
    throw new CustomDigestFailure("ABANDONED");
  }
}

/**
 * Writes the Stories and marks the Custom Digest READY in one transaction,
 * so a run that was meanwhile failed as abandoned writes nothing.
 */
async function persistStoriesAndFinish(
  prisma: PrismaClient,
  customDigestId: string,
  synthesized: SynthesizedPublisherStories,
  finishedAt: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await writePublisherStories(tx, { customDigestId }, synthesized);
    const finished = await tx.customDigest.updateMany({
      where: { id: customDigestId, status: "SYNTHESISING" },
      data: { status: "READY", finishedAt },
    });
    if (finished.count !== 1) {
      throw new CustomDigestFailure("ABANDONED");
    }
  });
}

/**
 * Runs one requested Custom Digest to READY or FAILED (ADR-0015): searches
 * the Publishers' sites for the subject over the 24 hours before the request,
 * extracts the articles, and writes at most `maxStories` private Stories.
 * Never throws; a failure refunds the units it charged. Never logs the
 * subject.
 */
export async function runCustomDigest(
  deps: RunCustomDigestDeps,
  customDigestId: string,
): Promise<void> {
  try {
    const digest = await deps.prisma.customDigest.findUnique({
      where: { id: customDigestId },
      select: { subject: true, requestedAt: true },
    });
    if (!digest) {
      return;
    }

    await moveTo(deps.prisma, customDigestId, "REQUESTED", "COLLECTING");
    const articles = await collectPublisherArticles(deps, digest.subject, {
      until: digest.requestedAt,
      windowMs: CUSTOM_DIGEST_FRESHNESS_MS,
      maxArticles: deps.config.maxArticles,
    });
    if (articles.length === 0) {
      throw new CustomDigestFailure("NO_ARTICLES");
    }

    const created = await savePublisherArticles(
      deps.prisma,
      { customDigestId },
      articles,
      deps.now(),
    );
    await moveTo(deps.prisma, customDigestId, "COLLECTING", "SYNTHESISING");

    const synthesized = await synthesizePublisherStories(
      deps,
      digest.subject,
      created,
      { maxStories: deps.config.maxStories, logTopic: "custom" },
    );
    await persistStoriesAndFinish(
      deps.prisma,
      customDigestId,
      synthesized,
      deps.now(),
    );
    deps.logger.info("Custom Digest ready", {
      customDigestId,
      articleCount: created.length,
      storyCount: synthesized.stories.length,
    });
  } catch (err: unknown) {
    const known =
      err instanceof CustomDigestFailure ||
      err instanceof PublisherStoriesError;
    const reason: CustomDigestFailureReason = known
      ? err.reason
      : "SYNTHESIS_FAILED";
    if (!known) {
      deps.logger.error("Custom Digest run crashed", {
        customDigestId,
        errorName: err instanceof Error ? err.name : "UnknownError",
      });
    }
    try {
      const failedHere = await failCustomDigest(deps, customDigestId, reason);
      if (!failedHere) {
        // Failed as abandoned while running: drop anything written since.
        await deps.prisma.sourceArticle.deleteMany({
          where: { customDigestId, customDigest: { status: "FAILED" } },
        });
      }
    } catch (failErr: unknown) {
      deps.logger.error("Failed to fail Custom Digest", {
        customDigestId,
        errorName: failErr instanceof Error ? failErr.name : "UnknownError",
      });
    }
  }
}

/**
 * Deletes every Custom Digest past its `expiresAt`, with its Stories,
 * SourceArticles and everything attached to them (cascades). Returns how many
 * were deleted. Never logs subjects.
 */
export async function deleteExpiredCustomDigests(
  deps: Pick<RunCustomDigestDeps, "prisma" | "now">,
): Promise<number> {
  const deleted = await deps.prisma.customDigest.deleteMany({
    where: { expiresAt: { lte: deps.now() } },
  });
  return deleted.count;
}

/**
 * Housekeeping run by the internal ingest trigger: fails abandoned requests
 * and deletes expired Custom Digests. Logs and swallows any failure, so it
 * never fails the ingest.
 */
export async function runCustomDigestHousekeeping(
  deps: Pick<RunCustomDigestDeps, "prisma" | "logger" | "now">,
): Promise<void> {
  try {
    const abandoned = await failAbandonedCustomDigests(deps);
    const deleted = await deleteExpiredCustomDigests(deps);
    deps.logger.info("Custom Digest housekeeping finished", {
      abandoned,
      deleted,
    });
  } catch (err: unknown) {
    deps.logger.error("Custom Digest housekeeping failed", {
      errorName: err instanceof Error ? err.name : "UnknownError",
    });
  }
}
