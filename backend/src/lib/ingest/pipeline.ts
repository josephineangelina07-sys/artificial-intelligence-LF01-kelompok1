import type {
  IngestRunStatus,
  Prisma,
  PrismaClient,
} from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";
import { formatErrorReason } from "../errors.js";
import { getWibDateString } from "../wib.js";
import type { ArticleExtractor, RssFetcher } from "./adapters.js";
import {
  collectDigestArticles,
  isPrismaUniqueViolation,
  type FailedSourceSummary,
  type IngestConfig,
} from "./collector.js";
import type { FeedConfig } from "./feeds.js";
import type { StorySynthesizer } from "./openrouter.js";
import { synthesizeDigestStories } from "./synthesizer.js";

export interface RunIngestPipelineDeps {
  prisma: PrismaClient;
  logger: Logger;
  feedRegistry: readonly FeedConfig[];
  rssFetcher: RssFetcher;
  articleExtractor: ArticleExtractor;
  storySynthesizer: StorySynthesizer;
  now: () => Date;
  force?: boolean;
  config?: IngestConfig;
}

export interface IngestPipelineResult {
  digestDate: string;
  digestId: string | null;
  succeededSources: string[];
  failedSources: FailedSourceSummary[];
  articleCount: number;
  storyCount: number;
  durationMs: number;
}

export interface StartedIngestRun {
  runId: string;
  status: IngestRunStatus;
  digestDate: string;
  force: boolean;
  startedAt: Date;
}

export const DEFAULT_INGEST_LEASE_MS = 3 * 60 * 1000;
export const DEFAULT_INGEST_HEARTBEAT_INTERVAL_MS = 30 * 1000;
export const DEFAULT_INGEST_MAX_RUN_MS = 20 * 60 * 1000;
export const INGEST_LEASE_EXPIRED_MESSAGE =
  "Ingest lease expired before completion";

export class IngestAlreadyRunningError extends Error {
  constructor() {
    super("Ingest already running");
    this.name = "IngestAlreadyRunningError";
  }
}

const STARTED_INGEST_RUN_SELECT = {
  id: true,
  status: true,
  digestDate: true,
  force: true,
  startedAt: true,
} satisfies Prisma.IngestRunSelect;

interface AcquireLeaseOptions {
  digestDate: string;
  force: boolean;
  now: Date;
  leaseDurationMs: number;
}

async function acquireIngestRunLease(
  prisma: PrismaClient,
  options: AcquireLeaseOptions,
): Promise<StartedIngestRun> {
  const leaseExpiresAt = new Date(
    options.now.getTime() + options.leaseDurationMs,
  );

  try {
    const created = await prisma.$transaction(async (tx) => {
      await tx.ingestRun.updateMany({
        where: {
          status: "RUNNING",
          leaseExpiresAt: { lt: options.now },
        },
        data: {
          status: "FAILED",
          finishedAt: options.now,
          errorMessage: INGEST_LEASE_EXPIRED_MESSAGE,
        },
      });

      return tx.ingestRun.create({
        data: {
          digestDate: options.digestDate,
          force: options.force,
          status: "RUNNING",
          startedAt: options.now,
          leaseExpiresAt,
        },
        select: STARTED_INGEST_RUN_SELECT,
      });
    });

    return {
      runId: created.id,
      status: created.status,
      digestDate: created.digestDate,
      force: created.force,
      startedAt: created.startedAt,
    };
  } catch (err: unknown) {
    if (isPrismaUniqueViolation(err)) {
      throw new IngestAlreadyRunningError();
    }
    throw err;
  }
}

async function renewIngestLease(
  deps: Pick<RunIngestPipelineDeps, "prisma" | "logger" | "now">,
  runId: string,
): Promise<void> {
  const leaseExpiresAt = new Date(
    deps.now().getTime() + DEFAULT_INGEST_LEASE_MS,
  );
  try {
    await deps.prisma.ingestRun.updateMany({
      where: { id: runId, status: "RUNNING" },
      data: { leaseExpiresAt },
    });
  } catch (err: unknown) {
    deps.logger.warn("Failed to renew IngestRun lease", {
      runId,
      error: formatErrorReason(err),
    });
  }
}

async function finalizeIngestRun(
  deps: Pick<RunIngestPipelineDeps, "prisma" | "logger" | "now">,
  started: StartedIngestRun,
  durationMs: number,
  result: IngestPipelineResult | null,
  failure: unknown,
): Promise<void> {
  const finishedAt = deps.now();
  try {
    if (result !== null) {
      await deps.prisma.ingestRun.updateMany({
        where: { id: started.runId, status: "RUNNING" },
        data: {
          status: "COMPLETED",
          finishedAt,
          succeededSources: result.succeededSources,
          failedSources:
            result.failedSources as unknown as Prisma.InputJsonValue,
          articleCount: result.articleCount,
          storyCount: result.storyCount,
          durationMs,
          errorMessage: null,
        },
      });
      return;
    }

    const errorMessage = formatErrorReason(failure);
    deps.logger.error("Ingest pipeline failed", {
      runId: started.runId,
      digestDate: started.digestDate,
      force: started.force,
      durationMs,
      error: errorMessage,
    });

    await deps.prisma.ingestRun.updateMany({
      where: { id: started.runId, status: "RUNNING" },
      data: {
        status: "FAILED",
        finishedAt,
        durationMs,
        errorMessage,
      },
    });
  } catch (err: unknown) {
    deps.logger.error("Failed to persist IngestRun final status", {
      runId: started.runId,
      error: formatErrorReason(err),
    });
  }
}

async function executeAcquiredIngestRun(
  started: StartedIngestRun,
  runNow: Date,
  deps: RunIngestPipelineDeps,
): Promise<IngestPipelineResult> {
  const startedAtMs = Date.now();
  const maxRunDurationMs =
    deps.config?.maxRunDurationMs ?? DEFAULT_INGEST_MAX_RUN_MS;

  let finished = false;
  let result: IngestPipelineResult | null = null;
  let failure: unknown = null;
  let capTimer: ReturnType<typeof setTimeout> | undefined;

  const heartbeatTimer = setInterval(() => {
    if (!finished) {
      void renewIngestLease(deps, started.runId);
    }
  }, DEFAULT_INGEST_HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref();

  try {
    const pipelinePromise = runIngestPipelineUnlocked(
      deps,
      runNow,
      startedAtMs,
    );
    // Prevent late unhandled rejections if the hard execution cap wins the race.
    pipelinePromise.catch(() => undefined);

    const capPromise = new Promise<never>((_resolve, reject) => {
      capTimer = setTimeout(() => {
        reject(
          new Error(`Ingest run exceeded ${maxRunDurationMs}ms execution cap`),
        );
      }, maxRunDurationMs);
      capTimer.unref();
    });

    result = await Promise.race([pipelinePromise, capPromise]);
    return result;
  } catch (err: unknown) {
    failure = err;
    throw err;
  } finally {
    finished = true;
    clearInterval(heartbeatTimer);
    clearTimeout(capTimer);
    const durationMs = result?.durationMs ?? Date.now() - startedAtMs;
    await finalizeIngestRun(deps, started, durationMs, result, failure);
  }
}

async function prepareIngestRun(
  deps: RunIngestPipelineDeps,
): Promise<{ started: StartedIngestRun; runNow: Date }> {
  const runNow = deps.now();
  const started = await acquireIngestRunLease(deps.prisma, {
    digestDate: getWibDateString(runNow),
    force: deps.force ?? false,
    now: runNow,
    leaseDurationMs: DEFAULT_INGEST_LEASE_MS,
  });
  return { started, runNow };
}

export async function startIngestRun(
  deps: RunIngestPipelineDeps,
): Promise<StartedIngestRun> {
  const { started, runNow } = await prepareIngestRun(deps);

  void executeAcquiredIngestRun(started, runNow, deps).catch(() => undefined);
  return started;
}

export async function runIngestPipeline(
  deps: RunIngestPipelineDeps,
): Promise<IngestPipelineResult> {
  const { started, runNow } = await prepareIngestRun(deps);

  return executeAcquiredIngestRun(started, runNow, deps);
}

async function runIngestPipelineUnlocked(
  deps: RunIngestPipelineDeps,
  runNow: Date,
  startedAtMs: number,
): Promise<IngestPipelineResult> {
  const collection = await collectDigestArticles({
    prisma: deps.prisma,
    logger: deps.logger,
    feedRegistry: deps.feedRegistry,
    rssFetcher: deps.rssFetcher,
    articleExtractor: deps.articleExtractor,
    now: () => runNow,
    force: deps.force ?? false,
    config: deps.config,
  });

  let storyCount = 0;
  if (collection.digestId && collection.persistedArticles.length > 0) {
    const synthesis = await synthesizeDigestStories({
      prisma: deps.prisma,
      logger: deps.logger,
      storySynthesizer: deps.storySynthesizer,
      digestId: collection.digestId,
      runNow,
      articles: collection.persistedArticles,
      force: deps.force ?? false,
      config: deps.config,
    });
    storyCount = synthesis.storyCount;
  }

  const durationMs = Date.now() - startedAtMs;

  deps.logger.info("Ingest pipeline completed", {
    digestDate: collection.digestDate,
    force: deps.force ?? false,
    articleCount: collection.articleCount,
    storyCount,
    durationMs,
  });

  return {
    digestDate: collection.digestDate,
    digestId: collection.digestId,
    succeededSources: collection.succeededSources,
    failedSources: collection.failedSources,
    articleCount: collection.articleCount,
    storyCount,
    durationMs,
  };
}
