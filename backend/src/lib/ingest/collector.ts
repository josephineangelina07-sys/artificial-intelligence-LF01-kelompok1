import type { CanonicalTopicSlug } from "../../db/seedTopics.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";
import { formatErrorReason } from "../errors.js";
import { getWibDateString } from "../wib.js";
import {
  normalizeExtractedText,
  type ArticleExtractor,
  type RawRssItem,
  type RssFetcher,
} from "./adapters.js";
import {
  assertAllowedHttpsUrl,
  normalizeAllowedImageUrl,
  normalizeCanonicalUrl,
  PolicyUrlError,
  type FeedConfig,
  type PublisherName,
} from "./feeds.js";

export const MAX_EXTRACTED_TEXT_LENGTH = 15_000;
export const DEFAULT_MIN_EXTRACTED_TEXT_LENGTH = 200;
export const DEFAULT_FEED_TIMEOUT_MS = 10_000;
export const DEFAULT_ARTICLE_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_RETRIES = 2;
export const DEFAULT_RETRY_BASE_DELAY_MS = 500;
export const DEFAULT_FRESHNESS_WINDOW_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_EXTRACTION_CONCURRENCY = 6;

export interface IngestConfig {
  feedTimeoutMs?: number;
  articleTimeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  freshnessWindowMs?: number;
  minExtractedTextLength?: number;
  extractionConcurrency?: number;
  llmTimeoutMs?: number;
  maxArticlesPerTopic?: number;
  maxGeneralArticles?: number;
  maxArticlePromptChars?: number;
  synthesisConcurrency?: number;
  storylineLookbackDays?: number;
  maxStorylineCandidates?: number;
  maxCandidateSummaryChars?: number;
  maxRunDurationMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface CollectDigestArticlesDeps {
  prisma: PrismaClient;
  logger: Logger;
  feedRegistry: readonly FeedConfig[];
  rssFetcher: RssFetcher;
  articleExtractor: ArticleExtractor;
  now: () => Date;
  force?: boolean;
  config?: IngestConfig;
}

export interface PersistedIngestArticle {
  id: string;
  digestId: string;
  sourceName: PublisherName;
  topicSlug: CanonicalTopicSlug | null;
  canonicalUrl: string;
  title: string;
  imageUrl?: string | null;
  extractedText: string | null;
  isExcerptOnly: boolean;
  publishedAt: Date;
}

export interface FailedSourceSummary {
  sourceName: string;
  reason: string;
}

export interface IngestCollectionResult {
  digestDate: string;
  digestId: string | null;
  succeededSources: string[];
  failedSources: FailedSourceSummary[];
  articleCount: number;
  storyCount: number;
  durationMs: number;
  persistedArticles: PersistedIngestArticle[];
}

interface CandidateArticle {
  sourceName: PublisherName;
  topicSlug: CanonicalTopicSlug | null;
  canonicalUrl: string;
  title: string;
  description: string;
  imageUrl: string | null;
  publishedAt: Date;
}

interface FeedOutcome {
  feed: FeedConfig;
  ok: boolean;
  reason?: string;
  candidates: CandidateArticle[];
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function parsePubDate(raw: string | undefined): Date | null {
  if (!raw) {
    return null;
  }

  const normalized = raw
    .trim()
    .replace(/\bWIB\b/i, "+0700")
    .replace(/\bWITA\b/i, "+0800")
    .replace(/\bWIT\b/i, "+0900");

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

function stripHtmlTags(raw: string): string {
  return normalizeExtractedText(raw.replace(/<[^>]*>/g, " "));
}

function buildExcerptFallback(title: string, description: string): string {
  const cleanTitle = stripHtmlTags(title);
  const cleanDescription = stripHtmlTags(description);
  const combined =
    cleanDescription && cleanDescription !== cleanTitle
      ? `${cleanTitle}\n\n${cleanDescription}`
      : cleanTitle;
  return combined.slice(0, MAX_EXTRACTED_TEXT_LENGTH);
}

export async function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    controller.abort();
  }
}

interface FeedRetryOptions {
  timeoutMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  sleep: (ms: number) => Promise<void>;
}

async function fetchFeedWithRetries(
  feed: FeedConfig,
  rssFetcher: RssFetcher,
  options: FeedRetryOptions,
): Promise<RawRssItem[]> {
  assertAllowedHttpsUrl(feed.url);

  let lastError: unknown;
  for (let attempt = 0; attempt <= options.maxRetries; attempt += 1) {
    if (attempt > 0) {
      const delayMs = options.retryBaseDelayMs * 2 ** (attempt - 1);
      await options.sleep(delayMs);
    }

    try {
      return await withTimeout(
        (signal) => rssFetcher.fetchFeed(feed.url, { signal }),
        options.timeoutMs,
        `Feed ${feed.id}`,
      );
    } catch (err: unknown) {
      if (err instanceof PolicyUrlError) {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError;
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex]);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

export function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}

async function findOrCreateDigest(
  prisma: PrismaClient,
  digestDate: string,
  now: Date,
): Promise<{ id: string }> {
  const existing = await prisma.digest.findUnique({
    where: { digestDate },
    select: { id: true },
  });

  if (existing) {
    return prisma.digest.update({
      where: { id: existing.id },
      data: { updatedAt: now },
      select: { id: true },
    });
  }

  try {
    return await prisma.digest.create({
      data: { digestDate, createdAt: now, updatedAt: now },
      select: { id: true },
    });
  } catch (err: unknown) {
    if (!isPrismaUniqueViolation(err)) {
      throw err;
    }
    const raced = await prisma.digest.findUniqueOrThrow({
      where: { digestDate },
      select: { id: true },
    });
    return prisma.digest.update({
      where: { id: raced.id },
      data: { updatedAt: now },
      select: { id: true },
    });
  }
}

async function collectSingleFeed(
  feed: FeedConfig,
  rssFetcher: RssFetcher,
  logger: Logger,
  cutoffMs: number,
  retryOptions: FeedRetryOptions,
): Promise<FeedOutcome> {
  let items: RawRssItem[];
  try {
    items = await fetchFeedWithRetries(feed, rssFetcher, retryOptions);
  } catch (err: unknown) {
    const reason = formatErrorReason(err);
    logger.warn("RSS feed fetch failed", {
      feedId: feed.id,
      sourceName: feed.sourceName,
      reason,
    });
    return { feed, ok: false, reason, candidates: [] };
  }

  if (items.length === 0) {
    const reason = "Feed returned zero items";
    logger.warn("RSS feed empty", {
      feedId: feed.id,
      sourceName: feed.sourceName,
    });
    return { feed, ok: false, reason, candidates: [] };
  }

  let latestPubDateMs = -Infinity;
  const parsedItems: Array<{ item: RawRssItem; publishedAt: Date }> = [];
  for (const item of items) {
    const parsedDate = parsePubDate(item.pubDate);
    if (parsedDate) {
      const ts = parsedDate.getTime();
      if (ts > latestPubDateMs) {
        latestPubDateMs = ts;
      }
      parsedItems.push({ item, publishedAt: parsedDate });
    }
  }

  if (!Number.isFinite(latestPubDateMs) || latestPubDateMs < cutoffMs) {
    const reason = Number.isFinite(latestPubDateMs)
      ? `Zombie RSS feed: latest pubDate (${new Date(latestPubDateMs).toISOString()}) is older than 24h`
      : "Zombie RSS feed: missing valid pubDate";
    logger.warn("Skipping zombie/stale RSS feed", {
      feedId: feed.id,
      sourceName: feed.sourceName,
      reason,
    });
    return { feed, ok: false, reason, candidates: [] };
  }

  const candidates: CandidateArticle[] = [];
  for (const { item, publishedAt } of parsedItems) {
    if (publishedAt.getTime() < cutoffMs) {
      continue;
    }

    const title = item.title.trim();
    if (!title) {
      continue;
    }

    const canonicalUrl = normalizeCanonicalUrl(item.link);
    if (!canonicalUrl) {
      logger.warn("Skipping RSS item with invalid or disallowed URL", {
        feedId: feed.id,
        sourceName: feed.sourceName,
        link: item.link,
      });
      continue;
    }

    candidates.push({
      sourceName: feed.sourceName,
      topicSlug: feed.topicSlug,
      canonicalUrl,
      title,
      description: item.description ?? "",
      imageUrl: normalizeAllowedImageUrl(item.imageUrl, canonicalUrl),
      publishedAt,
    });
  }

  return { feed, ok: true, candidates };
}

function summarizePublisherOutcomes(feedOutcomes: readonly FeedOutcome[]): {
  succeededSources: string[];
  failedSources: FailedSourceSummary[];
} {
  const publisherStats = new Map<
    PublisherName,
    { succeeded: number; failedReasons: string[] }
  >();

  for (const outcome of feedOutcomes) {
    const entry = publisherStats.get(outcome.feed.sourceName) ?? {
      succeeded: 0,
      failedReasons: [],
    };
    if (outcome.ok) {
      entry.succeeded += 1;
    } else if (outcome.reason) {
      entry.failedReasons.push(outcome.reason);
    }
    publisherStats.set(outcome.feed.sourceName, entry);
  }

  const succeededSources: string[] = [];
  const failedSources: FailedSourceSummary[] = [];
  for (const [sourceName, stats] of publisherStats.entries()) {
    if (stats.succeeded > 0) {
      succeededSources.push(sourceName);
    } else {
      failedSources.push({
        sourceName,
        reason: stats.failedReasons[0] ?? "All feeds failed",
      });
    }
  }
  succeededSources.sort();
  failedSources.sort((a, b) => a.sourceName.localeCompare(b.sourceName));

  return { succeededSources, failedSources };
}

async function deduplicateCandidates(
  prisma: PrismaClient,
  feedOutcomes: readonly FeedOutcome[],
  excludeDigestId?: string,
): Promise<CandidateArticle[]> {
  const dedupedByUrl = new Map<string, CandidateArticle>();
  for (const outcome of feedOutcomes) {
    if (!outcome.ok) {
      continue;
    }
    for (const candidate of outcome.candidates) {
      const existing = dedupedByUrl.get(candidate.canonicalUrl);
      if (!existing) {
        dedupedByUrl.set(candidate.canonicalUrl, candidate);
      } else if (existing.topicSlug === null && candidate.topicSlug !== null) {
        dedupedByUrl.set(candidate.canonicalUrl, candidate);
      }
    }
  }

  const candidateUrls = Array.from(dedupedByUrl.keys());
  if (candidateUrls.length === 0) {
    return [];
  }

  const existingRows = await prisma.sourceArticle.findMany({
    // Only Digest articles count: the same URL may also sit in a Custom
    // Digest or a Subject (ADR-0015, ADR-0017).
    where: excludeDigestId
      ? {
          canonicalUrl: { in: candidateUrls },
          AND: [
            { digestId: { not: null } },
            { digestId: { not: excludeDigestId } },
          ],
        }
      : { canonicalUrl: { in: candidateUrls }, digestId: { not: null } },
    select: { canonicalUrl: true },
  });
  const existingUrlSet = new Set(existingRows.map((row) => row.canonicalUrl));
  return Array.from(dedupedByUrl.values()).filter(
    (candidate) => !existingUrlSet.has(candidate.canonicalUrl),
  );
}

interface ExtractedCandidate {
  candidate: CandidateArticle;
  imageUrl: string | null;
  extractedText: string;
  isExcerptOnly: boolean;
}

async function extractArticleBodies(
  candidates: readonly CandidateArticle[],
  articleExtractor: ArticleExtractor,
  logger: Logger,
  options: {
    articleTimeoutMs: number;
    minExtractedTextLength: number;
    extractionConcurrency: number;
  },
): Promise<{ items: ExtractedCandidate[]; excerptOnlyCount: number }> {
  let excerptOnlyCount = 0;

  const items = await mapWithConcurrency(
    candidates,
    options.extractionConcurrency,
    async (candidate): Promise<ExtractedCandidate> => {
      let extractedText: string | null = null;
      let extractedImageUrl: string | null = null;
      let isExcerptOnly = false;

      try {
        const extracted = await withTimeout(
          (signal) =>
            articleExtractor.extract(candidate.canonicalUrl, { signal }),
          options.articleTimeoutMs,
          `Article ${candidate.canonicalUrl}`,
        );
        extractedImageUrl = normalizeAllowedImageUrl(
          extracted?.imageUrl,
          candidate.canonicalUrl,
        );
        const cleaned = extracted?.text
          ? normalizeExtractedText(extracted.text)
          : "";
        if (cleaned.length >= options.minExtractedTextLength) {
          extractedText = cleaned.slice(0, MAX_EXTRACTED_TEXT_LENGTH);
        }
      } catch (err: unknown) {
        logger.warn("Article extraction failed; falling back to excerpt", {
          sourceName: candidate.sourceName,
          canonicalUrl: candidate.canonicalUrl,
          reason: formatErrorReason(err),
        });
      }

      if (extractedText === null) {
        extractedText = buildExcerptFallback(
          candidate.title,
          candidate.description,
        );
        isExcerptOnly = true;
        excerptOnlyCount += 1;
      }

      return {
        candidate,
        imageUrl: extractedImageUrl ?? candidate.imageUrl,
        extractedText,
        isExcerptOnly,
      };
    },
  );

  return { items, excerptOnlyCount };
}

async function persistCollectedArticles(
  prisma: PrismaClient,
  logger: Logger,
  digestDate: string,
  runNow: Date,
  extractedArticles: readonly ExtractedCandidate[],
  options: {
    force: boolean;
    existingDigestId: string | null;
    succeededSourcesCount: number;
    failedSourcesCount: number;
  },
): Promise<{
  digestId: string | null;
  persistedArticles: PersistedIngestArticle[];
}> {
  const topicByUrl = new Map(
    extractedArticles.map((item) => [
      item.candidate.canonicalUrl,
      item.candidate.topicSlug,
    ]),
  );

  const insertArticles = async (
    db: Pick<PrismaClient, "sourceArticle">,
    digestId: string,
  ): Promise<PersistedIngestArticle[]> => {
    const created = await db.sourceArticle.createManyAndReturn({
      data: extractedArticles.map((item) => ({
        digestId,
        sourceName: item.candidate.sourceName,
        canonicalUrl: item.candidate.canonicalUrl,
        title: item.candidate.title,
        imageUrl: item.imageUrl,
        extractedText: item.extractedText,
        isExcerptOnly: item.isExcerptOnly,
        publishedAt: item.candidate.publishedAt,
        fetchedAt: runNow,
      })),
      skipDuplicates: true,
      select: {
        id: true,
        digestId: true,
        sourceName: true,
        canonicalUrl: true,
        title: true,
        imageUrl: true,
        extractedText: true,
        isExcerptOnly: true,
        publishedAt: true,
      },
    });

    return created.map((row) => ({
      ...row,
      digestId,
      sourceName: row.sourceName as PublisherName,
      topicSlug: topicByUrl.get(row.canonicalUrl) ?? null,
    }));
  };

  if (options.force && options.existingDigestId) {
    const isTotalOutage =
      options.succeededSourcesCount === 0 && options.failedSourcesCount > 0;
    if (isTotalOutage) {
      logger.warn("Skipping force rebuild during total RSS outage", {
        digestDate,
        existingDigestId: options.existingDigestId,
      });
      return { digestId: options.existingDigestId, persistedArticles: [] };
    }

    const existingDigestId = options.existingDigestId;
    return prisma.$transaction(async (tx) => {
      await tx.story.deleteMany({ where: { digestId: existingDigestId } });
      await tx.sourceArticle.deleteMany({
        where: { digestId: existingDigestId },
      });

      if (extractedArticles.length === 0) {
        await tx.digest.delete({ where: { id: existingDigestId } });
        return { digestId: null, persistedArticles: [] };
      }

      await tx.digest.update({
        where: { id: existingDigestId },
        data: { updatedAt: runNow },
      });
      const persistedArticles = await insertArticles(tx, existingDigestId);
      return { digestId: existingDigestId, persistedArticles };
    });
  }

  if (extractedArticles.length === 0) {
    if (options.existingDigestId && options.succeededSourcesCount > 0) {
      await prisma.digest.update({
        where: { id: options.existingDigestId },
        data: { updatedAt: runNow },
      });
      return { digestId: options.existingDigestId, persistedArticles: [] };
    }
    return { digestId: null, persistedArticles: [] };
  }

  const digest = await findOrCreateDigest(prisma, digestDate, runNow);
  const persistedArticles = await insertArticles(prisma, digest.id);
  return { digestId: digest.id, persistedArticles };
}

export async function collectDigestArticles(
  deps: CollectDigestArticlesDeps,
): Promise<IngestCollectionResult> {
  const startedAt = Date.now();
  const runNow = deps.now();
  const digestDate = getWibDateString(runNow);
  const force = deps.force ?? false;

  const retryOptions: FeedRetryOptions = {
    timeoutMs: deps.config?.feedTimeoutMs ?? DEFAULT_FEED_TIMEOUT_MS,
    maxRetries: deps.config?.maxRetries ?? DEFAULT_MAX_RETRIES,
    retryBaseDelayMs:
      deps.config?.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
    sleep: deps.config?.sleep ?? defaultSleep,
  };
  const articleTimeoutMs =
    deps.config?.articleTimeoutMs ?? DEFAULT_ARTICLE_TIMEOUT_MS;
  const freshnessWindowMs =
    deps.config?.freshnessWindowMs ?? DEFAULT_FRESHNESS_WINDOW_MS;
  const minExtractedTextLength =
    deps.config?.minExtractedTextLength ?? DEFAULT_MIN_EXTRACTED_TEXT_LENGTH;
  const extractionConcurrency =
    deps.config?.extractionConcurrency ?? DEFAULT_EXTRACTION_CONCURRENCY;

  const cutoffMs = runNow.getTime() - freshnessWindowMs;

  const existingDigest = await deps.prisma.digest.findUnique({
    where: { digestDate },
    select: { id: true },
  });

  const feedOutcomes = await Promise.all(
    deps.feedRegistry.map((feed) =>
      collectSingleFeed(
        feed,
        deps.rssFetcher,
        deps.logger,
        cutoffMs,
        retryOptions,
      ),
    ),
  );

  const { succeededSources, failedSources } =
    summarizePublisherOutcomes(feedOutcomes);

  const newCandidates = await deduplicateCandidates(
    deps.prisma,
    feedOutcomes,
    force ? existingDigest?.id : undefined,
  );

  const { items: extractedArticles, excerptOnlyCount } =
    await extractArticleBodies(
      newCandidates,
      deps.articleExtractor,
      deps.logger,
      {
        articleTimeoutMs,
        minExtractedTextLength,
        extractionConcurrency,
      },
    );

  const { digestId, persistedArticles } = await persistCollectedArticles(
    deps.prisma,
    deps.logger,
    digestDate,
    runNow,
    extractedArticles,
    {
      force,
      existingDigestId: existingDigest?.id ?? null,
      succeededSourcesCount: succeededSources.length,
      failedSourcesCount: failedSources.length,
    },
  );

  const durationMs = Date.now() - startedAt;

  deps.logger.info("Ingest collection completed", {
    digestDate,
    succeededSources,
    failedSourceCount: failedSources.length,
    articleCount: persistedArticles.length,
    excerptOnlyCount,
    durationMs,
  });

  return {
    digestDate,
    digestId,
    succeededSources,
    failedSources,
    articleCount: persistedArticles.length,
    storyCount: 0,
    durationMs,
    persistedArticles,
  };
}
