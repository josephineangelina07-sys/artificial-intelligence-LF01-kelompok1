import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { WebSearcher } from "./factCheck/tavily.js";
import type { ArticleExtractor } from "./ingest/adapters.js";
import { mapWithConcurrency } from "./ingest/collector.js";
import {
  ALLOWED_PUBLISHER_DOMAINS,
  normalizeCanonicalUrl,
  type PublisherName,
} from "./ingest/feeds.js";
import type { CustomTopicSynthesizer } from "./ingest/openrouter.js";
import {
  validateSynthesisStories,
  type SynthesisLogTopic,
} from "./ingest/synthesizer.js";
import type { Logger } from "./logger.js";

// Stories built from a web search of the Publishers' sites for a free-text
// subject, shared by the private Custom Digest (ADR-0015) and the public
// Subject (ADR-0017). Each caller owns its status, lease and refund rules;
// this module only collects, synthesizes and writes for the given owner.

const DAY_MS = 24 * 60 * 60_000;
const EXTRACT_CONCURRENCY = 5;

/** Who the collected SourceArticles and Stories belong to. */
export type PublisherStoryOwner =
  { customDigestId: string } | { subjectId: string };

/** A step failed; both owners record these reasons as their failure. */
export class PublisherStoriesError extends Error {
  constructor(readonly reason: "SEARCH_FAILED" | "SYNTHESIS_FAILED") {
    super(reason);
    this.name = "PublisherStoriesError";
  }
}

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

export interface CollectedArticle {
  sourceName: PublisherName;
  canonicalUrl: string;
  title: string;
  imageUrl: string | null;
  extractedText: string;
  isExcerptOnly: boolean;
  publishedAt: Date;
}

export interface CollectPublisherArticlesOptions {
  /** End of the window; results published later are dropped. */
  until: Date;
  /** Length of the window before `until`. */
  windowMs: number;
  maxArticles: number;
}

/**
 * Searches the Publishers' sites for `query`, keeps at most `maxArticles`
 * distinct Publisher articles published inside the window, and extracts
 * their text (falling back to the search snippet). Throws
 * `PublisherStoriesError("SEARCH_FAILED")` when the search fails.
 */
export async function collectPublisherArticles(
  deps: { webSearcher: WebSearcher; articleExtractor: ArticleExtractor },
  query: string,
  options: CollectPublisherArticlesOptions,
): Promise<CollectedArticle[]> {
  let results;
  try {
    results = await deps.webSearcher.search(query, {
      topic: "news",
      days: Math.ceil(options.windowMs / DAY_MS),
      includeDomains: ALLOWED_PUBLISHER_DOMAINS,
      maxResults: options.maxArticles,
    });
  } catch {
    throw new PublisherStoriesError("SEARCH_FAILED");
  }

  const untilMs = options.until.getTime();
  const windowStart = untilMs - options.windowMs;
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
    const publishedAt = result.publishedAt ?? options.until;
    const publishedMs = publishedAt.getTime();
    if (publishedMs < windowStart || publishedMs > untilMs) {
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
    if (candidates.length >= options.maxArticles) {
      break;
    }
  }

  const extracted = await mapWithConcurrency(
    candidates,
    EXTRACT_CONCURRENCY,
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

const SAVED_ARTICLE_SELECT = {
  id: true,
  sourceName: true,
  title: true,
  extractedText: true,
  publishedAt: true,
} satisfies Prisma.SourceArticleSelect;

export type SavedPublisherArticle = Prisma.SourceArticleGetPayload<{
  select: typeof SAVED_ARTICLE_SELECT;
}>;

/** Saves the collected articles for `owner`, skipping URLs it already has. */
export function savePublisherArticles(
  prisma: PrismaClient,
  owner: PublisherStoryOwner,
  articles: readonly CollectedArticle[],
  fetchedAt: Date,
): Promise<SavedPublisherArticle[]> {
  return prisma.sourceArticle.createManyAndReturn({
    data: articles.map((article) => ({ ...owner, ...article, fetchedAt })),
    skipDuplicates: true,
    select: SAVED_ARTICLE_SELECT,
  });
}

type ValidatedStory = Extract<
  ReturnType<typeof validateSynthesisStories>,
  { ok: true }
>["stories"][number];

export interface SynthesizedPublisherStories {
  stories: ValidatedStory[];
  articlesById: ReadonlyMap<string, { sourceName: string }>;
}

/**
 * One free-text-subject synthesis call over the saved articles: summary,
 * Editorial Brief and perspective comparison, at most `maxStories`. Throws
 * `PublisherStoriesError("SYNTHESIS_FAILED")` when the call fails or yields
 * no usable Story. `logTopic` labels the logs; the subject is never logged.
 */
export async function synthesizePublisherStories(
  deps: { customTopicSynthesizer: CustomTopicSynthesizer; logger: Logger },
  subject: string,
  articles: readonly SavedPublisherArticle[],
  options: { maxStories: number; logTopic: SynthesisLogTopic },
): Promise<SynthesizedPublisherStories> {
  let raw: string;
  try {
    raw = await deps.customTopicSynthesizer.synthesizeCustomTopic(
      subject,
      articles.map((row) => ({
        ...row,
        sourceName: row.sourceName as PublisherName,
      })),
      { maxStories: options.maxStories },
    );
  } catch {
    throw new PublisherStoriesError("SYNTHESIS_FAILED");
  }

  const articlesById = new Map(articles.map((row) => [row.id, row]));
  const validated = validateSynthesisStories(
    raw,
    articlesById,
    new Set(),
    new Map(),
    deps.logger,
    options.logTopic,
  );
  if (!validated.ok || validated.stories.length === 0) {
    throw new PublisherStoriesError("SYNTHESIS_FAILED");
  }
  return {
    stories: validated.stories.slice(0, options.maxStories),
    articlesById,
  };
}

/**
 * Creates the Stories for `owner` and links their SourceArticles. Run it in
 * the caller's transaction, beside the status change that finishes the job.
 */
export async function writePublisherStories(
  tx: Prisma.TransactionClient,
  owner: PublisherStoryOwner,
  synthesized: SynthesizedPublisherStories,
): Promise<void> {
  for (const story of synthesized.stories) {
    const sourceCount = new Set(
      story.uniqueSourceArticleIds.map(
        (id) => synthesized.articlesById.get(id)?.sourceName,
      ),
    ).size;
    const createdStory = await tx.story.create({
      data: {
        ...owner,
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
      where: { id: { in: story.uniqueSourceArticleIds }, ...owner },
      data: { storyId: createdStory.id },
    });
  }
}
