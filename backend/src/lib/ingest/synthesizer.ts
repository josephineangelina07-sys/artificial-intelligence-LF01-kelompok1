import { z } from "zod";
import {
  CANONICAL_TOPIC_SLUGS,
  type CanonicalTopicSlug,
} from "../../db/seedTopics.js";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";
import { formatErrorReason } from "../errors.js";
import {
  isPrismaUniqueViolation,
  mapWithConcurrency,
  withTimeout,
  type IngestConfig,
  type PersistedIngestArticle,
} from "./collector.js";
import type {
  ExistingStoryInput,
  StoryBrief,
  StorylineCandidateInput,
  StorySynthesizer,
  SynthesisArticleInput,
} from "./openrouter.js";
import { getPreviousWibDateStrings } from "../wib.js";
import { storyDateOf } from "../storyCard.js";

// Sized with a per-Topic cap as a cost guardrail. The timeout leaves room for
// openai SDK's retry-after waits on transient 429/5xx responses.
/**
 * Topic label for synthesis logs: a canonical slug, `custom` for a Custom
 * Digest or `subject` for a Subject, whose subject text is never logged.
 */
export type SynthesisLogTopic = CanonicalTopicSlug | "custom" | "subject";

/** What validating synthesized Stories needs to know about an input article. */
export interface SynthesisSourceRef {
  sourceName: string;
}

export const DEFAULT_LLM_TIMEOUT_MS = 120_000;
export const DEFAULT_MAX_ARTICLES_PER_TOPIC = 20;
export const DEFAULT_MAX_GENERAL_ARTICLES = 60;
export const DEFAULT_SYNTHESIS_CHUNK_SIZE = 20;
export const DEFAULT_MAX_ARTICLE_PROMPT_CHARS = 1_500;
export const MAX_STORY_KEY_POINTS = 5;
export const MAX_BRIEF_HIGHLIGHTS = 4;
export const MAX_BRIEF_SUGGESTED_QUESTIONS = 3;
export const DEFAULT_SYNTHESIS_CONCURRENCY = 3;
export const DEFAULT_STORYLINE_LOOKBACK_DAYS = 2;
export const DEFAULT_MAX_STORYLINE_CANDIDATES = 10;
export const DEFAULT_MAX_CANDIDATE_SUMMARY_CHARS = 200;
export const MAX_EXISTING_SAME_DAY_STORIES = 20;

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

function parsePositiveIntEnv(
  raw: string | undefined,
  defaultValue: number,
  envName: string,
): number {
  if (raw === undefined || raw.trim() === "") {
    return defaultValue;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid ${envName} environment variable: ${raw}`);
  }

  return parsed;
}

export function parseMaxArticlesPerTopic(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_MAX_ARTICLES_PER_TOPIC,
    "INGEST_MAX_ARTICLES_PER_TOPIC",
  );
}

export function parseMaxGeneralArticles(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_MAX_GENERAL_ARTICLES,
    "INGEST_MAX_GENERAL_ARTICLES",
  );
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

export const storyBriefHighlightSchema = z.object({
  heading: z.string().trim().min(1),
  body: z.string().trim().min(1),
});

export const storyBriefSchema = z.object({
  highlights: z.array(storyBriefHighlightSchema).min(1),
  whyItMatters: z.string().trim().nullable().optional().default(null),
  suggestedQuestions: z.array(z.string().trim().min(1)).optional().default([]),
});

export type { StoryBrief };

export const synthesizedStorySchema = z
  .object({
    title: z.string().trim().min(1),
    summary: z.string().trim().min(1),
    brief: storyBriefSchema.nullable().optional().default(null),
    keyPoints: z.array(z.string().trim().min(1)).optional(),
    perspectiveComparison: z.array(perspectiveComparisonItemSchema),
    sourceArticleIds: z.array(z.string().trim().min(1)).min(1),
    continuesStoryId: z.string().trim().nullable().optional().default(null),
    whatsNew: z.string().trim().nullable().optional().default(null),
    mergeIntoStoryId: z.string().trim().nullable().optional().default(null),
  })
  .refine(
    (story) =>
      (story.brief !== null && story.brief.highlights.length > 0) ||
      (Array.isArray(story.keyPoints) && story.keyPoints.length > 0),
    {
      message: "Story must include either brief.highlights or keyPoints",
    },
  );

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
  force?: boolean;
  config?: IngestConfig;
}

export interface SynthesizeDigestStoriesResult {
  storyCount: number;
}

interface ValidatedStoryOutput {
  title: string;
  summary: string;
  brief: StoryBrief | null;
  keyPoints: string[];
  perspectiveComparison: Array<{ sourceName: string; angle: string }>;
  uniqueSourceArticleIds: string[];
  previousStoryId: string | null;
  whatsNew: string | null;
  mergeIntoStoryId: string | null;
}

export function normalizeStoryBrief(
  raw: z.infer<typeof storyBriefSchema>,
  logger?: Logger,
  topicSlug?: SynthesisLogTopic,
): StoryBrief {
  let highlights = raw.highlights.map((item) => ({
    heading: item.heading.replace(/:+$/, "").trim() || item.heading,
    body: item.body,
  }));
  if (highlights.length > MAX_BRIEF_HIGHLIGHTS) {
    logger?.warn("Truncating excess brief highlights on synthesized Story", {
      topicSlug,
      originalCount: highlights.length,
      maxHighlights: MAX_BRIEF_HIGHLIGHTS,
    });
    highlights = highlights.slice(0, MAX_BRIEF_HIGHLIGHTS);
  }

  const whyItMatters =
    raw.whyItMatters && raw.whyItMatters.length > 0 ? raw.whyItMatters : null;

  const seenQuestions = new Set<string>();
  const suggestedQuestions: string[] = [];
  for (const question of raw.suggestedQuestions) {
    const key = question.toLowerCase();
    if (!seenQuestions.has(key)) {
      seenQuestions.add(key);
      suggestedQuestions.push(question);
      if (suggestedQuestions.length >= MAX_BRIEF_SUGGESTED_QUESTIONS) {
        break;
      }
    }
  }

  return {
    highlights,
    whyItMatters,
    suggestedQuestions,
  };
}

export function deriveKeyPointsFromBrief(brief: StoryBrief): string[] {
  return brief.highlights
    .slice(0, MAX_STORY_KEY_POINTS)
    .map((item) => `${item.heading}: ${item.body}`);
}

export function parseStoredStoryBrief(value: unknown): StoryBrief | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = storyBriefSchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }
  return normalizeStoryBrief(parsed.data);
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
    maxGeneralArticles: number;
    maxArticlePromptChars: number;
  },
): Promise<Map<string, CanonicalTopicSlug>> {
  const classifiedMap = new Map<string, CanonicalTopicSlug>();
  if (generalArticles.length === 0) {
    return classifiedMap;
  }

  const cap = Math.max(1, options.maxGeneralArticles);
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

interface StoryValidationContext {
  chunkArticlesById: ReadonlyMap<string, SynthesisSourceRef>;
  allowedCandidateIds: ReadonlySet<string>;
  existingStoriesById: ReadonlyMap<string, ExistingStoryInput>;
  claimedIds: Set<string>;
  claimedCandidateIds: Set<string>;
  claimedMergeIds: Set<string>;
  logger: Logger;
  topicSlug: SynthesisLogTopic;
}

function normalizePublisherName(name: string): string {
  return name.trim().toLowerCase();
}

function collectPublisherNames(names: Iterable<string>): Set<string> {
  const normalized = new Set<string>();
  for (const name of names) {
    normalized.add(normalizePublisherName(name));
  }
  return normalized;
}

function filterPerspectiveComparison(
  entries: ReadonlyArray<{ sourceName: string; angle: string }>,
  allowedPublishers: ReadonlySet<string>,
  logger: Logger,
  topicSlug: SynthesisLogTopic,
): Array<{ sourceName: string; angle: string }> {
  const kept: Array<{ sourceName: string; angle: string }> = [];
  const droppedPublishers: string[] = [];
  for (const entry of entries) {
    if (allowedPublishers.has(normalizePublisherName(entry.sourceName))) {
      kept.push(entry);
    } else {
      droppedPublishers.push(entry.sourceName);
    }
  }
  if (droppedPublishers.length > 0) {
    logger.warn(
      "Dropping perspectiveComparison entries for unlinked publishers",
      { topicSlug, droppedPublishers },
    );
  }
  return kept;
}

function resolveMergeTarget(
  mergeIntoStoryId: string | null,
  ctx: Pick<
    StoryValidationContext,
    "existingStoriesById" | "claimedMergeIds" | "logger" | "topicSlug"
  >,
): string | null {
  if (mergeIntoStoryId === null || mergeIntoStoryId.length === 0) {
    return null;
  }
  if (!ctx.existingStoriesById.has(mergeIntoStoryId)) {
    ctx.logger.warn("Unknown mergeIntoStoryId; creating a new Story instead", {
      topicSlug: ctx.topicSlug,
      mergeIntoStoryId,
    });
    return null;
  }
  if (ctx.claimedMergeIds.has(mergeIntoStoryId)) {
    ctx.logger.warn(
      "Duplicate mergeIntoStoryId claimed in same chunk; creating a new Story instead",
      { topicSlug: ctx.topicSlug, mergeIntoStoryId },
    );
    return null;
  }
  ctx.claimedMergeIds.add(mergeIntoStoryId);
  return mergeIntoStoryId;
}

function resolveStorylineLink(
  continuesStoryId: string | null,
  whatsNewInput: string | null,
  ctx: Pick<
    StoryValidationContext,
    "allowedCandidateIds" | "claimedCandidateIds" | "logger" | "topicSlug"
  >,
): { previousStoryId: string | null; whatsNew: string | null } {
  const rawContinuesId =
    continuesStoryId && continuesStoryId.length > 0 ? continuesStoryId : null;
  const rawWhatsNew =
    whatsNewInput && whatsNewInput.length > 0 ? whatsNewInput : null;

  if (rawContinuesId === null) {
    if (rawWhatsNew !== null) {
      ctx.logger.warn("Dropping whatsNew without a storyline link", {
        topicSlug: ctx.topicSlug,
      });
    }
    return { previousStoryId: null, whatsNew: null };
  }

  if (!ctx.allowedCandidateIds.has(rawContinuesId)) {
    ctx.logger.warn("Dropping invalid storyline link: candidate not in batch", {
      topicSlug: ctx.topicSlug,
      continuesStoryId: rawContinuesId,
    });
    return { previousStoryId: null, whatsNew: null };
  }

  if (ctx.claimedCandidateIds.has(rawContinuesId)) {
    ctx.logger.warn("Dropping duplicate storyline link claimed in same batch", {
      topicSlug: ctx.topicSlug,
      continuesStoryId: rawContinuesId,
    });
    return { previousStoryId: null, whatsNew: null };
  }

  ctx.claimedCandidateIds.add(rawContinuesId);
  if (rawWhatsNew === null) {
    ctx.logger.warn("Storyline link has empty whatsNew", {
      topicSlug: ctx.topicSlug,
      continuesStoryId: rawContinuesId,
    });
  }
  return { previousStoryId: rawContinuesId, whatsNew: rawWhatsNew };
}

function sanitizeSynthesizedStory(
  story: z.infer<typeof synthesizedStorySchema>,
  ctx: StoryValidationContext,
): ValidatedStoryOutput | null {
  const dedupedIds = Array.from(new Set(story.sourceArticleIds));
  const validSourceArticleIds: string[] = [];
  const unknownIds: string[] = [];
  const duplicateIds: string[] = [];

  for (const articleId of dedupedIds) {
    if (!ctx.chunkArticlesById.has(articleId)) {
      unknownIds.push(articleId);
    } else if (ctx.claimedIds.has(articleId)) {
      duplicateIds.push(articleId);
    } else {
      validSourceArticleIds.push(articleId);
    }
  }

  if (unknownIds.length > 0) {
    ctx.logger.warn(
      "Stripping unknown sourceArticleIds from synthesized Story",
      {
        topicSlug: ctx.topicSlug,
        unknownIds,
      },
    );
  }
  if (duplicateIds.length > 0) {
    ctx.logger.warn(
      "Stripping already-claimed sourceArticleIds from synthesized Story",
      {
        topicSlug: ctx.topicSlug,
        duplicateIds,
      },
    );
  }

  if (validSourceArticleIds.length === 0) {
    ctx.logger.warn(
      "Dropping synthesized Story with no valid sourceArticleIds",
      {
        topicSlug: ctx.topicSlug,
      },
    );
    return null;
  }

  for (const articleId of validSourceArticleIds) {
    ctx.claimedIds.add(articleId);
  }

  let brief: StoryBrief | null = null;
  let keyPoints: string[];

  if (story.brief !== null) {
    brief = normalizeStoryBrief(story.brief, ctx.logger, ctx.topicSlug);
    if (story.keyPoints && story.keyPoints.length > 0) {
      keyPoints = story.keyPoints;
      if (keyPoints.length > MAX_STORY_KEY_POINTS) {
        ctx.logger.warn("Truncating excess keyPoints on synthesized Story", {
          topicSlug: ctx.topicSlug,
          originalCount: keyPoints.length,
          maxKeyPoints: MAX_STORY_KEY_POINTS,
        });
        keyPoints = keyPoints.slice(0, MAX_STORY_KEY_POINTS);
      }
    } else {
      keyPoints = deriveKeyPointsFromBrief(brief);
    }
  } else {
    keyPoints = story.keyPoints ?? [];
    if (keyPoints.length > MAX_STORY_KEY_POINTS) {
      ctx.logger.warn("Truncating excess keyPoints on synthesized Story", {
        topicSlug: ctx.topicSlug,
        originalCount: keyPoints.length,
        maxKeyPoints: MAX_STORY_KEY_POINTS,
      });
      keyPoints = keyPoints.slice(0, MAX_STORY_KEY_POINTS);
    }
  }

  const mergeIntoStoryId = resolveMergeTarget(story.mergeIntoStoryId, ctx);

  const allowedPublishers = collectPublisherNames(
    publisherNamesOf(validSourceArticleIds, ctx.chunkArticlesById),
  );
  if (mergeIntoStoryId !== null) {
    for (const name of ctx.existingStoriesById.get(mergeIntoStoryId)
      ?.sourceNames ?? []) {
      allowedPublishers.add(normalizePublisherName(name));
    }
  }

  const perspectiveComparison = filterPerspectiveComparison(
    story.perspectiveComparison,
    allowedPublishers,
    ctx.logger,
    ctx.topicSlug,
  );

  let previousStoryId: string | null = null;
  let whatsNew: string | null = null;
  if (mergeIntoStoryId !== null) {
    if (story.continuesStoryId || story.whatsNew) {
      ctx.logger.warn(
        "Ignoring continuesStoryId/whatsNew because mergeIntoStoryId takes precedence",
        { topicSlug: ctx.topicSlug, mergeIntoStoryId },
      );
    }
  } else {
    ({ previousStoryId, whatsNew } = resolveStorylineLink(
      story.continuesStoryId,
      story.whatsNew,
      ctx,
    ));
  }

  return {
    title: story.title,
    summary: story.summary,
    brief,
    keyPoints,
    perspectiveComparison,
    uniqueSourceArticleIds: validSourceArticleIds,
    previousStoryId,
    whatsNew,
    mergeIntoStoryId,
  };
}

export function validateSynthesisStories(
  raw: string,
  chunkArticlesById: ReadonlyMap<string, SynthesisSourceRef>,
  allowedCandidateIds: ReadonlySet<string>,
  existingStoriesById: ReadonlyMap<string, ExistingStoryInput>,
  logger: Logger,
  topicSlug: SynthesisLogTopic,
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

  const ctx: StoryValidationContext = {
    chunkArticlesById,
    allowedCandidateIds,
    existingStoriesById,
    claimedIds: new Set<string>(),
    claimedCandidateIds: new Set<string>(),
    claimedMergeIds: new Set<string>(),
    logger,
    topicSlug,
  };
  const validatedStories: ValidatedStoryOutput[] = [];

  for (const story of zodResult.data.stories) {
    const sanitized = sanitizeSynthesizedStory(story, ctx);
    if (sanitized !== null) {
      validatedStories.push(sanitized);
    }
  }

  return { ok: true, stories: validatedStories };
}

async function loadStorylineCandidates(
  prisma: PrismaClient,
  options: {
    topicId: string;
    currentDigestId: string;
    runNow: Date;
    lookbackDays: number;
    maxCandidates: number;
    maxSummaryChars: number;
  },
): Promise<StorylineCandidateInput[]> {
  const lookbackDates = getPreviousWibDateStrings(
    options.runNow,
    options.lookbackDays,
  );
  if (lookbackDates.length === 0 || options.maxCandidates <= 0) {
    return [];
  }

  const rows = await prisma.story.findMany({
    where: {
      topicId: options.topicId,
      digestId: { not: options.currentDigestId },
      digest: { digestDate: { in: lookbackDates } },
      nextStory: { is: null },
    },
    orderBy: [
      { digest: { digestDate: "desc" } },
      { updatedAt: "desc" },
      { id: "asc" },
    ],
    take: options.maxCandidates,
    select: {
      id: true,
      title: true,
      summary: true,
      digest: { select: { digestDate: true } },
    },
  });

  const summaryLimit = Math.max(0, options.maxSummaryChars);
  return rows.map((row) => ({
    id: row.id,
    digestDate: storyDateOf(row),
    title: row.title,
    summary: row.summary.slice(0, summaryLimit),
  }));
}

type PrismaTx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

const storedKeyPointsSchema = z.array(z.string());
const storedPerspectivesSchema = z.array(perspectiveComparisonItemSchema);

async function loadExistingSameDayStories(
  prisma: PrismaClient,
  options: { digestId: string; topicId: string },
): Promise<ExistingStoryInput[]> {
  const rows = await prisma.story.findMany({
    where: { digestId: options.digestId, topicId: options.topicId },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: MAX_EXISTING_SAME_DAY_STORIES,
    select: {
      id: true,
      title: true,
      summary: true,
      keyPoints: true,
      brief: true,
      perspectiveComparison: true,
      sourceArticles: { select: { sourceName: true } },
    },
  });

  return rows.map((row) => {
    const brief = parseStoredStoryBrief(row.brief);
    return {
      id: row.id,
      title: row.title,
      summary: row.summary,
      keyPoints: storedKeyPointsSchema.catch([]).parse(row.keyPoints),
      ...(brief ? { brief } : {}),
      perspectiveComparison: storedPerspectivesSchema
        .catch([])
        .parse(row.perspectiveComparison),
      sourceNames: Array.from(
        new Set(row.sourceArticles.map((a) => a.sourceName)),
      ).sort(),
    };
  });
}

async function createStoryWithRaceFallback(
  tx: PrismaTx,
  logger: Logger,
  topicSlug: CanonicalTopicSlug,
  storyInput: ValidatedStoryOutput,
  baseData: {
    digestId: string;
    topicId: string;
    title: string;
    summary: string;
    brief: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
    keyPoints: string[];
    perspectiveComparison: Array<{ sourceName: string; angle: string }>;
    sourceCount: number;
    createdAt: Date;
    updatedAt: Date;
  },
): Promise<{ id: string; usedCandidateId: string | null }> {
  if (storyInput.previousStoryId !== null) {
    // Savepoint prevents a P2002 unique-constraint race from aborting the
    // surrounding PostgreSQL transaction (25P02).
    await tx.$executeRaw`SAVEPOINT storyline_link`;
    try {
      const created = await tx.story.create({
        data: {
          ...baseData,
          previousStoryId: storyInput.previousStoryId,
          whatsNew: storyInput.whatsNew,
        },
        select: { id: true },
      });
      await tx.$executeRaw`RELEASE SAVEPOINT storyline_link`;
      return { id: created.id, usedCandidateId: storyInput.previousStoryId };
    } catch (err: unknown) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT storyline_link`;
      await tx.$executeRaw`RELEASE SAVEPOINT storyline_link`;
      if (!isPrismaUniqueViolation(err)) {
        throw err;
      }
      logger.warn(
        "Storyline link lost unique-constraint race; creating Story without link",
        {
          topicSlug,
          continuesStoryId: storyInput.previousStoryId,
        },
      );
    }
  }

  const created = await tx.story.create({
    data: { ...baseData, previousStoryId: null, whatsNew: null },
    select: { id: true },
  });
  return { id: created.id, usedCandidateId: null };
}

function countDistinctPublishersForArticleIds(
  articleIds: readonly string[],
  chunkArticlesById: ReadonlyMap<string, PersistedIngestArticle>,
): number {
  const publishers = new Set<string>();
  for (const articleId of articleIds) {
    const article = chunkArticlesById.get(articleId);
    if (article !== undefined) {
      publishers.add(article.sourceName);
    }
  }
  return publishers.size;
}

async function getDistinctLinkedPublishers(
  tx: PrismaTx,
  storyId: string,
): Promise<string[]> {
  const publishers = await tx.sourceArticle.findMany({
    where: { storyId },
    select: { sourceName: true },
    distinct: ["sourceName"],
  });
  return publishers.map((p) => p.sourceName).sort();
}

async function countDistinctLinkedPublishers(
  tx: PrismaTx,
  storyId: string,
): Promise<number> {
  return (await getDistinctLinkedPublishers(tx, storyId)).length;
}

interface PersistStoryContext {
  logger: Logger;
  digestId: string;
  runNow: Date;
  topicId: string;
  topicSlug: CanonicalTopicSlug;
  chunkArticlesById: ReadonlyMap<string, PersistedIngestArticle>;
}

function publisherNamesOf(
  articleIds: readonly string[],
  chunkArticlesById: ReadonlyMap<string, SynthesisSourceRef>,
): string[] {
  return articleIds.flatMap((id) => {
    const name = chunkArticlesById.get(id)?.sourceName;
    return name ? [name] : [];
  });
}

type MergeOutcome =
  | { kind: "merged"; update: ExistingStoryInput }
  | { kind: "skipped" }
  | { kind: "fallback"; storyInput: ValidatedStoryOutput };

async function mergeIntoExistingStory(
  tx: PrismaTx,
  ctx: PersistStoryContext,
  storyInput: ValidatedStoryOutput,
  mergeIntoStoryId: string,
): Promise<MergeOutcome> {
  const target = await tx.story.findFirst({
    where: {
      id: mergeIntoStoryId,
      digestId: ctx.digestId,
      topicId: ctx.topicId,
    },
    select: { id: true },
  });

  if (!target) {
    ctx.logger.warn(
      "Merge target Story no longer exists; falling back to creating a new Story",
      { topicSlug: ctx.topicSlug, mergeIntoStoryId },
    );
    return {
      kind: "fallback",
      storyInput: {
        ...storyInput,
        perspectiveComparison: filterPerspectiveComparison(
          storyInput.perspectiveComparison,
          collectPublisherNames(
            publisherNamesOf(
              storyInput.uniqueSourceArticleIds,
              ctx.chunkArticlesById,
            ),
          ),
          ctx.logger,
          ctx.topicSlug,
        ),
      },
    };
  }

  const linked = await tx.sourceArticle.updateMany({
    where: {
      id: { in: storyInput.uniqueSourceArticleIds },
      digestId: ctx.digestId,
      storyId: null,
    },
    data: { storyId: target.id },
  });
  if (linked.count === 0) {
    return { kind: "skipped" };
  }

  const linkedPublishers = await getDistinctLinkedPublishers(tx, target.id);
  await tx.story.update({
    where: { id: target.id },
    data: {
      title: storyInput.title,
      summary: storyInput.summary,
      brief: storyInput.brief
        ? (storyInput.brief as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull,
      keyPoints: storyInput.keyPoints,
      perspectiveComparison: storyInput.perspectiveComparison,
      sourceCount: linkedPublishers.length,
      updatedAt: ctx.runNow,
    },
  });

  return {
    kind: "merged",
    update: {
      id: target.id,
      title: storyInput.title,
      summary: storyInput.summary,
      keyPoints: storyInput.keyPoints,
      ...(storyInput.brief ? { brief: storyInput.brief } : {}),
      perspectiveComparison: storyInput.perspectiveComparison,
      sourceNames: linkedPublishers,
    },
  };
}

async function createStoryFromCluster(
  tx: PrismaTx,
  ctx: PersistStoryContext,
  storyInput: ValidatedStoryOutput,
): Promise<{ usedCandidateId: string | null } | null> {
  const initialSourceCount = countDistinctPublishersForArticleIds(
    storyInput.uniqueSourceArticleIds,
    ctx.chunkArticlesById,
  );
  const { id: createdStoryId, usedCandidateId } =
    await createStoryWithRaceFallback(
      tx,
      ctx.logger,
      ctx.topicSlug,
      storyInput,
      {
        digestId: ctx.digestId,
        topicId: ctx.topicId,
        title: storyInput.title,
        summary: storyInput.summary,
        brief: storyInput.brief
          ? (storyInput.brief as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        keyPoints: storyInput.keyPoints,
        perspectiveComparison: storyInput.perspectiveComparison,
        sourceCount: initialSourceCount,
        createdAt: ctx.runNow,
        updatedAt: ctx.runNow,
      },
    );

  const linked = await tx.sourceArticle.updateMany({
    where: {
      id: { in: storyInput.uniqueSourceArticleIds },
      digestId: ctx.digestId,
      storyId: null,
    },
    data: { storyId: createdStoryId },
  });

  if (linked.count === 0) {
    await tx.story.delete({ where: { id: createdStoryId } });
    return null;
  }

  if (linked.count !== storyInput.uniqueSourceArticleIds.length) {
    const actualSourceCount = await countDistinctLinkedPublishers(
      tx,
      createdStoryId,
    );
    if (actualSourceCount !== initialSourceCount) {
      await tx.story.update({
        where: { id: createdStoryId },
        data: { sourceCount: actualSourceCount },
      });
    }
  }

  return { usedCandidateId };
}

async function processTopicChunk(
  topicSlug: CanonicalTopicSlug,
  topicId: string,
  chunk: readonly PersistedIngestArticle[],
  candidates: readonly StorylineCandidateInput[],
  existingStories: readonly ExistingStoryInput[],
  deps: Pick<
    SynthesizeDigestStoriesDeps,
    "prisma" | "logger" | "storySynthesizer" | "digestId" | "runNow"
  >,
  options: {
    llmTimeoutMs: number;
    maxArticlePromptChars: number;
  },
): Promise<{
  persistedCount: number;
  linkedCandidateIds: string[];
  mergedUpdates: ExistingStoryInput[];
}> {
  const inputs = chunk.map((a) =>
    toSynthesisInput(a, options.maxArticlePromptChars),
  );
  const chunkArticlesById = new Map(chunk.map((a) => [a.id, a]));
  const allowedCandidateIds = new Set(candidates.map((c) => c.id));
  const existingStoriesById = new Map(existingStories.map((s) => [s.id, s]));

  let validation: ReturnType<typeof validateSynthesisStories>;
  try {
    const raw = await withTimeout(
      (signal) =>
        deps.storySynthesizer.synthesizeTopic(topicSlug, inputs, {
          signal,
          candidates,
          existingStories,
        }),
      options.llmTimeoutMs,
      `LLM synthesizeTopic (${topicSlug})`,
    );
    validation = validateSynthesisStories(
      raw,
      chunkArticlesById,
      allowedCandidateIds,
      existingStoriesById,
      deps.logger,
      topicSlug,
    );
  } catch (err: unknown) {
    validation = { ok: false, reason: formatErrorReason(err) };
  }

  if (!validation.ok) {
    deps.logger.error("Topic synthesis failed", {
      topicSlug,
      reason: validation.reason,
      articleCount: chunk.length,
    });
    return { persistedCount: 0, linkedCandidateIds: [], mergedUpdates: [] };
  }

  if (validation.stories.length === 0) {
    return { persistedCount: 0, linkedCandidateIds: [], mergedUpdates: [] };
  }

  const persistCtx: PersistStoryContext = {
    logger: deps.logger,
    digestId: deps.digestId,
    runNow: deps.runNow,
    topicId,
    topicSlug,
    chunkArticlesById,
  };

  return deps.prisma.$transaction(async (tx) => {
    let persistedCount = 0;
    const linkedCandidateIds: string[] = [];
    const mergedUpdates: ExistingStoryInput[] = [];

    for (const validatedStory of validation.stories) {
      let storyInput = validatedStory;

      if (storyInput.mergeIntoStoryId !== null) {
        const merge = await mergeIntoExistingStory(
          tx,
          persistCtx,
          storyInput,
          storyInput.mergeIntoStoryId,
        );
        if (merge.kind === "merged") {
          mergedUpdates.push(merge.update);
          persistedCount += 1;
          continue;
        }
        if (merge.kind === "skipped") {
          continue;
        }
        storyInput = merge.storyInput;
      }

      const created = await createStoryFromCluster(tx, persistCtx, storyInput);
      if (created === null) {
        continue;
      }
      if (created.usedCandidateId !== null) {
        linkedCandidateIds.push(created.usedCandidateId);
      }
      persistedCount += 1;
    }

    return { persistedCount, linkedCandidateIds, mergedUpdates };
  });
}

async function buildTopicSynthesisPlans(
  deps: Pick<SynthesizeDigestStoriesDeps, "prisma" | "logger" | "runNow">,
  articles: readonly PersistedIngestArticle[],
  classifiedGeneral: ReadonlyMap<string, CanonicalTopicSlug>,
  maxArticlesPerTopic: number,
): Promise<
  Array<{
    topicSlug: CanonicalTopicSlug;
    topicId: string;
    chunks: PersistedIngestArticle[][];
  }>
> {
  const groupedByTopic = new Map<
    CanonicalTopicSlug,
    PersistedIngestArticle[]
  >();
  for (const slug of CANONICAL_TOPIC_SLUGS) {
    groupedByTopic.set(slug, []);
  }

  for (const article of articles) {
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

  const topicPlans: Array<{
    topicSlug: CanonicalTopicSlug;
    topicId: string;
    chunks: PersistedIngestArticle[][];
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
    topicPlans.push({
      topicSlug: slug,
      topicId,
      chunks: chunkArray(selected, DEFAULT_SYNTHESIS_CHUNK_SIZE),
    });
  }

  return topicPlans;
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
  const maxGeneralArticles =
    deps.config?.maxGeneralArticles ?? DEFAULT_MAX_GENERAL_ARTICLES;
  const maxArticlePromptChars =
    deps.config?.maxArticlePromptChars ?? DEFAULT_MAX_ARTICLE_PROMPT_CHARS;
  const synthesisConcurrency =
    deps.config?.synthesisConcurrency ?? DEFAULT_SYNTHESIS_CONCURRENCY;
  const storylineLookbackDays =
    deps.config?.storylineLookbackDays ?? DEFAULT_STORYLINE_LOOKBACK_DAYS;
  const maxStorylineCandidates =
    deps.config?.maxStorylineCandidates ?? DEFAULT_MAX_STORYLINE_CANDIDATES;
  const maxCandidateSummaryChars =
    deps.config?.maxCandidateSummaryChars ??
    DEFAULT_MAX_CANDIDATE_SUMMARY_CHARS;

  const generalArticles = deps.articles.filter((a) => a.topicSlug === null);
  const classifiedGeneral = await classifyGeneralArticles(
    generalArticles,
    {
      storySynthesizer: deps.storySynthesizer,
      logger: deps.logger,
    },
    {
      llmTimeoutMs,
      maxGeneralArticles,
      maxArticlePromptChars,
    },
  );

  const topicPlans = await buildTopicSynthesisPlans(
    deps,
    deps.articles,
    classifiedGeneral,
    maxArticlesPerTopic,
  );

  const topicCounts = await mapWithConcurrency(
    topicPlans,
    synthesisConcurrency,
    async (plan) => {
      let availableCandidates = await loadStorylineCandidates(deps.prisma, {
        topicId: plan.topicId,
        currentDigestId: deps.digestId,
        runNow: deps.runNow,
        lookbackDays: storylineLookbackDays,
        maxCandidates: maxStorylineCandidates,
        maxSummaryChars: maxCandidateSummaryChars,
      });

      let existingStories: ExistingStoryInput[] = deps.force
        ? []
        : await loadExistingSameDayStories(deps.prisma, {
            digestId: deps.digestId,
            topicId: plan.topicId,
          });

      let topicCreated = 0;
      for (const chunk of plan.chunks) {
        const result = await processTopicChunk(
          plan.topicSlug,
          plan.topicId,
          chunk,
          availableCandidates,
          existingStories,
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
        );
        topicCreated += result.persistedCount;
        if (result.mergedUpdates.length > 0) {
          const updatesById = new Map(
            result.mergedUpdates.map((story) => [story.id, story]),
          );
          existingStories = existingStories.map(
            (story) => updatesById.get(story.id) ?? story,
          );
        }
        if (result.linkedCandidateIds.length > 0) {
          const usedSet = new Set(result.linkedCandidateIds);
          availableCandidates = availableCandidates.filter(
            (c) => !usedSet.has(c.id),
          );
        }
      }
      return topicCreated;
    },
  );

  const createdStoryCount = topicCounts.reduce((sum, count) => sum + count, 0);

  if (createdStoryCount > 0) {
    await deps.prisma.digest.update({
      where: { id: deps.digestId },
      data: { updatedAt: deps.runNow },
    });
  }

  return { storyCount: createdStoryCount };
}
