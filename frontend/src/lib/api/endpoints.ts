import { apiRequest } from "./client";
import type {
  BookmarkItem,
  BookmarkResult,
  ChatThread,
  CustomDigestDetail,
  CustomDigestList,
  CustomDigestRequestResult,
  CustomFactCheckDetail,
  CustomFactCheckInput,
  CustomFactCheckList,
  CustomFactCheckRequestResult,
  DigestDatesResponse,
  DigestResponse,
  FactCheckPendingResult,
  FactCheckRunResult,
  FactCheckState,
  HistoryItem,
  Me,
  Paginated,
  StoryDetail,
  StorylineEntry,
  StorySearchResponse,
  SubjectDetail,
  SubjectRequestResult,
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

export interface SearchStoriesQuery {
  /** Search keyword (2–100 chars after trim). */
  q: string;
  topic?: TopicSlug;
  page?: number;
  /** Max 30. */
  limit?: number;
}

/**
 * Searches Stories across all Digests and Subjects (relevance-first); does not
 * record ReadingHistory. Also returns matching Subjects and what creating a
 * new Subject would cost (`subjectCreation.quota` is null for Guests).
 */
export function searchStories(
  query: SearchStoriesQuery,
  accessToken?: Token,
): Promise<StorySearchResponse> {
  return apiRequest<StorySearchResponse>("/stories", {
    query: { ...query },
    accessToken,
  });
}

export interface DigestDatesQuery {
  /** Default 90, max 365. */
  limit?: number;
}

export function getDigestDates(
  query: DigestDatesQuery = {},
): Promise<DigestDatesResponse> {
  return apiRequest<DigestDatesResponse>("/digest/dates", {
    query: { ...query },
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

/** Open to Guests; pass a token only to keep the request authenticated. */
export function getStoryFactCheck(
  storyId: string,
  accessToken?: Token,
  signal?: AbortSignal,
) {
  return apiRequest<FactCheckState>(
    `/stories/${encodeURIComponent(storyId)}/fact-check`,
    { accessToken, signal },
  );
}

/**
 * A Subject and its Stories (most recently updated first). Open to Guests;
 * a signed-in open may start a background refresh of a stale Subject.
 * `404 NOT_FOUND` when it does not exist (or was deleted after 30 idle days).
 */
export function getSubject(id: string, accessToken?: Token) {
  return apiRequest<SubjectDetail>(`/subjects/${encodeURIComponent(id)}`, {
    accessToken,
  });
}

// ---- Login required ----

/**
 * Runs a FactCheck, or re-checks one when `recheck.allowed` (spends
 * `FactCheckState.quotaCost` DailyQuota units, 3 by default). Takes roughly
 * 10-20 seconds. Resolves to
 * `{ status: "PENDING" }` (HTTP 202, free) when another reader is already
 * running it. Rejects with `409 CONFLICT` (`FactCheckConflictDetails`) when a
 * result exists and no re-check is allowed; on `502` the previous result is
 * kept and the unit refunded.
 */
export function runStoryFactCheck(storyId: string, accessToken: Token) {
  return apiRequest<FactCheckRunResult | FactCheckPendingResult>(
    `/stories/${encodeURIComponent(storyId)}/fact-check`,
    { method: "POST", accessToken },
  );
}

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

// ---- Custom Digests (login required) ----

/** The User's unexpired Custom Digests, newest first, with cost and quota. */
export function getCustomDigests(accessToken: Token) {
  return apiRequest<CustomDigestList>("/custom-digests", { accessToken });
}

export function getCustomDigest(id: string, accessToken: Token) {
  return apiRequest<CustomDigestDetail>(
    `/custom-digests/${encodeURIComponent(id)}`,
    { accessToken },
  );
}

/**
 * Requests a Custom Digest for a subject (2-60 characters), spending
 * `quotaCost` units. Resolves at once (HTTP 202) with status `REQUESTED`:
 * poll `getCustomDigest` until `READY` or `FAILED` (failures are refunded).
 */
export function requestCustomDigest(subject: string, accessToken: Token) {
  return apiRequest<CustomDigestRequestResult>("/custom-digests", {
    method: "POST",
    body: { subject },
    accessToken,
  });
}

// ---- Custom FactChecks (login required) ----

/** The User's unexpired Custom FactChecks, newest first, with cost and quota. */
export function getCustomFactChecks(accessToken: Token) {
  return apiRequest<CustomFactCheckList>("/fact-checks", { accessToken });
}

/** Owner only: `404 NOT_FOUND` for anyone else or once expired. */
export function getCustomFactCheck(id: string, accessToken: Token) {
  return apiRequest<CustomFactCheckDetail>(
    `/fact-checks/${encodeURIComponent(id)}`,
    { accessToken },
  );
}

/**
 * Checks a link or pasted text, spending `quotaCost` units. Resolves at once
 * (HTTP 202) with status `PENDING`: poll `getCustomFactCheck` until
 * `COMPLETED` or `FAILED` (failures are refunded). Rejects with `409 CONFLICT`
 * while another check is running, `429 RATE_LIMITED` without enough quota, and
 * `400 VALIDATION_ERROR` (message in Indonesian) for a bad link or text.
 */
export function requestCustomFactCheck(
  input: CustomFactCheckInput,
  accessToken: Token,
) {
  return apiRequest<CustomFactCheckRequestResult>("/fact-checks", {
    method: "POST",
    body: input,
    accessToken,
  });
}

// ---- Subjects (login required to create or retry) ----

/**
 * Asks NewsBit to cover a keyword (2-60 characters after normalizing).
 * Resolves with `created: false` (HTTP 200, free) when an existing Subject is
 * reused, or `created: true` (HTTP 202) with units reserved: poll
 * `getSubject` until `READY` or `FAILED` (failures are refunded). Rejects with
 * `400 VALIDATION_ERROR` (`SubjectKeywordErrorDetails`), `422
 * SUBJECT_REFUSED`, `429 RATE_LIMITED`, `502 SUBJECT_GUARD_FAILED`, `503
 * SUBJECTS_UNAVAILABLE` or `503 SUBJECT_CEILING_REACHED`; none of them charge.
 */
export function createSubject(keyword: string, accessToken: Token) {
  return apiRequest<SubjectRequestResult>("/subjects", {
    method: "POST",
    body: { keyword },
    accessToken,
  });
}

/**
 * Starts a new job on a `FAILED` Subject (HTTP 202), with the same quota
 * rules as creation. `409 SUBJECT_NOT_FAILED` otherwise, including while a
 * job runs.
 */
export function retrySubject(id: string, accessToken: Token) {
  return apiRequest<SubjectRequestResult>(
    `/subjects/${encodeURIComponent(id)}/retry`,
    { method: "POST", accessToken },
  );
}
