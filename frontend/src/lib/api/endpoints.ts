import { apiRequest } from "./client";
import type {
  BookmarkItem,
  BookmarkResult,
  ChatThread,
  DigestResponse,
  HistoryItem,
  Me,
  Paginated,
  StoryDetail,
  StorylineEntry,
  Topic,
  TopicSlug,
} from "./types";

type Token = string | null | undefined;

// ---- Public (no login needed; pass a token to get per-user fields) ----

export function getHealth() {
  return apiRequest<{ status: string; database: string; timestamp: string }>(
    "/health",
  );
}

export function getTopics() {
  return apiRequest<Topic[]>("/topics");
}

export interface DigestQuery {
  /** `YYYY-MM-DD` in WIB. Omit for today (falls back to the latest Digest). */
  date?: string;
  topic?: TopicSlug;
  /** Only the user's saved Topics; needs a token, otherwise all Topics. */
  personalized?: boolean;
  page?: number;
  /** Max 30. */
  limit?: number;
}

export function getDigest(query: DigestQuery = {}, accessToken?: Token) {
  return apiRequest<DigestResponse>("/digest", {
    query: { ...query },
    accessToken,
  });
}

/** With a token this also records ReadingHistory and fills isBookmarked. */
export function getStory(storyId: string, accessToken?: Token) {
  return apiRequest<StoryDetail>(`/stories/${encodeURIComponent(storyId)}`, {
    accessToken,
  });
}

/** Returns the Storyline containing `storyId` (oldest first, capped at 14). */
export function getStoryTimeline(storyId: string, accessToken?: Token) {
  return apiRequest<StorylineEntry[]>(
    `/stories/${encodeURIComponent(storyId)}/timeline`,
    { accessToken },
  );
}

// ---- Login required ----

export function getMe(accessToken: Token) {
  return apiRequest<Me>("/users/me", { accessToken });
}

export function updateMyTopics(topicSlugs: TopicSlug[], accessToken: Token) {
  return apiRequest<{ topics: Topic[] }>("/users/me/topics", {
    method: "PATCH",
    body: { topicSlugs },
    accessToken,
  });
}

export function getChatThread(storyId: string, accessToken: Token) {
  return apiRequest<ChatThread>(
    `/stories/${encodeURIComponent(storyId)}/chat`,
    { accessToken },
  );
}

export function getBookmarks(
  query: { topic?: TopicSlug; page?: number; limit?: number },
  accessToken: Token,
) {
  return apiRequest<Paginated<BookmarkItem>>("/bookmarks", {
    query: { ...query },
    accessToken,
  });
}

export function addBookmark(storyId: string, accessToken: Token) {
  return apiRequest<BookmarkResult>(
    `/bookmarks/${encodeURIComponent(storyId)}`,
    { method: "POST", accessToken },
  );
}

export function removeBookmark(storyId: string, accessToken: Token) {
  return apiRequest<{ storyId: string; removed: boolean }>(
    `/bookmarks/${encodeURIComponent(storyId)}`,
    { method: "DELETE", accessToken },
  );
}

export function getHistory(
  query: { date?: string; page?: number; limit?: number },
  accessToken: Token,
) {
  return apiRequest<Paginated<HistoryItem>>("/history", {
    query: { ...query },
    accessToken,
  });
}
