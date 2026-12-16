import type { ChatMessage, Citation, Quota } from "./api/types.ts";
import { hasQuotaFor } from "./quota.ts";

export type InlineRun =
  { type: "text"; text: string } | { type: "strong"; text: string };

export type ChatBlock =
  | { type: "paragraph"; lines: InlineRun[][] }
  | { type: "unordered-list"; items: InlineRun[][] }
  | { type: "ordered-list"; items: InlineRun[][] };

const UNORDERED_ITEM_RE = /^(?:[-*•])\s+(.+)$/;
const ORDERED_ITEM_RE = /^\d+[.)]\s+(.+)$/;
const FULLWIDTH_CITATION_RE =
  /【\s*[1-9]\d*(?:\s*[,;\-–]\s*[1-9]\d*)*(?:\s*†[^】]*)?\s*】|【[^】]*†[^】]*】/g;
const NUMERIC_BRACKET_CITATION_RE =
  /\[\s*[1-9]\d*(?:\s*[,;\-–]\s*[1-9]\d*)*\s*\]/g;

/**
 * Strips leaked inline citation markers (`【N†...】`, `【N】`, `[N]`, `[1, 2]`)
 * from legacy persisted chat messages while preserving non-citation brackets,
 * markdown-lite formatting, and intentional line structure.
 */
export function sanitizeChatText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(FULLWIDTH_CITATION_RE, "")
    .replace(NUMERIC_BRACKET_CITATION_RE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+(?=[.,;:!?])/g, "")
    .replace(/[ \t]+(?=\n)/g, "")
    .replace(/(^|\n)[ \t]+/g, "$1");
}

/**
 * Splits inline `**bold**` spans into safe text/strong runs without emitting HTML.
 * Unclosed `**` markers (common mid-stream) stay literal text.
 */
export function parseInlineRuns(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const start = text.indexOf("**", cursor);
    if (start === -1) {
      runs.push({ type: "text", text: text.slice(cursor) });
      break;
    }

    const end = text.indexOf("**", start + 2);
    if (end === -1) {
      runs.push({ type: "text", text: text.slice(cursor) });
      break;
    }

    if (start > cursor) {
      runs.push({ type: "text", text: text.slice(cursor, start) });
    }

    const boldText = text.slice(start + 2, end);
    if (boldText.length > 0) {
      runs.push({ type: "strong", text: boldText });
    } else {
      runs.push({ type: "text", text: "****" });
    }
    cursor = end + 2;
  }

  return runs.length > 0 ? runs : [{ type: "text", text: "" }];
}

/**
 * Parses AI chat markdown-lite (paragraphs, unordered lists, ordered lists,
 * inline `**bold**`) into structured blocks for safe React rendering.
 */
export function parseChatBlocks(raw: string): ChatBlock[] {
  const normalized = sanitizeChatText(raw).trim();
  if (!normalized) {
    return [];
  }

  const lines = normalized.split("\n");
  const blocks: ChatBlock[] = [];

  let paragraphLines: InlineRun[][] = [];
  let unorderedItems: InlineRun[][] = [];
  let orderedItems: InlineRun[][] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", lines: paragraphLines });
      paragraphLines = [];
    }
  };
  const flushUnordered = () => {
    if (unorderedItems.length > 0) {
      blocks.push({ type: "unordered-list", items: unorderedItems });
      unorderedItems = [];
    }
  };
  const flushOrdered = () => {
    if (orderedItems.length > 0) {
      blocks.push({ type: "ordered-list", items: orderedItems });
      orderedItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushParagraph();
      flushUnordered();
      flushOrdered();
      continue;
    }

    const ulMatch = UNORDERED_ITEM_RE.exec(trimmed);
    if (ulMatch) {
      flushParagraph();
      flushOrdered();
      unorderedItems.push(parseInlineRuns(ulMatch[1]));
      continue;
    }

    const olMatch = ORDERED_ITEM_RE.exec(trimmed);
    if (olMatch) {
      flushParagraph();
      flushUnordered();
      orderedItems.push(parseInlineRuns(olMatch[1]));
      continue;
    }

    flushUnordered();
    flushOrdered();
    paragraphLines.push(parseInlineRuns(trimmed));
  }

  flushParagraph();
  flushUnordered();
  flushOrdered();

  return blocks;
}

export interface GroupedCitations {
  sources: Citation[];
  web: Citation[];
}

/**
 * Splits citations into SourceArticle and web groups, keeping their order.
 * A citation without `kind` (saved before web search) is a SourceArticle.
 */
export function groupCitationsByKind(
  citations: readonly Citation[] | null,
): GroupedCitations {
  const grouped: GroupedCitations = { sources: [], web: [] };
  for (const citation of citations ?? []) {
    if (citation.kind === "WEB") {
      grouped.web.push(citation);
    } else {
      grouped.sources.push(citation);
    }
  }
  return grouped;
}

export interface ChatUiMessage extends ChatMessage {
  status?: "streaming" | "aborted" | "saved";
  statusNote?: string;
}

export interface ChatState {
  loadedStoryId: string | null;
  loadError: string | null;
  threadId: string | null;
  messages: ChatUiMessage[];
  quota: Quota | null;
  isStreaming: boolean;
  receivedFirstDelta: boolean;
  /** The agent's current web search query; cleared once answer text arrives. */
  searchingQuery: string | null;
  streamError: { message: string; retryContent: string } | null;
  rateLimitedResetsAt: string | null;
  abortedNotice: string | null;
}

export function createInitialChatState(): ChatState {
  return {
    loadedStoryId: null,
    loadError: null,
    threadId: null,
    messages: [],
    quota: null,
    isStreaming: false,
    receivedFirstDelta: false,
    searchingQuery: null,
    streamError: null,
    rateLimitedResetsAt: null,
    abortedNotice: null,
  };
}

export type ChatAction =
  | {
      type: "LOAD_SUCCESS";
      storyId: string;
      threadId: string | null;
      messages: ChatMessage[];
      quota: Quota;
    }
  | { type: "LOAD_ERROR"; storyId: string; message: string }
  | {
      type: "SEND_START";
      tempUserId: string;
      tempAssistantId: string;
      content: string;
      createdAt: string;
    }
  | {
      type: "STREAM_START";
      userMessageId: string;
      assistantMessageId: string;
    }
  | { type: "STREAM_SEARCHING"; query: string }
  | { type: "STREAM_DELTA"; text: string }
  | { type: "STREAM_SOURCES"; citations: Citation[] }
  | {
      type: "STREAM_END";
      messageId: string;
      createdAt: string;
      quota: Quota;
    }
  | { type: "STREAM_ABORTED" }
  | { type: "STREAM_ERROR"; message: string; retryContent: string }
  | { type: "RATE_LIMITED"; quota: Quota | null; resetsAt: string | null }
  | { type: "SYNC_QUOTA"; quota: Quota };

function removeLastPendingPair(messages: ChatUiMessage[]): ChatUiMessage[] {
  const last = messages[messages.length - 1];
  const prev = messages[messages.length - 2];
  if (
    last?.role === "ASSISTANT" &&
    last.status === "streaming" &&
    prev?.role === "USER"
  ) {
    return messages.slice(0, -2);
  }
  return messages;
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "LOAD_SUCCESS":
      return {
        ...state,
        loadedStoryId: action.storyId,
        loadError: null,
        threadId: action.threadId,
        messages: action.messages.map((m) => ({ ...m, status: "saved" })),
        quota: action.quota,
        rateLimitedResetsAt: hasQuotaFor(action.quota)
          ? null
          : action.quota.resetsAt,
      };

    case "LOAD_ERROR":
      return {
        ...state,
        loadedStoryId: action.storyId,
        loadError: action.message,
      };

    case "SEND_START": {
      const userMsg: ChatUiMessage = {
        id: action.tempUserId,
        role: "USER",
        content: action.content,
        citations: null,
        isPinned: false,
        createdAt: action.createdAt,
        status: "streaming",
      };
      const assistantMsg: ChatUiMessage = {
        id: action.tempAssistantId,
        role: "ASSISTANT",
        content: "",
        citations: null,
        isPinned: false,
        createdAt: action.createdAt,
        status: "streaming",
      };
      return {
        ...state,
        messages: [...state.messages, userMsg, assistantMsg],
        isStreaming: true,
        receivedFirstDelta: false,
        searchingQuery: null,
        streamError: null,
        abortedNotice: null,
      };
    }

    case "STREAM_START": {
      const messages = state.messages.slice();
      const lastIdx = messages.length - 1;
      if (lastIdx >= 1) {
        messages[lastIdx - 1] = {
          ...messages[lastIdx - 1],
          id: action.userMessageId,
        };
        messages[lastIdx] = {
          ...messages[lastIdx],
          id: action.assistantMessageId,
        };
      }
      return { ...state, messages };
    }

    case "STREAM_SEARCHING":
      return { ...state, searchingQuery: action.query };

    case "STREAM_DELTA": {
      const messages = state.messages.slice();
      const lastIdx = messages.length - 1;
      if (lastIdx >= 0 && messages[lastIdx].role === "ASSISTANT") {
        messages[lastIdx] = {
          ...messages[lastIdx],
          content: messages[lastIdx].content + action.text,
        };
      }
      return {
        ...state,
        messages,
        receivedFirstDelta: true,
        searchingQuery: null,
      };
    }

    case "STREAM_SOURCES": {
      const messages = state.messages.slice();
      const lastIdx = messages.length - 1;
      if (lastIdx >= 0 && messages[lastIdx].role === "ASSISTANT") {
        messages[lastIdx] = {
          ...messages[lastIdx],
          citations: action.citations,
        };
      }
      return { ...state, messages };
    }

    case "STREAM_END": {
      const messages = state.messages.slice();
      const lastIdx = messages.length - 1;
      if (lastIdx >= 1 && messages[lastIdx].role === "ASSISTANT") {
        messages[lastIdx - 1] = {
          ...messages[lastIdx - 1],
          status: "saved",
        };
        messages[lastIdx] = {
          ...messages[lastIdx],
          id: action.messageId,
          createdAt: action.createdAt,
          status: "saved",
        };
      }
      return {
        ...state,
        messages,
        quota: action.quota,
        isStreaming: false,
        receivedFirstDelta: false,
        searchingQuery: null,
        rateLimitedResetsAt: hasQuotaFor(action.quota)
          ? null
          : action.quota.resetsAt,
      };
    }

    case "STREAM_ABORTED": {
      if (state.receivedFirstDelta) {
        const messages = state.messages.slice();
        const lastIdx = messages.length - 1;
        if (lastIdx >= 0 && messages[lastIdx].role === "ASSISTANT") {
          messages[lastIdx] = {
            ...messages[lastIdx],
            status: "aborted",
            statusNote: "Jawaban dihentikan (tidak tersimpan)",
          };
        }
        return {
          ...state,
          messages,
          isStreaming: false,
          receivedFirstDelta: false,
          searchingQuery: null,
        };
      }

      return {
        ...state,
        messages: removeLastPendingPair(state.messages),
        isStreaming: false,
        receivedFirstDelta: false,
        searchingQuery: null,
        abortedNotice: "Permintaan dibatalkan (kuota dikembalikan).",
      };
    }

    case "STREAM_ERROR":
      return {
        ...state,
        messages: removeLastPendingPair(state.messages),
        isStreaming: false,
        receivedFirstDelta: false,
        searchingQuery: null,
        streamError: {
          message: action.message,
          retryContent: action.retryContent,
        },
      };

    case "RATE_LIMITED":
      return {
        ...state,
        messages: removeLastPendingPair(state.messages),
        isStreaming: false,
        receivedFirstDelta: false,
        searchingQuery: null,
        quota: action.quota ?? state.quota,
        rateLimitedResetsAt:
          action.quota?.resetsAt ??
          action.resetsAt ??
          state.quota?.resetsAt ??
          null,
      };

    case "SYNC_QUOTA":
      return {
        ...state,
        quota: action.quota,
        rateLimitedResetsAt: hasQuotaFor(action.quota)
          ? null
          : action.quota.resetsAt,
      };

    default:
      return state;
  }
}

export function extractRateLimitQuota(details: unknown): Quota | null {
  if (!details || typeof details !== "object") {
    return null;
  }
  const candidate = details as Record<string, unknown>;
  if (
    typeof candidate.used === "number" &&
    typeof candidate.limit === "number" &&
    typeof candidate.remaining === "number" &&
    typeof candidate.resetsAt === "string"
  ) {
    return {
      used: candidate.used,
      limit: candidate.limit,
      remaining: candidate.remaining,
      resetsAt: candidate.resetsAt,
      unlimited: candidate.unlimited === true,
    };
  }
  return null;
}
