// Types for the NewsBit backend API (Kontrak API v1, base path /api/v1).
// Keep in sync with backend/src/routes/*. Timestamps are ISO 8601 UTC strings;
// convert to WIB (Asia/Jakarta) only when displaying.

export type TopicSlug =
  | "nasional"
  | "ekonomi"
  | "teknologi"
  | "internasional"
  | "olahraga"
  | "hiburan"
  | "gaya-hidup"
  | "otomotif";

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "TOKEN_EXPIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "AI_PROVIDER_ERROR"
  | "FEATURE_UNAVAILABLE"
  | "INTERNAL_ERROR"
  | "SUBJECT_REFUSED"
  | "SUBJECT_GUARD_FAILED"
  | "SUBJECTS_UNAVAILABLE"
  | "SUBJECT_CEILING_REACHED"
  | "SUBJECT_NOT_FAILED";

export type ApiEnvelope<T> =
  | { success: true; data: T; error: null }
  | {
      success: false;
      data: null;
      error: { code: ApiErrorCode; message: string; details?: unknown };
    };

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  pagination: Pagination;
}

export interface Topic {
  id: string;
  slug: TopicSlug;
  name: string;
  isCustom: boolean;
  createdAt: string;
}

export interface TopicRef {
  id: string;
  slug: TopicSlug;
  name: string;
}

export interface StoryContinuationRef {
  id: string;
  digestDate: string;
}

export interface StoryLinkRef {
  id: string;
  digestDate: string;
  title: string;
}

export interface StorylineEntry {
  id: string;
  digestDate: string;
  title: string;
  whatsNew: string | null;
  sourceCount: number;
  isCurrent: boolean;
  isRead: boolean;
}

/** The Subject a Subject Story belongs to, as shown on its card. */
export interface SubjectRef {
  id: string;
  title: string;
}

/** Story as shown in lists (Digest, search, bookmarks, history). */
export interface StoryCard {
  id: string;
  digestDate: string;
  title: string;
  summary: string;
  whatsNew: string | null;
  continuesFrom: StoryContinuationRef | null;
  /** Null for a Story in the reader's own Custom Digest. */
  topic: TopicRef | null;
  /** The Custom Topic subject for a Custom Digest Story; null otherwise. */
  customTopic: string | null;
  /** The Subject a Subject Story belongs to; null otherwise. */
  subject: SubjectRef | null;
  sourceCount: number;
  sourceNames: string[];
  imageUrl: string | null;
  isBookmarked: boolean;
  updatedAt: string;
  /** Result of the Story's COMPLETED FactCheck; null when unchecked or pending. */
  factCheckSummary: FactCheckSummary | null;
}

export interface DigestResponse extends Paginated<StoryCard> {
  /** `YYYY-MM-DD` in WIB, or null when no Digest exists yet. */
  digestDate: string | null;
  updatedAt: string | null;
}

export interface DigestDatesResponse {
  /** ISO `YYYY-MM-DD` WIB dates with at least one Story, newest first. */
  dates: string[];
}

export interface PerspectiveComparison {
  sourceName: string;
  angle: string;
}

export interface SourceArticle {
  id: string;
  sourceName: string;
  title: string;
  url: string;
  imageUrl: string | null;
  isExcerptOnly: boolean;
  publishedAt: string;
}

export interface StoryBriefHighlight {
  heading: string;
  body: string;
}

export interface StoryBrief {
  highlights: StoryBriefHighlight[];
  whyItMatters: string | null;
  suggestedQuestions: string[];
}

export interface StoryDetail {
  id: string;
  digestDate: string;
  title: string;
  summary: string;
  keyPoints: string[];
  brief: StoryBrief | null;
  perspectiveComparison: PerspectiveComparison[];
  whatsNew: string | null;
  previousStory: StoryLinkRef | null;
  nextStory: StoryLinkRef | null;
  /** Null for a Story in the reader's own Custom Digest. */
  topic: TopicRef | null;
  /** The Custom Topic subject for a Custom Digest Story; null otherwise. */
  customTopic: string | null;
  /**
   * The Subject a Subject Story belongs to. Not in the Subjects API contract
   * for the detail yet: a missing value reads as "not a Subject Story".
   */
  subject?: SubjectRef | null;
  sourceCount: number;
  imageUrl: string | null;
  sourceArticles: SourceArticle[];
  isBookmarked: boolean;
  updatedAt: string;
}

export interface Quota {
  used: number;
  limit: number;
  remaining: number;
  /** Next 00:00 WIB, as an ISO 8601 UTC string. */
  resetsAt: string;
  /**
   * Developer account with no daily limit (`remaining` equals `limit`, never
   * a 429). Older responses omit it: read a missing value as `false`, e.g.
   * through `isQuotaUnlimited` in `@/lib/quota`.
   */
  unlimited: boolean;
}

export interface Me {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
  updatedAt: string;
  topics: Topic[];
  quota: Quota;
}

export type CitationKind = "SOURCE" | "WEB";

/**
 * A citation under an assistant ChatMessage. A missing `kind` means a
 * SourceArticle (messages saved before web search have none).
 */
export interface Citation {
  title: string;
  url: string;
  kind?: CitationKind;
  /** Set on `WEB` citations, e.g. "kontan.co.id". */
  siteName?: string;
}

export interface ChatMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: Citation[] | null;
  isPinned: boolean;
  createdAt: string;
}

export interface ChatThread {
  /** null until the user sends their first question on this Story. */
  threadId: string | null;
  messages: ChatMessage[];
  quota: Quota;
}

export interface BookmarkResult {
  storyId: string;
  isBookmarked: true;
  bookmarkedAt: string;
}

export interface BookmarkItem extends StoryCard {
  bookmarkedAt: string;
}

export interface HistoryItem extends StoryCard {
  lastReadAt: string;
}

/**
 * Events streamed by POST /stories/:id/chat/messages, in this order.
 * `searching` arrives whenever the agent starts a web search.
 */
export type ChatStreamEvent =
  | {
      event: "message_start";
      data: { userMessageId: string; assistantMessageId: string };
    }
  | { event: "searching"; data: { query: string } }
  | { event: "delta"; data: { text: string } }
  | { event: "sources"; data: { citations: Citation[] } }
  | {
      event: "message_end";
      data: { messageId: string; createdAt: string; quota: Quota };
    }
  | { event: "error"; data: { code: ApiErrorCode; message: string } };

// ---- FactCheck ----

export type FactCheckAssessment =
  "SUPPORTED" | "DISPUTED" | "CONTRADICTED" | "UNCLEAR";

/** Banded, never a percentage. */
export type FactCheckConfidence = "HIGH" | "MEDIUM" | "LOW";

export type SourceTier = "TIER_1" | "TIER_2" | "UNKNOWN";

export type FactCheckEvidenceStance = "SUPPORTS" | "CONTRADICTS";

/** One item per counted site; contradicting sites first, then by tier. */
export interface FactCheckEvidence {
  title: string;
  url: string;
  siteName: string;
  stance: FactCheckEvidenceStance;
  tier: SourceTier;
  isFactChecker: boolean;
}

/** Assessment plus Confidence; Confidence is null exactly when UNCLEAR. */
export interface FactCheckSummary {
  assessment: FactCheckAssessment;
  confidence: FactCheckConfidence | null;
}

export interface FactCheck {
  id: string;
  storyId: string;
  claim: string;
  assessment: FactCheckAssessment;
  /** Null exactly when the Assessment is UNCLEAR. */
  confidence: FactCheckConfidence | null;
  explanation: string;
  evidence: FactCheckEvidence[];
  /** ISO 8601 UTC. */
  completedAt: string;
  checker: { displayName: string };
}

export interface PreviousStoryFactCheck extends FactCheckSummary {
  storyId: string;
}

/** Why a COMPLETED FactCheck may be re-checked now (ADR-0014). */
export type FactCheckRecheckReason = "STORY_UPDATED" | "WEAK_RESULT";

/**
 * Whether a re-check is allowed now. The same for every caller, Guests
 * included. All false/null while a run is pending.
 */
export interface FactCheckRecheckStatus {
  allowed: boolean;
  reason: FactCheckRecheckReason | null;
  /**
   * ISO 8601 UTC. Set for Belum jelas and Rendah results: `completedAt` plus
   * the cooldown, even after it has passed. Null otherwise.
   */
  availableAt: string | null;
}

export interface FactCheckState {
  /** While a re-check is pending, this is the previous result, still shown. */
  factCheck: FactCheck | null;
  pending: boolean;
  recheck: FactCheckRecheckStatus;
  /** The previous Storyline Story's Assessment and Confidence, linked and never inherited. */
  previousStoryFactCheck: PreviousStoryFactCheck | null;
  /** False when the backend has no web search key: hide the section. */
  enabled: boolean;
  /** DailyQuota units one run or re-check costs (3 by default). */
  quotaCost: number;
}

export interface FactCheckRunResult {
  factCheck: FactCheck;
  quota: Quota;
}

/** `409 CONFLICT` `error.details`: the current state when a run isn't allowed. */
export interface FactCheckConflictDetails {
  factCheck: FactCheck | null;
  pending: boolean;
  recheck: FactCheckRecheckStatus;
  previousStoryFactCheck: PreviousStoryFactCheck | null;
  enabled: boolean;
  quotaCost: number;
}

/** `202`: another reader holds the claim; nothing was charged. Poll GET. */
export interface FactCheckPendingResult {
  status: "PENDING";
}

// ---- Custom Digests (private, paid Custom Topic requests) ----

export type CustomDigestStatus =
  "REQUESTED" | "COLLECTING" | "SYNTHESISING" | "READY" | "FAILED";

export type CustomDigestFailureReason =
  "NO_ARTICLES" | "SEARCH_FAILED" | "SYNTHESIS_FAILED" | "ABANDONED";

/** One paid Custom Topic request and its result, visible only to its User. */
export interface CustomDigestSummary {
  id: string;
  /** The Custom Topic subject, as normalized by the server. */
  subject: string;
  /** `YYYY-MM-DD` WIB date of the request. */
  date: string;
  requestedAt: string;
  status: CustomDigestStatus;
  failureReason: CustomDigestFailureReason | null;
  /** 0 for developer accounts. */
  unitsCharged: number;
  refunded: boolean;
  /** When it is deleted, with everything in it. */
  expiresAt: string;
  storyCount: number;
}

export interface CustomDigestDetail extends CustomDigestSummary {
  stories: StoryCard[];
}

export interface CustomDigestList {
  items: CustomDigestSummary[];
  /** DailyQuota units one request costs. */
  quotaCost: number;
  /** False when the backend has no web search key. */
  available: boolean;
  quota: Quota;
}

export interface CustomDigestRequestResult {
  customDigest: CustomDigestSummary;
  quota: Quota;
}

// ---- Custom FactChecks (private, paid FactCheck of a URL or pasted text) ----

export type CustomFactCheckInputKind = "URL" | "TEXT";

export type CustomFactCheckStatus = "PENDING" | "COMPLETED" | "FAILED";

export type CustomFactCheckFailureReason =
  "PAGE_UNREADABLE" | "CHECK_FAILED" | "ABANDONED";

/** One paid check of a URL or pasted text, visible only to its User. */
export interface CustomFactCheckSummary {
  id: string;
  inputKind: CustomFactCheckInputKind;
  /** The link as the User typed it; null for pasted text. */
  sourceUrl: string | null;
  /** The page's first line or the text's first line; null until read. */
  title: string | null;
  status: CustomFactCheckStatus;
  failureReason: CustomFactCheckFailureReason | null;
  /** 0 for developer accounts. */
  unitsCharged: number;
  refunded: boolean;
  /** Null until COMPLETED; Confidence is null exactly when UNCLEAR. */
  assessment: FactCheckAssessment | null;
  confidence: FactCheckConfidence | null;
  /** ISO 8601 UTC. */
  createdAt: string;
  completedAt: string | null;
  /** When it is deleted, with the text stored on it. */
  expiresAt: string;
}

export interface CustomFactCheckDetail extends CustomFactCheckSummary {
  /** First characters of the checked text; null once a check has failed. */
  excerpt: string | null;
  /** Null until COMPLETED. */
  claim: string | null;
  explanation: string | null;
  evidence: FactCheckEvidence[];
}

export interface CustomFactCheckList {
  items: CustomFactCheckSummary[];
  /** DailyQuota units one check costs. */
  quotaCost: number;
  /** Longest pasted text accepted, in characters. */
  maxTextChars: number;
  /** False when the backend has no web search key. */
  available: boolean;
  /** False when links cannot be read: only pasted text works. */
  urlAvailable: boolean;
  quota: Quota;
}

export interface CustomFactCheckRequestResult {
  customFactCheck: CustomFactCheckSummary;
  quota: Quota;
}

export type CustomFactCheckInput =
  { kind: "URL"; url: string } | { kind: "TEXT"; text: string };

// ---- Subjects (shared, public, created on demand from search) ----

export type SubjectStatus =
  "REQUESTED" | "COLLECTING" | "SYNTHESISING" | "READY" | "FAILED";

export type SubjectFailureReason =
  "NOT_ENOUGH_COVERAGE" | "SEARCH_FAILED" | "SYNTHESIS_FAILED" | "ABANDONED";

/** A Subject as anyone may see it; its creator is never exposed. */
export interface SubjectSummary {
  id: string;
  title: string;
  status: SubjectStatus;
  /** Set only when FAILED. */
  failureReason: SubjectFailureReason | null;
  /** ISO 8601 UTC; null until the first READY. */
  lastCollectedAt: string | null;
  /** READY and a background refresh is running. */
  isRefreshing: boolean;
  storyCount: number;
}

export interface SubjectDetail {
  subject: SubjectSummary;
  /** Most recently updated first. */
  stories: StoryCard[];
}

/**
 * `POST /subjects` and `POST /subjects/:id/retry`. `created: false` with HTTP
 * 200 means an existing Subject was reused at no cost.
 */
export interface SubjectRequestResult {
  subject: SubjectSummary;
  created: boolean;
  quota: Quota;
}

/** What creating a Subject from search would cost, and whether it can run. */
export interface SubjectCreation {
  quotaCost: number;
  /** False when web search or the LLM is missing, or the daily ceiling is reached. */
  available: boolean;
  /** Null for Guests. */
  quota: Quota | null;
}

/** `GET /stories?q=`: matching Stories (Subject Stories included) and Subjects. */
export interface StorySearchResponse extends Paginated<StoryCard> {
  /** READY Subjects whose title matches the keyword, at most 5. */
  subjects: SubjectSummary[];
  subjectCreation: SubjectCreation;
}

/** `400 VALIDATION_ERROR` `error.details` from `POST /subjects`. */
export interface SubjectKeywordErrorDetails {
  reason: "too_short" | "too_long";
}
