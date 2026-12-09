import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chatReducer,
  createInitialChatState,
  extractRateLimitQuota,
  parseChatBlocks,
  parseInlineRuns,
} from "./chatHelpers.ts";

describe("chatHelpers formatter", () => {
  it("parses bold spans and leaves unclosed markers or HTML literal", () => {
    assert.deepEqual(parseInlineRuns("Dampak **kebijakan baru** <script>"), [
      { type: "text", text: "Dampak " },
      { type: "strong", text: "kebijakan baru" },
      { type: "text", text: " <script>" },
    ]);

    assert.deepEqual(parseInlineRuns("Sedang **mengetik"), [
      { type: "text", text: "Sedang **mengetik" },
    ]);
  });

  it("parses paragraphs, unordered lists, and ordered lists", () => {
    const blocks = parseChatBlocks(
      [
        "Ringkasan singkat.",
        "",
        "- Poin pertama",
        "- Poin **kedua**",
        "",
        "1. Langkah satu",
        "2. Langkah dua",
      ].join("\n"),
    );

    assert.equal(blocks.length, 3);
    assert.equal(blocks[0].type, "paragraph");
    assert.equal(blocks[1].type, "unordered-list");
    assert.equal(blocks[2].type, "ordered-list");
    if (blocks[1].type === "unordered-list") {
      assert.equal(blocks[1].items.length, 2);
    }
    if (blocks[2].type === "ordered-list") {
      assert.equal(blocks[2].items.length, 2);
    }
  });
});

describe("chatReducer", () => {
  const sampleQuota = {
    used: 1,
    limit: 10,
    remaining: 9,
    resetsAt: "2026-12-09T17:00:00.000Z",
  };

  it("handles full SSE streaming lifecycle", () => {
    let state = createInitialChatState();
    state = chatReducer(state, {
      type: "LOAD_SUCCESS",
      storyId: "s1",
      threadId: null,
      messages: [],
      quota: { ...sampleQuota, used: 0, remaining: 10 },
    });

    state = chatReducer(state, {
      type: "SEND_START",
      tempUserId: "tu1",
      tempAssistantId: "ta1",
      content: "Apa dampaknya?",
      createdAt: "2026-12-09T05:00:00.000Z",
    });
    assert.equal(state.isStreaming, true);
    assert.equal(state.messages.length, 2);

    state = chatReducer(state, {
      type: "STREAM_START",
      userMessageId: "u1",
      assistantMessageId: "a1",
    });
    state = chatReducer(state, { type: "STREAM_DELTA", text: "Harga " });
    state = chatReducer(state, { type: "STREAM_DELTA", text: "stabil." });
    state = chatReducer(state, {
      type: "STREAM_SOURCES",
      citations: [{ title: "ANTARA", url: "https://antaranews.com/1" }],
    });
    state = chatReducer(state, {
      type: "STREAM_END",
      messageId: "a1",
      createdAt: "2026-12-09T05:00:02.000Z",
      quota: sampleQuota,
    });

    assert.equal(state.isStreaming, false);
    assert.equal(state.messages[1].content, "Harga stabil.");
    assert.equal(state.messages[1].citations?.length, 1);
    assert.equal(state.messages[1].status, "saved");
    assert.equal(state.quota?.remaining, 9);
  });

  it("marks partial reply as aborted and unsaved when aborted after first delta", () => {
    let state = createInitialChatState();
    state = chatReducer(state, {
      type: "SEND_START",
      tempUserId: "tu1",
      tempAssistantId: "ta1",
      content: "Tanya",
      createdAt: "2026-12-09T05:00:00.000Z",
    });
    state = chatReducer(state, { type: "STREAM_DELTA", text: "Sebagian..." });
    state = chatReducer(state, { type: "STREAM_ABORTED" });

    assert.equal(state.isStreaming, false);
    assert.equal(state.messages.length, 2);
    assert.equal(state.messages[1].status, "aborted");
    assert.equal(
      state.messages[1].statusNote,
      "Jawaban dihentikan (tidak tersimpan)",
    );

    state = chatReducer(state, { type: "SYNC_QUOTA", quota: sampleQuota });
    assert.equal(state.messages.length, 2);
    assert.equal(state.quota?.remaining, 9);
  });

  it("removes pending pair when aborted before first delta or on SSE error", () => {
    let state = createInitialChatState();
    state = chatReducer(state, {
      type: "SEND_START",
      tempUserId: "tu1",
      tempAssistantId: "ta1",
      content: "Pertanyaan",
      createdAt: "2026-12-09T05:00:00.000Z",
    });
    state = chatReducer(state, { type: "STREAM_ABORTED" });
    assert.equal(state.messages.length, 0);
    assert.ok(state.abortedNotice);

    state = chatReducer(state, {
      type: "SEND_START",
      tempUserId: "tu2",
      tempAssistantId: "ta2",
      content: "Ulang",
      createdAt: "2026-12-09T05:01:00.000Z",
    });
    state = chatReducer(state, {
      type: "STREAM_ERROR",
      message: "Gagal menghasilkan jawaban. Kuota pertanyaanmu telah dikembalikan.",
      retryContent: "Ulang",
    });
    assert.equal(state.messages.length, 0);
    assert.equal(state.streamError?.retryContent, "Ulang");
  });

  it("extracts rate limit quota details", () => {
    const quota = extractRateLimitQuota({
      used: 10,
      limit: 10,
      remaining: 0,
      resetsAt: "2026-12-09T17:00:00.000Z",
    });
    assert.equal(quota?.remaining, 0);
    assert.equal(extractRateLimitQuota(null), null);
  });
});
