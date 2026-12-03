import type { PrismaClient } from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";
import type { ArticleExtractor, RssFetcher } from "./adapters.js";
import {
  collectDigestArticles,
  type FailedSourceSummary,
  type IngestConfig,
} from "./collector.js";
import type { FeedConfig } from "./feeds.js";
import type { StorySynthesizer } from "./gemini.js";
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

export async function runIngestPipeline(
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
