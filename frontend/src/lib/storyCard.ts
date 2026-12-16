import type { StoryContinuationRef, TopicSlug } from "./api/types.ts";
import { formatWibShortDate } from "./wib.ts";

/**
 * The label a Story card shows: its Topic, the Subject title for a Subject
 * Story, or the Custom Topic subject for a Story in the reader's own Custom
 * Digest. Only a Topic has a slug: the others never get a Topic badge.
 */
export function resolveCardTopic(story: {
  topic: { slug: TopicSlug; name: string } | null;
  customTopic?: string | null;
  subject?: { title: string } | null;
}): { slug: TopicSlug | null; name: string } {
  if (story.topic) {
    return { slug: story.topic.slug, name: story.topic.name };
  }
  if (story.subject) {
    return { slug: null, name: story.subject.title };
  }
  return { slug: null, name: story.customTopic ?? "Topik Kustom" };
}

/**
 * A Story only its reader can see: one in their own Custom Digest. Digest and
 * Subject Stories are public, even though a Subject Story has no Topic.
 */
export function isPrivateStory(story: {
  customTopic?: string | null;
}): boolean {
  return Boolean(story.customTopic);
}

export interface PublisherSummary {
  visibleNames: string[];
  extraCount: number;
  totalCount: number;
  summaryText: string;
}

/**
 * Formats compact multi-Publisher attribution for Story cards.
 * Trims and deduplicates names in first-seen order.
 */
export function formatPublisherSummary(
  sourceNames: readonly string[],
  sourceCount: number,
  maxVisible = 2,
): PublisherSummary {
  const uniqueNames = Array.from(
    new Set(sourceNames.map((name) => name.trim()).filter(Boolean)),
  );
  const totalCount = Math.max(0, Math.floor(sourceCount), uniqueNames.length);
  const limit = Math.max(0, Math.floor(maxVisible));
  const visibleNames = uniqueNames.slice(0, limit);
  const extraCount = Math.max(0, totalCount - visibleNames.length);

  let summaryText: string;
  if (totalCount === 0) {
    summaryText = "NewsBit";
  } else if (visibleNames.length === 0) {
    summaryText = `${totalCount} sumber`;
  } else if (extraCount > 0) {
    summaryText = `${visibleNames.join(", ")} +${extraCount}`;
  } else {
    summaryText = visibleNames.join(", ");
  }

  return {
    visibleNames,
    extraCount,
    totalCount,
    summaryText,
  };
}

/**
 * Resolves the inline Storyline update text, falling back to the
 * predecessor's short WIB date when `whatsNew` is absent.
 */
export function resolveStorylineUpdateText(
  whatsNew: string | null,
  continuesFrom: StoryContinuationRef | null,
): string | null {
  if (!continuesFrom) {
    return null;
  }

  const trimmed = whatsNew?.trim();
  if (trimmed) {
    return trimmed;
  }

  return `Kelanjutan dari ${formatWibShortDate(continuesFrom.digestDate, {
    includeYear: false,
  })}`;
}

/**
 * Builds the Story detail URL that opens directly into its ChatThread.
 */
export function buildStoryChatUrl(storyId: string): string {
  return `/stories/${encodeURIComponent(storyId)}?chat=1`;
}

/**
 * Returns true when the `chat` query parameter requests opening ChatThread.
 */
export function isChatDeepLinkParam(param: string | null): boolean {
  if (param === null) {
    return false;
  }
  const normalized = param.trim().toLowerCase();
  return normalized === "1" || normalized === "true";
}

/**
 * Generates an accessible Bookmark button label scoped to the Story title.
 */
export function getBookmarkAriaLabel(
  isBookmarked: boolean,
  storyTitle?: string,
): string {
  const action = isBookmarked ? "Hapus dari berita tersimpan" : "Simpan berita";
  const normalizedTitle = storyTitle?.trim();
  return normalizedTitle ? `${action}: ${normalizedTitle}` : action;
}
