import type { PrismaClient } from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";
import type { ArticleExtractor, RssFetcher } from "./adapters.js";
import {
  collectDigestArticles,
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

// Upper bound on how long one ingest run may hold the single-flight lock. The
// lock lives in an otherwise idle transaction; if a run outlives this, Prisma
// rolls that transaction back and the lock frees itself.
const INGEST_LOCK_MAX_HOLD_MS = 20 * 60 * 1000;

export class IngestAlreadyRunningError extends Error {
  constructor() {
    super("Ingest already running");
    this.name = "IngestAlreadyRunningError";
  }
}

/**
 * Runs `fn` while holding a cluster-wide Postgres advisory lock, so only one
 * ingest runs at a time across the HTTP trigger, the in-process cron and any
 * other backend instance. A transaction-scoped lock is used because it is tied
 * to one connection for its whole life, which a pooled Prisma client cannot
 * guarantee for session-level locks.
 */
export async function withIngestLock<T>(
  prisma: PrismaClient,
  fn: () => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<Array<{ locked: boolean }>>`
        SELECT pg_try_advisory_xact_lock(hashtext('newsbit:ingest')::bigint) AS "locked"
      `;
      if (rows.at(0)?.locked !== true) {
        throw new IngestAlreadyRunningError();
      }
      return fn();
    },
    { maxWait: 10_000, timeout: INGEST_LOCK_MAX_HOLD_MS },
  );
}

export async function runIngestPipeline(
  deps: RunIngestPipelineDeps,
): Promise<IngestPipelineResult> {
  return withIngestLock(deps.prisma, () => runIngestPipelineUnlocked(deps));
}

async function runIngestPipelineUnlocked(
  deps: RunIngestPipelineDeps,
): Promise<IngestPipelineResult> {
  const startedAt = Date.now();
  const runNow = deps.now();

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
      config: deps.config,
    });
    storyCount = synthesis.storyCount;
  }

  const durationMs = Date.now() - startedAt;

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
