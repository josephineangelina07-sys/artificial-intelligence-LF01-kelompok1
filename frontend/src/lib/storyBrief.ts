import type { StoryDetail } from "./api/types.ts";

export interface ResolvedEditorialHighlight {
  heading: string | null;
  body: string;
}

export interface ResolvedStoryBrief {
  highlights: ResolvedEditorialHighlight[];
  whyItMatters: string | null;
  suggestedQuestions: string[];
  isLegacyFallback: boolean;
}

function splitLegacyHighlight(raw: string): ResolvedEditorialHighlight {
  const trimmed = raw.trim();
  const colonIdx = trimmed.indexOf(":");
  if (
    colonIdx >= 4 &&
    colonIdx <= 65 &&
    !trimmed.slice(0, colonIdx).toLowerCase().includes("http")
  ) {
    const heading = trimmed.slice(0, colonIdx).trim();
    const body = trimmed.slice(colonIdx + 1).trim();
    if (heading.length > 0 && body.length > 0) {
      return { heading, body };
    }
  }
  return { heading: null, body: trimmed };
}

/**
 * Resolves a Story's Editorial Brief from structured `brief` or gracefully
 * upgrades legacy `keyPoints` strings into editorial prose blocks.
 */
export function resolveStoryBrief(
  story: Pick<StoryDetail, "brief" | "keyPoints">,
): ResolvedStoryBrief {
  if (story.brief && story.brief.highlights.length > 0) {
    const whyItMatters =
      story.brief.whyItMatters && story.brief.whyItMatters.trim().length > 0
        ? story.brief.whyItMatters.trim()
        : null;

    return {
      highlights: story.brief.highlights.map((item) => ({
        heading: item.heading.trim(),
        body: item.body.trim(),
      })),
      whyItMatters,
      suggestedQuestions: story.brief.suggestedQuestions
        .map((q) => q.trim())
        .filter((q) => q.length > 0),
      isLegacyFallback: false,
    };
  }

  const highlights = story.keyPoints
    .map((point) => point.trim())
    .filter((point) => point.length > 0)
    .map(splitLegacyHighlight);

  return {
    highlights,
    whyItMatters: null,
    suggestedQuestions: [],
    isLegacyFallback: true,
  };
}

function countWords(text: string | null | undefined): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Estimates a calm reading duration label in Indonesian (~200 wpm) for Story detail.
 */
export function estimateReadingSeconds(
  story: Pick<
    StoryDetail,
    "title" | "summary" | "brief" | "keyPoints" | "whatsNew"
  >,
): string {
  const brief = resolveStoryBrief(story);
  let words =
    countWords(story.title) +
    countWords(story.summary) +
    countWords(story.whatsNew);
  for (const h of brief.highlights) {
    words += countWords(h.heading) + countWords(h.body);
  }
  words += countWords(brief.whyItMatters);

  const rawSeconds = Math.max(15, Math.round((words / 200) * 60));
  if (rawSeconds < 55) {
    const roundedTen = Math.max(15, Math.round(rawSeconds / 5) * 5);
    return `~${roundedTen} dtk baca`;
  }
  const minutes = Math.max(1, Math.round(rawSeconds / 60));
  return `~${minutes} mnt baca`;
}

/**
 * Extracts a clean display host (without leading `www.`) from an article URL.
 */
export function formatPublisherHost(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

/**
 * Resolves the publisher credit for the Story hero image.
 */
export function getHeroPhotoAttribution(
  story: Pick<StoryDetail, "imageUrl" | "sourceArticles">,
): string | null {
  if (!story.imageUrl) {
    return null;
  }
  const exactMatch = story.sourceArticles.find(
    (article) => article.imageUrl === story.imageUrl,
  );
  if (exactMatch) {
    return exactMatch.sourceName;
  }
  return story.sourceArticles[0]?.sourceName ?? null;
}
