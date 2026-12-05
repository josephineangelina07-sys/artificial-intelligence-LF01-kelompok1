import { z } from "zod";
import {
  CANONICAL_TOPIC_SLUGS,
  type CanonicalTopicSlug,
} from "../../db/seedTopics.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";
import {
  formatErrorReason,
  mapWithConcurrency,
  withTimeout,
  type IngestConfig,
  type PersistedIngestArticle,
} from "./collector.js";
import type { StorySynthesizer, SynthesisArticleInput } from "./groq.js";

// Sized for Groq Developer Plan (~250K TPM / 1,000 RPM) with a per-Topic
// cap as a cost guardrail. The timeout leaves room for groq-sdk's retry-after
// waits on transient 429/5xx responses.
export const DEFAULT_LLM_TIMEOUT_MS = 120_000;
export const DEFAULT_MAX_ARTICLES_PER_TOPIC = 20;
export const DEFAULT_SYNTHESIS_CHUNK_SIZE = 20;
export const DEFAULT_MAX_ARTICLE_PROMPT_CHARS = 1_500;
export const DEFAULT_SYNTHESIS_CONCURRENCY = 3;

const FRESHNESS_WINDOW_MS = 24 * 60 * 60 * 1000;

const INDONESIAN_STOPWORDS = new Set([
  "yang",
  "dan",
  "dari",
  "untuk",
  "dengan",
  "pada",
  "ini",
  "itu",
  "dalam",
  "akan",
  "atau",
  "juga",
  "oleh",
  "atas",
  "telah",
  "agar",
  "bagi",
  "tidak",
  "bisa",
  "ada",
  "saat",
  "usai",
  "kata",
  "soal",
  "masih",
  "sudah",
  "lebih",
  "harus",
  "karena",
  "belum",
  "setelah",
  "hingga",
  "antara",
  "para",
  "saja",
  "pun",
  "tak",
  "jadi",
  "namun",
  "tetapi",
  "sementara",
  "kembali",
  "terkait",
  "sebut",
  "minta",
]);

export function parseMaxArticlesPerTopic(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_MAX_ARTICLES_PER_TOPIC;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(
      `Invalid INGEST_MAX_ARTICLES_PER_TOPIC environment variable: ${raw}`,
    );
  }

  return parsed;
}

export const topicClassificationResponseSchema = z.object({
  classifications: z.array(
    z.object({
      articleId: z.string().trim().min(1),
      topicSlug: z.enum(CANONICAL_TOPIC_SLUGS),
    }),
  ),
});

export const perspectiveComparisonItemSchema = z.object({
  sourceName: z.string().trim().min(1),
  angle: z.string().trim().min(1),
});

export const synthesizedStorySchema = z.object({
  title: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  keyPoints: z.array(z.string().trim().min(1)).min(1),
  perspectiveComparison: z.array(perspectiveComparisonItemSchema),
  sourceArticleIds: z.array(z.string().trim().min(1)).min(1),
});

export const topicSynthesisResponseSchema = z.object({
  stories: z.array(synthesizedStorySchema),
});

export interface SynthesizeDigestStoriesDeps {
  prisma: PrismaClient;
  logger: Logger;
  storySynthesizer: StorySynthesizer;
  digestId: string;
  runNow: Date;
  articles: readonly PersistedIngestArticle[];
  config?: IngestConfig;
}

export interface SynthesizeDigestStoriesResult {
  storyCount: number;
}

interface ValidatedStoryOutput {
  title: string;
  summary: string;
  keyPoints: string[];
  perspectiveComparison: Array<{ sourceName: string; angle: string }>;
  uniqueSourceArticleIds: string[];
}

function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  const safeSize = Math.max(1, chunkSize);
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

function tokenizeTitle(title: string): Set<string> {
  const tokens = new Set<string>();
  const parts = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ");
  for (const part of parts) {
    if (part.length >= 3 && !INDONESIAN_STOPWORDS.has(part)) {
      tokens.add(part);
    }
  }
  return tokens;
}

function hasTitleTokenOverlap(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): boolean {
  if (a.size === 0 || b.size === 0) {
    return false;
  }
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) {
      shared += 1;
    }
  }
  if (shared >= 2) {
    return true;
  }
  const unionSize = a.size + b.size - shared;
  return unionSize > 0 && shared / unionSize >= 0.25;
}

interface ScoredArticle {
  article: PersistedIngestArticle;
  score: number;
}

function compareScoredArticles(a: ScoredArticle, b: ScoredArticle): number {
  if (b.score !== a.score) {
    return b.score - a.score;
  }
  const pubDiff =
    b.article.publishedAt.getTime() - a.article.publishedAt.getTime();
  if (pubDiff !== 0) {
    return pubDiff;
  }
  return a.article.id.localeCompare(b.article.id);
}

/**
 * Selects up to `maxCount` articles for a Topic without extra LLM calls.
 * When a Topic overflows the cap, prioritizes cross-publisher title-token
 * overlap, full-text extractions, and 24-hour recency, then picks round-robin
 * across publishers so cross-source perspective comparison is preserved.
 */
export function selectArticlesForTopic(
  articles: readonly PersistedIngestArticle[],
  maxCount: number,
  runNow: Date,
): PersistedIngestArticle[] {
  const limit = Math.max(1, maxCount);
  if (articles.length <= limit) {
    return [...articles].sort(
      (a, b) =>
        b.publishedAt.getTime() - a.publishedAt.getTime() ||
        a.id.localeCompare(b.id),
    );
  }

  const tokenSets = articles.map((article) => tokenizeTitle(article.title));
  const scored: ScoredArticle[] = articles.map((article, idx) => {
    const tokens = tokenSets[idx] ?? new Set<string>();
    const matchedPublishers = new Set<string>();

    for (let j = 0; j < articles.length; j += 1) {
      const other = articles[j];
      if (other.sourceName === article.sourceName) {
        continue;
      }
      const otherTokens = tokenSets[j] ?? new Set<string>();
      if (hasTitleTokenOverlap(tokens, otherTokens)) {
        matchedPublishers.add(other.sourceName);
      }
    }

    const ageMs = Math.max(0, runNow.getTime() - article.publishedAt.getTime());
    const recency = Math.max(0, 1 - ageMs / FRESHNESS_WINDOW_MS) * 2;
    const completeness = article.isExcerptOnly ? 0 : 3;
    const score = matchedPublishers.size * 10 + completeness + recency;

    return { article, score };
  });

  const byPublisher = new Map<string, ScoredArticle[]>();
  for (const item of scored) {
    const list = byPublisher.get(item.article.sourceName);
    if (list) {
      list.push(item);
    } else {
      byPublisher.set(item.article.sourceName, [item]);
    }
  }

  for (const list of byPublisher.values()) {
    list.sort(compareScoredArticles);
  }

  const publisherQueues = Array.from(byPublisher.entries())
    .sort((a, b) => {
      const topA = a[1].at(0);
      const topB = b[1].at(0);
      if (topA && topB) {
        const cmp = compareScoredArticles(topA, topB);
        if (cmp !== 0) {
          return cmp;
        }
      }
      return a[0].localeCompare(b[0]);
    })
    .map(([, list]) => list);

  const selected: ScoredArticle[] = [];
  let passIndex = 0;
  while (selected.length < limit) {
    let addedInPass = false;
    for (const queue of publisherQueues) {
      const candidate = queue.at(passIndex);
      if (candidate) {
        selected.push(candidate);
        addedInPass = true;
        if (selected.length === limit) {
          break;
        }
      }
    }
    if (!addedInPass) {
      break;
    }
    passIndex += 1;
  }

  selected.sort(compareScoredArticles);
  return selected.map((item) => item.article);
}

function toSynthesisInput(
  article: PersistedIngestArticle,
  maxPromptChars: number,
): SynthesisArticleInput {
  return {
    id: article.id,
    sourceName: article.sourceName,
    title: article.title,
    extractedText:
      article.extractedText !== null
        ? article.extractedText.slice(0, maxPromptChars)
        : null,
    publishedAt: article.publishedAt,
  };
}

async function classifyGeneralArticles(
  generalArticles: readonly PersistedIngestArticle[],
  deps: Pick<SynthesizeDigestStoriesDeps, "storySynthesizer" | "logger">,
  options: {
    llmTimeoutMs: number;
    maxArticlesPerTopic: number;
    maxArticlePromptChars: number;
  },
): Promise<Map<string, CanonicalTopicSlug>> {
  const classifiedMap = new Map<string, CanonicalTopicSlug>();
  if (generalArticles.length === 0) {
    return classifiedMap;
  }

  const cap = Math.max(1, options.maxArticlesPerTopic);
  const sortedGeneral = [...generalArticles].sort(
    (a, b) =>
      b.publishedAt.getTime() - a.publishedAt.getTime() ||
      a.id.localeCompare(b.id),
  );
  const cappedGeneral = sortedGeneral.slice(0, cap);

  if (generalArticles.length > cappedGeneral.length) {
    deps.logger.info("Capped uncategorized articles for topic classification", {
      totalArticles: generalArticles.length,
      selectedArticles: cappedGeneral.length,
      droppedArticles: generalArticles.length - cappedGeneral.length,
    });
  }

  const chunks = chunkArray(cappedGeneral, DEFAULT_SYNTHESIS_CHUNK_SIZE);
  for (const chunk of chunks) {
    const allowedIds = new Set(chunk.map((a) => a.id));
    const inputs = chunk.map((a) =>
      toSynthesisInput(a, options.maxArticlePromptChars),
    );

    try {
      const raw = await withTimeout(
        (signal) => deps.storySynthesizer.classifyTopics(inputs, { signal }),
        options.llmTimeoutMs,
        "LLM classifyTopics",
      );
      const parsedJson: unknown = JSON.parse(raw);
      const validated = topicClassificationResponseSchema.safeParse(parsedJson);
      if (!validated.success) {
        deps.logger.error("General article topic classification failed", {
          reason: validated.error.message,
          articleCount: chunk.length,
        });
        continue;
      }

      for (const item of validated.data.classifications) {
        if (
          allowedIds.has(item.articleId) &&
          !classifiedMap.has(item.articleId)
        ) {
          classifiedMap.set(item.articleId, item.topicSlug);
        }
      }
    } catch (err: unknown) {
      deps.logger.error("General article topic classification failed", {
        reason: formatErrorReason(err),
        articleCount: chunk.length,
      });
    }
  }

  return classifiedMap;
}

function validateSynthesisStories(
  raw: string,
  allowedIds: ReadonlySet<string>,
):
  | { ok: true; stories: ValidatedStoryOutput[] }
  | { ok: false; reason: string } {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (err: unknown) {
    return {
      ok: false,
      reason: `Malformed JSON from LLM: ${formatErrorReason(err)}`,
    };
  }

  const zodResult = topicSynthesisResponseSchema.safeParse(parsedJson);
  if (!zodResult.success) {
    return {
      ok: false,
      reason: `Zod validation failed: ${zodResult.error.message}`,
    };
  }

  const claimedIds = new Set<string>();
  const validatedStories: ValidatedStoryOutput[] = [];

  for (const story of zodResult.data.stories) {
    const uniqueSourceArticleIds = Array.from(new Set(story.sourceArticleIds));
    for (const articleId of uniqueSourceArticleIds) {
      if (!allowedIds.has(articleId)) {
        return {
          ok: false,
          reason: `Hallucinated or out-of-batch sourceArticleId: ${articleId}`,
        };
      }
      if (claimedIds.has(articleId)) {
        return {
          ok: false,
          reason: `Duplicate sourceArticleId across stories: ${articleId}`,
        };
      }
    }

    for (const articleId of uniqueSourceArticleIds) {
      claimedIds.add(articleId);
    }

    validatedStories.push({
      title: story.title,
      summary: story.summary,
      keyPoints: story.keyPoints,
      perspectiveComparison: story.perspectiveComparison,
      uniqueSourceArticleIds,
    });
  }

  return { ok: true, stories: validatedStories };
}

async function processTopicChunk(
  topicSlug: CanonicalTopicSlug,
  topicId: string,
  chunk: readonly PersistedIngestArticle[],
  deps: Pick<
    SynthesizeDigestStoriesDeps,
    "prisma" | "logger" | "storySynthesizer" | "digestId" | "runNow"
  >,
  options: {
    llmTimeoutMs: number;
    maxArticlePromptChars: number;
  },
): Promise<number> {
  const inputs = chunk.map((a) =>
    toSynthesisInput(a, options.maxArticlePromptChars),
  );
  const allowedIds = new Set(chunk.map((a) => a.id));

  let validation: ReturnType<typeof validateSynthesisStories>;
  try {
    const raw = await withTimeout(
      (signal) =>
        deps.storySynthesizer.synthesizeTopic(topicSlug, inputs, { signal }),
      options.llmTimeoutMs,
      `LLM synthesizeTopic (${topicSlug})`,
    );
    validation = validateSynthesisStories(raw, allowedIds);
  } catch (err: unknown) {
    validation = { ok: false, reason: formatErrorReason(err) };
  }

  if (!validation.ok) {
    deps.logger.error("Topic synthesis failed", {
      topicSlug,
      reason: validation.reason,
      articleCount: chunk.length,
    });
    return 0;
  }

  if (validation.stories.length === 0) {
    return 0;
  }

  return deps.prisma.$transaction(async (tx) => {
    let createdCount = 0;

    for (const storyInput of validation.stories) {
      const createdStory = await tx.story.create({
        data: {
          digestId: deps.digestId,
          topicId,
          title: storyInput.title,
          summary: storyInput.summary,
          keyPoints: storyInput.keyPoints,
          perspectiveComparison: storyInput.perspectiveComparison,
          sourceCount: storyInput.uniqueSourceArticleIds.length,
          createdAt: deps.runNow,
          updatedAt: deps.runNow,
        },
        select: { id: true },
      });

      const linked = await tx.sourceArticle.updateMany({
        where: {
          id: { in: storyInput.uniqueSourceArticleIds },
          digestId: deps.digestId,
          storyId: null,
        },
        data: { storyId: createdStory.id },
      });

      if (linked.count === 0) {
        await tx.story.delete({ where: { id: createdStory.id } });
        continue;
      }

      if (linked.count !== storyInput.uniqueSourceArticleIds.length) {
        await tx.story.update({
          where: { id: createdStory.id },
          data: { sourceCount: linked.count },
        });
      }

      createdCount += 1;
    }

    return createdCount;
  });
}

export async function synthesizeDigestStories(
  deps: SynthesizeDigestStoriesDeps,
): Promise<SynthesizeDigestStoriesResult> {
  if (deps.articles.length === 0) {
    return { storyCount: 0 };
  }

  const llmTimeoutMs = deps.config?.llmTimeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
  const maxArticlesPerTopic =
    deps.config?.maxArticlesPerTopic ?? DEFAULT_MAX_ARTICLES_PER_TOPIC;
  const maxArticlePromptChars =
    deps.config?.maxArticlePromptChars ?? DEFAULT_MAX_ARTICLE_PROMPT_CHARS;
  const synthesisConcurrency =
    deps.config?.synthesisConcurrency ?? DEFAULT_SYNTHESIS_CONCURRENCY;

  const generalArticles = deps.articles.filter((a) => a.topicSlug === null);
  const classifiedGeneral = await classifyGeneralArticles(
    generalArticles,
    {
      storySynthesizer: deps.storySynthesizer,
      logger: deps.logger,
    },
    {
      llmTimeoutMs,
      maxArticlesPerTopic,
      maxArticlePromptChars,
    },
  );

  const groupedByTopic = new Map<
    CanonicalTopicSlug,
    PersistedIngestArticle[]
  >();
  for (const slug of CANONICAL_TOPIC_SLUGS) {
    groupedByTopic.set(slug, []);
  }

  for (const article of deps.articles) {
    const resolvedSlug =
      article.topicSlug ?? classifiedGeneral.get(article.id) ?? null;
    if (resolvedSlug !== null) {
      groupedByTopic.get(resolvedSlug)?.push(article);
    }
  }

  const topicRows = await deps.prisma.topic.findMany({
    where: { isCustom: false },
    select: { id: true, slug: true },
  });
  const topicIdBySlug = new Map(topicRows.map((t) => [t.slug, t.id]));

  const batches: Array<{
    topicSlug: CanonicalTopicSlug;
    topicId: string;
    chunk: PersistedIngestArticle[];
  }> = [];

  for (const slug of CANONICAL_TOPIC_SLUGS) {
    const topicArticles = groupedByTopic.get(slug) ?? [];
    if (topicArticles.length === 0) {
      continue;
    }
    const topicId = topicIdBySlug.get(slug);
    if (!topicId) {
      deps.logger.error("Canonical topic missing in database", {
        topicSlug: slug,
      });
      continue;
    }

    const selected = selectArticlesForTopic(
      topicArticles,
      maxArticlesPerTopic,
      deps.runNow,
    );
    if (topicArticles.length > selected.length) {
      deps.logger.info("Capped Topic articles for synthesis", {
        topicSlug: slug,
        totalArticles: topicArticles.length,
        selectedArticles: selected.length,
        droppedArticles: topicArticles.length - selected.length,
      });
    }
    for (const chunk of chunkArray(selected, DEFAULT_SYNTHESIS_CHUNK_SIZE)) {
      batches.push({ topicSlug: slug, topicId, chunk });
    }
  }

  const batchCounts = await mapWithConcurrency(
    batches,
    synthesisConcurrency,
    (batch) =>
      processTopicChunk(
        batch.topicSlug,
        batch.topicId,
        batch.chunk,
        {
          prisma: deps.prisma,
          logger: deps.logger,
          storySynthesizer: deps.storySynthesizer,
          digestId: deps.digestId,
          runNow: deps.runNow,
        },
        {
          llmTimeoutMs,
          maxArticlePromptChars,
        },
      ),
  );

  const createdStoryCount = batchCounts.reduce((sum, count) => sum + count, 0);

  if (createdStoryCount > 0) {
    await deps.prisma.digest.update({
      where: { id: deps.digestId },
      data: { updatedAt: deps.runNow },
    });
  }

  return { storyCount: createdStoryCount };
}
