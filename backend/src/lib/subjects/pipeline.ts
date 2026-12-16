import type {
  PrismaClient,
  SubjectFailureReason,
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
} from "../publisherStories.js";
import { refundDailyQuota } from "../quota.js";
import type { SubjectConfig } from "./config.js";

export interface RunSubjectJobDeps {
  prisma: PrismaClient;
  logger: Logger;
  webSearcher: WebSearcher;
  articleExtractor: ArticleExtractor;
  customTopicSynthesizer: CustomTopicSynthesizer;
  now: () => Date;
  config: SubjectConfig;
}

/** What a job does. A creation collects a REQUESTED Subject's first Stories. */
export type SubjectJob = { kind: "create" };

const SUBJECT_IN_PROGRESS = [
  "REQUESTED",
  "COLLECTING",
  "SYNTHESISING",
] as const;

class SubjectJobFailure extends Error {
  constructor(readonly reason: SubjectFailureReason) {
    super(reason);
    this.name = "SubjectJobFailure";
  }
}

/**
 * Fails an in-progress Subject, releases its lease, drops anything the job
 * half-wrote and refunds what the job charged, all at once and only once.
 * Returns false when it was no longer in progress.
 */
export async function failSubjectJob(
  deps: Pick<RunSubjectJobDeps, "prisma" | "logger" | "now">,
  subjectId: string,
  reason: SubjectFailureReason,
): Promise<boolean> {
  const refundedUnits = await deps.prisma.$transaction(async (tx) => {
    const failed = await tx.subject.updateMany({
      where: { id: subjectId, status: { in: [...SUBJECT_IN_PROGRESS] } },
      data: {
        status: "FAILED",
        failureReason: reason,
        refunded: true,
        leaseExpiresAt: null,
        finishedAt: deps.now(),
      },
    });
    if (failed.count !== 1) {
      return null;
    }
    await tx.story.deleteMany({ where: { subjectId } });
    await tx.sourceArticle.deleteMany({ where: { subjectId } });
    const job = await tx.subject.findUniqueOrThrow({
      where: { id: subjectId },
      select: { jobUserId: true, jobDateWib: true, unitsCharged: true },
    });
    if (job.jobUserId && job.jobDateWib && job.unitsCharged > 0) {
      await refundDailyQuota(
        tx,
        job.jobUserId,
        job.jobDateWib,
        job.unitsCharged,
      );
      return job.unitsCharged;
    }
    return 0;
  });
  if (refundedUnits === null) {
    return false;
  }
  deps.logger.warn("Subject job failed", {
    subjectId,
    reason,
    refundedUnits,
  });
  return true;
}

async function moveTo(
  prisma: PrismaClient,
  subjectId: string,
  from: (typeof SUBJECT_IN_PROGRESS)[number],
  to: "COLLECTING" | "SYNTHESISING",
): Promise<void> {
  const moved = await prisma.subject.updateMany({
    where: { id: subjectId, status: from },
    data: { status: to },
  });
  if (moved.count !== 1) {
    throw new SubjectJobFailure("ABANDONED");
  }
}

/**
 * Runs one Subject job to READY or FAILED (ADR-0017): searches the
 * Publishers' sites for the Subject's title over the configured window
 * before the job starts, and writes at most `maxStories` public Stories.
 * Never throws; a failure refunds what the job charged. Never logs the
 * keyword or the title.
 */
export async function runSubjectJob(
  deps: RunSubjectJobDeps,
  subjectId: string,
  job: SubjectJob,
): Promise<void> {
  try {
    const subject = await deps.prisma.subject.findUnique({
      where: { id: subjectId },
      select: { title: true },
    });
    if (!subject) {
      return;
    }

    await moveTo(deps.prisma, subjectId, "REQUESTED", "COLLECTING");
    const collectedAt = deps.now();
    const articles = await collectPublisherArticles(deps, subject.title, {
      until: collectedAt,
      windowMs: deps.config.windowMs,
      maxArticles: deps.config.maxArticles,
    });
    if (articles.length === 0) {
      throw new SubjectJobFailure("NOT_ENOUGH_COVERAGE");
    }

    const saved = await savePublisherArticles(
      deps.prisma,
      { subjectId },
      articles,
      deps.now(),
    );
    await moveTo(deps.prisma, subjectId, "COLLECTING", "SYNTHESISING");

    const synthesized = await synthesizePublisherStories(
      deps,
      subject.title,
      saved,
      { maxStories: deps.config.maxStories, logTopic: "subject" },
    );
    // Stories and READY land together, so a failed job leaves no Story.
    await deps.prisma.$transaction(async (tx) => {
      await writePublisherStories(tx, { subjectId }, synthesized);
      const finished = await tx.subject.updateMany({
        where: { id: subjectId, status: "SYNTHESISING" },
        data: {
          status: "READY",
          lastCollectedAt: collectedAt,
          leaseExpiresAt: null,
          finishedAt: deps.now(),
        },
      });
      if (finished.count !== 1) {
        throw new SubjectJobFailure("ABANDONED");
      }
    });
    deps.logger.info("Subject job finished", {
      subjectId,
      kind: job.kind,
      articleCount: saved.length,
      storyCount: synthesized.stories.length,
    });
  } catch (err: unknown) {
    const known =
      err instanceof SubjectJobFailure || err instanceof PublisherStoriesError;
    const reason: SubjectFailureReason = known
      ? err.reason
      : "SYNTHESIS_FAILED";
    if (!known) {
      deps.logger.error("Subject job crashed", {
        subjectId,
        kind: job.kind,
        errorName: err instanceof Error ? err.name : "UnknownError",
      });
    }
    try {
      await failSubjectJob(deps, subjectId, reason);
    } catch (failErr: unknown) {
      deps.logger.error("Failed to fail Subject job", {
        subjectId,
        errorName: failErr instanceof Error ? failErr.name : "UnknownError",
      });
    }
  }
}
