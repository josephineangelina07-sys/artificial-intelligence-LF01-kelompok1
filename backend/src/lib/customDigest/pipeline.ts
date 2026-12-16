import type {
  CustomDigestFailureReason,
  Prisma,
  PrismaClient,
} from "../../generated/prisma/client.js";
import type { WebSearcher } from "../factCheck/tavily.js";
import type { ArticleExtractor } from "../ingest/adapters.js";
import {
  ALLOWED_PUBLISHER_DOMAINS,
  normalizeCanonicalUrl,
  type PublisherName,
} from "../ingest/feeds.js";
import type { CustomTopicSynthesizer } from "../ingest/openrouter.js";
import { validateSynthesisStories } from "../ingest/synthesizer.js";
import type { Logger } from "../logger.js";
import { refundDailyQuota } from "../quota.js";
import {
  CUSTOM_DIGEST_EXTRACT_CONCURRENCY,
  CUSTOM_DIGEST_FRESHNESS_MS,
  type CustomDigestConfig,
} from "./config.js";

const PUBLISHER_BY_DOMAIN: Record<
  (typeof ALLOWED_PUBLISHER_DOMAINS)[number],
  PublisherName
> = {
  "cnnindonesia.com": "CNN Indonesia",
  "detik.com": "Detik",
  "antaranews.com": "ANTARA",
};

export function publisherForUrl(url: string): PublisherName | null {
  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const domain of ALLOWED_PUBLISHER_DOMAINS) {
    if (hostname === domain || hostname.endsWith(`.${domain}`)) {
      return PUBLISHER_BY_DOMAIN[domain];
    }
  }
  return null;
}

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
  // One transaction: `refunded: true` is never visible (or left behind by a
  // crash) without the units actually given back.
  const row = await deps.prisma.$transaction(async (tx) => {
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

    const charged = await tx.customDigest.findUniqueOrThrow({
      where: { id: customDigestId },
      select: { userId: true, dateWib: true, unitsCharged: true },
    });
    if (charged.unitsCharged > 0) {
      await refundDailyQuota(
        tx,
        charged.userId,
        charged.dateWib,
        charged.unitsCharged,
      );
    }
    return charged;
  });
  if (!row) {
    return false;
  }
  deps.logger.warn("Custom Digest failed", {
    customDigestId,
    reason,
    refundedUnits: row.unitsCharged,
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

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

interface CollectedArticle {
  sourceName: PublisherName;
  canonicalUrl: string;
  title: string;
  imageUrl: string | null;
  extractedText: string;
  isExcerptOnly: boolean;
  publishedAt: Date;
}

async function collectArticles(
  deps: RunCustomDigestDeps,
  subject: string,
  requestedAt: Date,
): Promise<CollectedArticle[]> {
  let results;
  try {
    results = await deps.webSearcher.search(subject, {
      topic: "news",
      days: 1,
      includeDomains: ALLOWED_PUBLISHER_DOMAINS,
      maxResults: deps.config.maxArticles,
    });
  } catch {
    throw new CustomDigestFailure("SEARCH_FAILED");
  }

  const windowStart = requestedAt.getTime() - CUSTOM_DIGEST_FRESHNESS_MS;
  const seen = new Set<string>();
  const candidates: Array<{
    sourceName: PublisherName;
    canonicalUrl: string;
    title: string;
    snippet: string;
    publishedAt: Date;
  }> = [];
  for (const result of results) {
    const canonicalUrl = normalizeCanonicalUrl(result.url);
    const sourceName = canonicalUrl ? publisherForUrl(canonicalUrl) : null;
    if (!canonicalUrl || !sourceName || seen.has(canonicalUrl)) {
      continue;
    }
    const publishedAt = result.publishedAt ?? requestedAt;
    const publishedMs = publishedAt.getTime();
    if (publishedMs < windowStart || publishedMs > requestedAt.getTime()) {
      continue;
    }
    seen.add(canonicalUrl);
    candidates.push({
      sourceName,
      canonicalUrl,
      title: result.title,
      snippet: result.snippet,
      publishedAt,
    });
    if (candidates.length >= deps.config.maxArticles) {
      break;
    }
  }

  const extracted = await mapWithConcurrency(
    candidates,
    CUSTOM_DIGEST_EXTRACT_CONCURRENCY,
    async (candidate): Promise<CollectedArticle | null> => {
      let text: string | null = null;
      let imageUrl: string | null = null;
      try {
        const article = await deps.articleExtractor.extract(
          candidate.canonicalUrl,
        );
        text = article?.text.trim() || null;
        imageUrl = article?.imageUrl ?? null;
      } catch {
        // Fall back to the search snippet below.
      }
      const fallback = candidate.snippet.trim();
      if (!text && !fallback) {
        return null;
      }
      return {
        sourceName: candidate.sourceName,
        canonicalUrl: candidate.canonicalUrl,
        title: candidate.title,
        imageUrl,
        extractedText: text ?? fallback,
        isExcerptOnly: text === null,
        publishedAt: candidate.publishedAt,
      };
    },
  );
  return extracted.filter((item): item is CollectedArticle => item !== null);
}

type ValidatedStory = Extract<
  ReturnType<typeof validateSynthesisStories>,
  { ok: true }
>["stories"][number];

/**
 * Writes the Stories and marks the Custom Digest READY in one transaction,
 * so a run that was meanwhile failed as abandoned writes nothing.
 */
async function persistStoriesAndFinish(
  prisma: PrismaClient,
  customDigestId: string,
  stories: readonly ValidatedStory[],
  articlesById: ReadonlyMap<string, { sourceName: string }>,
  finishedAt: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    for (const story of stories) {
      const sourceCount = new Set(
        story.uniqueSourceArticleIds.map(
          (id) => articlesById.get(id)?.sourceName,
        ),
      ).size;
      const createdStory = await tx.story.create({
        data: {
          customDigestId,
          title: story.title,
          summary: story.summary,
          keyPoints: story.keyPoints,
          ...(story.brief
            ? { brief: story.brief as unknown as Prisma.InputJsonValue }
            : {}),
          perspectiveComparison: story.perspectiveComparison,
          sourceCount,
        },
        select: { id: true },
      });
      await tx.sourceArticle.updateMany({
        where: { id: { in: story.uniqueSourceArticleIds }, customDigestId },
        data: { storyId: createdStory.id },
      });
    }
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
    const articles = await collectArticles(
      deps,
      digest.subject,
      digest.requestedAt,
    );
    if (articles.length === 0) {
      throw new CustomDigestFailure("NO_ARTICLES");
    }

    const created = await deps.prisma.sourceArticle.createManyAndReturn({
      data: articles.map((article) => ({
        customDigestId,
        ...article,
        fetchedAt: deps.now(),
      })),
      skipDuplicates: true,
      select: {
        id: true,
        sourceName: true,
        title: true,
        extractedText: true,
        publishedAt: true,
      },
    });
    await moveTo(deps.prisma, customDigestId, "COLLECTING", "SYNTHESISING");

    let raw: string;
    try {
      raw = await deps.customTopicSynthesizer.synthesizeCustomTopic(
        digest.subject,
        created.map((row) => ({
          ...row,
          sourceName: row.sourceName as PublisherName,
        })),
        { maxStories: deps.config.maxStories },
      );
    } catch {
      throw new CustomDigestFailure("SYNTHESIS_FAILED");
    }

    const articlesById = new Map(created.map((row) => [row.id, row]));
    const validated = validateSynthesisStories(
      raw,
      articlesById,
      new Set(),
      new Map(),
      deps.logger,
      "custom",
    );
    if (!validated.ok || validated.stories.length === 0) {
      throw new CustomDigestFailure("SYNTHESIS_FAILED");
    }

    const stories = validated.stories.slice(0, deps.config.maxStories);
    await persistStoriesAndFinish(
      deps.prisma,
      customDigestId,
      stories,
      articlesById,
      deps.now(),
    );
    deps.logger.info("Custom Digest ready", {
      customDigestId,
      articleCount: created.length,
      storyCount: stories.length,
    });
  } catch (err: unknown) {
    const reason: CustomDigestFailureReason =
      err instanceof CustomDigestFailure ? err.reason : "SYNTHESIS_FAILED";
    if (!(err instanceof CustomDigestFailure)) {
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
