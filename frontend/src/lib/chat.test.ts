import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chatReducer,
  createInitialChatState,
  extractRateLimitQuota,
  groupCitationsByKind,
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

  it("strips legacy full-width and numeric citation markers and collapses stray punctuation spacing", () => {
    const blocks = parseChatBlocks(
      [
        "Harga beras naik 【2†L1-L4】 , lalu stabil 【1†L19-L22】 .",
        "Apakah berdampak 【1】 ? Ya [1] ! Perhatikan [1, 2] ; rinciannya 【1†L4-L9】【1†L13-L16】 :",
        "- Poin **penting** [1] ; tetap akurat.",
        "1. Langkah **pertama** 【2†L1-L4】.",
      ].join("\n"),
    );

    assert.deepEqual(blocks, [
      {
        type: "paragraph",
        lines: [
          [{ type: "text", text: "Harga beras naik, lalu stabil." }],
          [
            {
              type: "text",
              text: "Apakah berdampak? Ya! Perhatikan; rinciannya:",
            },
          ],
        ],
      },
      {
        type: "unordered-list",
        items: [
          [
            { type: "text", text: "Poin " },
            { type: "strong", text: "penting" },
            { type: "text", text: "; tetap akurat." },
          ],
        ],
      },
      {
        type: "ordered-list",
        items: [
          [
            { type: "text", text: "Langkah " },
            { type: "strong", text: "pertama" },
            { type: "text", text: "." },
          ],
        ],
      },
    ]);
  });

  it("preserves non-citation brackets and unclosed streaming bold during sanitization", () => {
    const blocks = parseChatBlocks(
      [
        "[Update] Rapat pukul 14.00 [WIB] pada [1 Mei] **sedang berlangsung",
        "",
        "【1†L1-L4】 Awal baris setelah marker.",
      ].join("\n"),
    );

    assert.deepEqual(blocks, [
      {
        type: "paragraph",
        lines: [
          [
            {
              type: "text",
              text: "[Update] Rapat pukul 14.00 [WIB] pada [1 Mei] **sedang berlangsung",
            },
          ],
        ],
      },
      {
        type: "paragraph",
        lines: [[{ type: "text", text: "Awal baris setelah marker." }]],
      },
    ]);
  });

  it("returns empty blocks for marker-only legacy strings", () => {
    assert.deepEqual(parseChatBlocks("【1†L4-L9】【2】 [1, 2] "), []);
  });
});

describe("chatReducer", () => {
  const sampleQuota = {
    used: 1,
    limit: 10,
    remaining: 9,
    resetsAt: "2026-12-09T17:00:00.000Z",
    unlimited: false,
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
      message:
        "Gagal menghasilkan jawaban. Kuota pertanyaanmu telah dikembalikan.",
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

  it("reads a missing unlimited flag as false", () => {
    const quota = extractRateLimitQuota({
      used: 10,
      limit: 10,
      remaining: 0,
      resetsAt: "2026-12-09T17:00:00.000Z",
    });
    assert.equal(quota?.unlimited, false);
  });

  it("never marks an unlimited quota as rate limited", () => {
    const state = chatReducer(createInitialChatState(), {
      type: "SYNC_QUOTA",
      quota: { ...sampleQuota, remaining: 0, unlimited: true },
    });
    assert.equal(state.rateLimitedResetsAt, null);
  });
});

describe("chat web search", () => {
  it("groups citations by kind, reading a missing kind as a SourceArticle", () => {
    const legacy = {
      title: "Detik: BI Tahan Bunga",
      url: "https://detik.com/1",
    };
    const source = {
      kind: "SOURCE" as const,
      title: "ANTARA: Rupiah",
      url: "https://antaranews.com/2",
    };
    const web = {
      kind: "WEB" as const,
      title: "Kurs Rupiah Hari Ini",
      url: "https://www.kontan.co.id/kurs",
      siteName: "kontan.co.id",
    };

    assert.deepEqual(groupCitationsByKind([web, legacy, source]), {
      sources: [legacy, source],
      web: [web],
    });
    assert.deepEqual(groupCitationsByKind([legacy]), {
      sources: [legacy],
      web: [],
    });
    assert.deepEqual(groupCitationsByKind(null), { sources: [], web: [] });
  });

  function startSend() {
    return chatReducer(createInitialChatState(), {
      type: "SEND_START",
      tempUserId: "tu1",
      tempAssistantId: "ta1",
      content: "Benarkah rupiah menguat?",
      createdAt: "2026-12-14T05:00:00.000Z",
    });
  }

  it("tracks the searching query and clears it on the first delta", () => {
    let state = startSend();
    assert.equal(state.searchingQuery, null);
    state = chatReducer(state, {
      type: "STREAM_SEARCHING",
      query: "kurs rupiah",
    });
    assert.equal(state.searchingQuery, "kurs rupiah");
    state = chatReducer(state, { type: "STREAM_DELTA", text: "Rupiah" });
    assert.equal(state.searchingQuery, null);

    // A search can also start after some text has streamed.
    state = chatReducer(state, { type: "STREAM_SEARCHING", query: "BI rate" });
    assert.equal(state.searchingQuery, "BI rate");
    assert.equal(state.messages[1].content, "Rupiah");
  });

  it("clears the searching state on message_end and on error", () => {
    let state = chatReducer(startSend(), {
      type: "STREAM_SEARCHING",
      query: "kurs rupiah",
    });
    state = chatReducer(state, {
      type: "STREAM_END",
      messageId: "a1",
      createdAt: "2026-12-14T05:00:02.000Z",
      quota: {
        used: 1,
        limit: 10,
        remaining: 9,
        resetsAt: "2026-12-14T17:00:00.000Z",
        unlimited: false,
      },
    });
    assert.equal(state.searchingQuery, null);

    state = chatReducer(startSend(), {
      type: "STREAM_SEARCHING",
      query: "kurs rupiah",
    });
    state = chatReducer(state, {
      type: "STREAM_ERROR",
      message: "Gagal",
      retryContent: "Benarkah rupiah menguat?",
    });
    assert.equal(state.searchingQuery, null);
  });
});
