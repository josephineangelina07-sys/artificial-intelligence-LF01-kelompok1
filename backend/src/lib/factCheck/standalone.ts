import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import type { CustomFactCheckFailureReason } from "../../generated/prisma/enums.js";
import type { Logger } from "../logger.js";
import { refundDailyQuota } from "../quota.js";
import { STANDALONE_FACT_CHECK_TOTAL_BUDGET_MS } from "./config.js";
import type { FactChecker } from "./openrouter.js";
import { runFactCheckPipeline } from "./pipeline.js";
import {
  buildFactCheckInput,
  deriveTitle,
  prepareExtractedText,
} from "./standaloneInput.js";
import type { StanceLabeller } from "./stanceLabeller.js";
import type { WebSearcher } from "./tavily.js";
import { PageUnreadableError, type PageExtractor } from "./tavilyExtract.js";

/** Settings of the Custom FactCheck feature, read once at start-up. */
export interface CustomFactCheckConfig {
  quotaCost: number;
  maxTextChars: number;
  retentionDays: number;
}

export interface RunCustomFactCheckDeps {
  prisma: PrismaClient;
  logger: Logger;
  webSearcher: WebSearcher;
  /** `null` when page extraction is off: URL checks then fail as unreadable. */
  pageExtractor: PageExtractor | null;
  factChecker: FactChecker;
  stanceLabeller: StanceLabeller;
  now: () => Date;
  config: CustomFactCheckConfig;
}

type FailDeps = Pick<RunCustomFactCheckDeps, "prisma" | "logger" | "now">;

class CustomFactCheckFailure extends Error {
  constructor(readonly reason: CustomFactCheckFailureReason) {
    super(reason);
    this.name = "CustomFactCheckFailure";
  }
}

/**
 * Fails a PENDING Custom FactCheck, drops the text stored with it and refunds
 * its units to the WIB day they were reserved on. Returns false when it had
 * already finished (or another runner failed it first), so a refund happens
 * at most once.
 */
export async function failCustomFactCheck(
  deps: FailDeps,
  customFactCheckId: string,
  reason: CustomFactCheckFailureReason,
): Promise<boolean> {
  // One transaction, so the row can never be marked refunded without the
  // units going back, and a failed refund leaves it PENDING to be retried.
  const refundedUnits = await deps.prisma.$transaction(async (tx) => {
    const failed = await tx.customFactCheck.updateMany({
      where: { id: customFactCheckId, status: "PENDING" },
      data: {
        status: "FAILED",
        failureReason: reason,
        refunded: true,
        inputText: null,
      },
    });
    if (failed.count !== 1) {
      return null;
    }
    const row = await tx.customFactCheck.findUniqueOrThrow({
      where: { id: customFactCheckId },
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
  deps.logger.warn("Custom FactCheck failed", {
    customFactCheckId,
    reason,
    refundedUnits,
  });
  return true;
}

/**
 * Fails and refunds PENDING Custom FactChecks whose lease has run out (the
 * process running them stopped). Scoped to one User when given.
 */
export async function failAbandonedCustomFactChecks(
  deps: FailDeps,
  userId?: string,
): Promise<number> {
  const stale = await deps.prisma.customFactCheck.findMany({
    where: {
      ...(userId ? { userId } : {}),
      status: "PENDING",
      leaseExpiresAt: { lt: deps.now() },
    },
    select: { id: true },
  });
  let failed = 0;
  for (const row of stale) {
    // One stuck row must not stop the rest, or the User's own read.
    try {
      if (await failCustomFactCheck(deps, row.id, "ABANDONED")) {
        failed += 1;
      }
    } catch (err: unknown) {
      deps.logger.error("Failed to sweep abandoned Custom FactCheck", {
        customFactCheckId: row.id,
        errorName: err instanceof Error ? err.name : "UnknownError",
      });
    }
  }
  return failed;
}

/**
 * The page text for a URL check, stored on the row so the result can show
 * what was checked. Throws `CustomFactCheckFailure` when the page cannot be
 * read or has too little text.
 */
async function readPage(
  deps: RunCustomFactCheckDeps,
  customFactCheckId: string,
  url: string,
  signal: AbortSignal,
): Promise<string> {
  if (!deps.pageExtractor) {
    throw new CustomFactCheckFailure("PAGE_UNREADABLE");
  }
  let raw: string;
  try {
    raw = (await deps.pageExtractor.extract(url, { signal })).text;
  } catch (err: unknown) {
    throw new CustomFactCheckFailure(
      err instanceof PageUnreadableError ? "PAGE_UNREADABLE" : "CHECK_FAILED",
    );
  }
  const text = prepareExtractedText(raw, deps.config.maxTextChars);
  if (text === null) {
    throw new CustomFactCheckFailure("PAGE_UNREADABLE");
  }
  const stored = await deps.prisma.customFactCheck.updateMany({
    where: { id: customFactCheckId, status: "PENDING" },
    data: { inputText: text, title: deriveTitle(text) },
  });
  if (stored.count !== 1) {
    // Abandoned and failed by someone else meanwhile: stop quietly.
    throw new CustomFactCheckFailure("ABANDONED");
  }
  return text;
}

/**
 * Runs one PENDING Custom FactCheck to its result in the background. Never
 * throws: every failure ends the row FAILED and refunded. Logs carry ids and
 * counts, never the URL or any text (spec, story 17).
 */
export async function runCustomFactCheck(
  deps: RunCustomFactCheckDeps,
  customFactCheckId: string,
): Promise<void> {
  const startedAtMs = Date.now();
  try {
    const row = await deps.prisma.customFactCheck.findUnique({
      where: { id: customFactCheckId },
      select: { inputKind: true, sourceUrl: true, inputText: true },
    });
    if (!row) {
      return;
    }
    const signal = AbortSignal.timeout(STANDALONE_FACT_CHECK_TOTAL_BUDGET_MS);

    let text: string;
    if (row.inputKind === "URL") {
      if (row.sourceUrl === null) {
        throw new CustomFactCheckFailure("CHECK_FAILED");
      }
      text = await readPage(deps, customFactCheckId, row.sourceUrl, signal);
    } else {
      if (row.inputText === null) {
        throw new CustomFactCheckFailure("CHECK_FAILED");
      }
      text = row.inputText;
    }

    let result;
    try {
      result = await runFactCheckPipeline({
        storyId: customFactCheckId,
        story: buildFactCheckInput(text),
        // The page can never confirm itself.
        ownSourceUrls: row.sourceUrl === null ? [] : [row.sourceUrl],
        factChecker: deps.factChecker,
        stanceLabeller: deps.stanceLabeller,
        webSearcher: deps.webSearcher,
        logger: deps.logger,
        signal,
      });
    } catch (err: unknown) {
      deps.logger.error("Custom FactCheck pipeline failed", {
        customFactCheckId,
        errorName: err instanceof Error ? err.name : "UnknownError",
      });
      throw new CustomFactCheckFailure("CHECK_FAILED");
    }

    const written = await deps.prisma.customFactCheck.updateMany({
      where: { id: customFactCheckId, status: "PENDING" },
      data: {
        status: "COMPLETED",
        claim: result.claim,
        assessment: result.assessment,
        confidence: result.confidence,
        explanation: result.explanation,
        evidence: result.evidence as unknown as Prisma.InputJsonValue,
        model: result.models.explainer ?? result.models.claim,
        completedAt: deps.now(),
      },
    });
    if (written.count !== 1) {
      // The lease ran out and the sweep refunded it: leave that as it is.
      deps.logger.warn("Custom FactCheck finished after it was abandoned", {
        customFactCheckId,
      });
      return;
    }
    deps.logger.info("Custom FactCheck completed", {
      customFactCheckId,
      assessment: result.assessment,
      confidence: result.confidence,
      evidenceCount: result.evidence.length,
      droppedOwnSourceCount: result.droppedOwnSourceCount,
      degradedBatches: result.degradedBatches,
      durationMs: Date.now() - startedAtMs,
      ...(result.usage ?? {}),
    });
  } catch (err: unknown) {
    const reason =
      err instanceof CustomFactCheckFailure ? err.reason : "CHECK_FAILED";
    if (reason === "ABANDONED") {
      // Someone else already failed and refunded it.
      return;
    }
    try {
      await failCustomFactCheck(deps, customFactCheckId, reason);
    } catch (failErr: unknown) {
      deps.logger.error("Failed to fail Custom FactCheck", {
        customFactCheckId,
        errorName: failErr instanceof Error ? failErr.name : "UnknownError",
      });
    }
  }
}

/**
 * Deletes Custom FactChecks past their expiry, with the pasted or extracted
 * text stored on them. Returns how many were deleted. Never logs input.
 */
export async function deleteExpiredCustomFactChecks(
  deps: Pick<FailDeps, "prisma" | "now">,
): Promise<number> {
  const deleted = await deps.prisma.customFactCheck.deleteMany({
    where: { expiresAt: { lte: deps.now() } },
  });
  return deleted.count;
}

/**
 * Housekeeping run by the internal ingest trigger: fails abandoned checks and
 * deletes expired ones (ADR-0016). Logs and swallows any failure, so it never
 * fails the ingest.
 */
export async function runCustomFactCheckHousekeeping(
  deps: FailDeps,
): Promise<void> {
  try {
    const abandoned = await failAbandonedCustomFactChecks(deps);
    const deleted = await deleteExpiredCustomFactChecks(deps);
    deps.logger.info("Custom FactCheck housekeeping finished", {
      abandoned,
      deleted,
    });
  } catch (err: unknown) {
    deps.logger.error("Custom FactCheck housekeeping failed", {
      errorName: err instanceof Error ? err.name : "UnknownError",
    });
  }
}
