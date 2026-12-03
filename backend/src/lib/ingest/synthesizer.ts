import { z } from "zod";
import {
  CANONICAL_TOPIC_SLUGS,
  type CanonicalTopicSlug,
} from "../../db/seedTopics.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";
import {
  mapWithConcurrency,
  withTimeout,
  type IngestConfig,
  type PersistedIngestArticle,
} from "./collector.js";
import type {
  StorySynthesizer,
  SynthesisArticleInput,
} from "./gemini.js";

export const DEFAULT_GEMINI_TIMEOUT_MS = 60_000;
export const DEFAULT_MAX_ARTICLES_PER_TOPIC = 25;
export const DEFAULT_MAX_ARTICLE_PROMPT_CHARS = 2_000;
export const DEFAULT_SYNTHESIS_CONCURRENCY = 3;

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

function formatErrorReason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function classifyGeneralArticles(
  generalArticles: readonly PersistedIngestArticle[],
  deps: Pick<SynthesizeDigestStoriesDeps, "storySynthesizer" | "logger">,
  options: {
    geminiTimeoutMs: number;
    maxArticlesPerTopic: number;
    maxArticlePromptChars: number;
  },
): Promise<Map<string, CanonicalTopicSlug>> {
  const classifiedMap = new Map<string, CanonicalTopicSlug>();
  if (generalArticles.length === 0) {
    return classifiedMap;
  }

  const chunks = chunkArray(generalArticles, options.maxArticlesPerTopic);
  for (const chunk of chunks) {
    const allowedIds = new Set(chunk.map((a) => a.id));
    const inputs = chunk.map((a) =>
      toSynthesisInput(a, options.maxArticlePromptChars),
    );

    try {
      const raw = await withTimeout(
        (signal) => deps.storySynthesizer.classifyTopics(inputs, { signal }),
        options.geminiTimeoutMs,
        "Gemini classifyTopics",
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
        if (allowedIds.has(item.articleId) && !classifiedMap.has(item.articleId)) {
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
      reason: `Malformed JSON from Gemini: ${formatErrorReason(err)}`,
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
    geminiTimeoutMs: number;
    maxArticlePromptChars: number;
  },
): Promise<number> {
  const inputs = chunk.map((a) =>
    toSynthesisInput(a, options.maxArticlePromptChars),
  );
  const allowedIds = new Set(chunk.map((a) => a.id));

  let raw: string;
  try {
    raw = await withTimeout(
      (signal) =>
        deps.storySynthesizer.synthesizeTopic(topicSlug, inputs, { signal }),
      options.geminiTimeoutMs,
      `Gemini synthesizeTopic (${topicSlug})`,
    );
  } catch (err: unknown) {
    deps.logger.error("Topic synthesis failed", {
      topicSlug,
      reason: formatErrorReason(err),
      articleCount: chunk.length,
    });
    return 0;
  }

  const validation = validateSynthesisStories(raw, allowedIds);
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

  const geminiTimeoutMs =
    deps.config?.geminiTimeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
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
      geminiTimeoutMs,
      maxArticlesPerTopic,
      maxArticlePromptChars,
    },
  );

  const groupedByTopic = new Map<CanonicalTopicSlug, PersistedIngestArticle[]>();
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

    const sorted = [...topicArticles].sort(
      (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime(),
    );
    for (const chunk of chunkArray(sorted, maxArticlesPerTopic)) {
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
          geminiTimeoutMs,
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
