import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const { createCompletionMock } = vi.hoisted(() => ({
  createCompletionMock: vi.fn(),
}));

vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = {
      completions: {
        create: createCompletionMock,
      },
    };
  },
}));

import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import {
  createOpenRouterStoryChatAgent,
  MAX_ARTICLE_CONTEXT_CHARS,
  MAX_CHAT_HISTORY_MESSAGES,
  MAX_TOTAL_ARTICLES_CONTEXT_CHARS,
  type StoryChatAgent,
  type StoryChatStreamChunk,
  type StoryChatStreamInput,
} from "../src/lib/chat/openrouter.js";
import type { WebSearcher } from "../src/lib/factCheck/tavily.js";
import type { Logger } from "../src/lib/logger.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

const testDatabaseUrl = getTestDatabaseUrl();

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

function createFakeAuthVerifier(
  tokens: Record<string, AuthVerifyResult>,
): AuthVerifier {
  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      return tokens[token] ?? { ok: false, reason: "invalid" };
    },
  };
}

interface ParsedSseEvent {
  event: string;
  data: unknown;
}

function parseSseEvents(rawText: string): ParsedSseEvent[] {
  const blocks = rawText
    .replace(/\r\n/g, "\n")
    .split("\n\n")
    .map((b) => b.trim())
    .filter((b) => b.length > 0);

  return blocks.map((block) => {
    let event = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice("event:".length).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice("data:".length).trim());
      }
    }

    const joinedData = dataLines.join("\n");
    return {
      event,
      data: joinedData.length > 0 ? JSON.parse(joinedData) : null,
    };
  });
}

describe("Story ChatThread & Grounded SSE Streaming HTTP seam", () => {
  let prisma: PrismaClient;

  const userAId = "11111111-1111-4111-8111-111111111111";
  const userBId = "22222222-2222-4222-8222-222222222222";
  const fixedNow = new Date("2026-12-03T10:00:00.000Z");

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await seedCanonicalTopics(prisma);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  async function seedStoryWithArticles(options?: {
    articleTexts?: string[];
  }): Promise<{ storyId: string }> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "ekonomi" },
      select: { id: true },
    });

    const digest = await prisma.digest.create({
      data: { digestDate: "2026-12-03" },
    });

    const story = await prisma.story.create({
      data: {
        digestId: digest.id,
        topicId: topic.id,
        title: "Bank Indonesia Tahan Suku Bunga Acuan di Level 6 Persen",
        summary:
          "Rapat Dewan Gubernur Bank Indonesia memutuskan mempertahankan suku bunga acuan untuk menjaga stabilitas nilai tukar rupiah.",
        keyPoints: [
          "BI Rate bertahan di 6,00 persen",
          "Inflasi inti tetap terkendali dalam sasaran",
        ],
        perspectiveComparison: [
          {
            sourceName: "CNN Indonesia",
            angle: "Menyoroti dampak terhadap nilai tukar rupiah",
          },
          {
            sourceName: "Detik",
            angle: "Menekankan respons pelaku pasar modal domestik",
          },
        ],
        sourceCount: options?.articleTexts?.length ?? 2,
      },
      select: { id: true },
    });

    const texts = options?.articleTexts ?? [
      "Teks internal lengkap dari CNN Indonesia mengenai keputusan BI.",
      "Teks internal lengkap dari Detik mengenai respons IHSG.",
    ];

    await prisma.sourceArticle.createMany({
      data: texts.map((text, idx) => ({
        digestId: digest.id,
        storyId: story.id,
        sourceName: idx % 2 === 0 ? "CNN Indonesia" : "Detik",
        canonicalUrl: `https://example.com/news/${idx + 1}`,
        title: `Artikel Sumber ${idx + 1}`,
        extractedText: text,
        isExcerptOnly: false,
        publishedAt: new Date(
          Date.UTC(2026, 11, 3, 9, Math.max(0, 50 - idx), 0),
        ),
      })),
    });

    return { storyId: story.id };
  }

  describe("Slice 1: Auth, 404 & Empty Thread State", () => {
    it("rejects unauthenticated or invalid tokens with 401 UNAUTHORIZED and expired tokens with 401 TOKEN_EXPIRED", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "invalid-token": { ok: false, reason: "invalid" },
        "expired-token": { ok: false, reason: "expired" },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "unused" };
          },
        },
      });

      const missingGet = await request(app).get(
        `/api/v1/stories/${storyId}/chat`,
      );
      expect(missingGet.status).toBe(401);
      expect(missingGet.body.error.code).toBe("UNAUTHORIZED");

      const invalidPost = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer invalid-token")
        .send({ content: "Apa dampaknya?" });
      expect(invalidPost.status).toBe(401);
      expect(invalidPost.body.error.code).toBe("UNAUTHORIZED");

      const expiredGet = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer expired-token");
      expect(expiredGet.status).toBe(401);
      expect(expiredGet.body.error.code).toBe("TOKEN_EXPIRED");

      const expiredPost = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer expired-token")
        .send({ content: "Apa dampaknya?" });
      expect(expiredPost.status).toBe(401);
      expect(expiredPost.body.error.code).toBe("TOKEN_EXPIRED");
    });

    it("returns 404 NOT_FOUND when target Story does not exist", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "unused" };
          },
        },
      });

      const missingId = "99999999-9999-4999-8999-999999999999";

      const getRes = await request(app)
        .get(`/api/v1/stories/${missingId}/chat`)
        .set("Authorization", "Bearer token-a");
      expect(getRes.status).toBe(404);
      expect(getRes.body.error.code).toBe("NOT_FOUND");

      const postRes = await request(app)
        .post(`/api/v1/stories/${missingId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Apa intinya?" });
      expect(postRes.status).toBe(404);
      expect(postRes.body.error.code).toBe("NOT_FOUND");
    });

    it("GET /api/v1/stories/:id/chat returns 200 with threadId: null, messages: [], and current quota when no thread exists", async () => {
      const { storyId } = await seedStoryWithArticles();
      await prisma.user.create({
        data: { id: userAId, email: "a@example.com", displayName: "User A" },
      });
      await prisma.dailyQuota.create({
        data: { userId: userAId, dateWib: "2026-12-03", usedCount: 4 },
      });

      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 15,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "unused" };
          },
        },
      });

      const res = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: {
          threadId: null,
          messages: [],
          quota: {
            used: 4,
            limit: 15,
            remaining: 11,
            unlimited: false,
            resetsAt: "2026-12-03T17:00:00.000Z",
          },
        },
        error: null,
      });
    });
  });

  describe("Slice 2: Input Validation before SSE", () => {
    it("returns 400 VALIDATION_ERROR as JSON before opening SSE or calling agent for invalid content", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      let agentCalls = 0;
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        storyChatAgent: {
          async *streamReply() {
            agentCalls += 1;
            yield { type: "delta", text: "should not run" };
          },
        },
      });

      const invalidPayloads = [
        {},
        { content: "" },
        { content: "    " },
        { content: 123 },
        { content: "a".repeat(2001) },
      ];

      for (const payload of invalidPayloads) {
        const res = await request(app)
          .post(`/api/v1/stories/${storyId}/chat/messages`)
          .set("Authorization", "Bearer token-a")
          .send(payload);

        expect(res.status).toBe(400);
        expect(res.headers["content-type"]).toMatch(/application\/json/i);
        expect(res.body.success).toBe(false);
        expect(res.body.data).toBeNull();
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }

      expect(agentCalls).toBe(0);
      expect(await prisma.chatThread.count()).toBe(0);
      expect(await prisma.chatMessage.count()).toBe(0);
    });
  });

  describe("Slice 3: SSE Event Ordering, Grounding Inputs, Citations & Persistence", () => {
    it("streams ordered SSE events, persists USER/ASSISTANT messages & citations, isolates threads per user, and passes grounded inputs", async () => {
      const longText1 = `SENTINEL_ARTICLE_1_${"X".repeat(3500)}`;
      const longText2 = `SENTINEL_ARTICLE_2_${"Y".repeat(3500)}`;
      const longText3 = `SENTINEL_ARTICLE_3_${"Z".repeat(3500)}`;
      const longText4 = `SENTINEL_ARTICLE_4_${"W".repeat(3500)}`;
      const longText5 = `SENTINEL_ARTICLE_5_${"V".repeat(3500)}`;

      const { storyId } = await seedStoryWithArticles({
        articleTexts: [longText1, longText2, longText3, longText4, longText5],
      });

      const capturedInputs: StoryChatStreamInput[] = [];
      const fakeAgent: StoryChatAgent = {
        async *streamReply(
          input: StoryChatStreamInput,
        ): AsyncIterable<StoryChatStreamChunk> {
          capturedInputs.push(input);
          yield { type: "delta", text: "Berdasarkan laporan, " };
          yield { type: "delta", text: "BI menahan suku bunga di 6,00%." };
          yield {
            type: "citations",
            citations: [
              { title: "CNN Indonesia", url: "https://example.com/news/1" },
              {
                title: "Duplicate CNN",
                url: "https://example.com/news/1",
              },
              {
                title: "Bad Scheme",
                url: "javascript:alert(1)",
              },
              {
                title: "   ",
                url: "https://www.bi.go.id/id/publikasi",
              },
            ],
          };
        },
      };

      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
        "token-b": {
          ok: true,
          user: { id: userBId, email: "b@example.com", displayName: "User B" },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 15,
        now: () => fixedNow,
        storyChatAgent: fakeAgent,
      });

      const postRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Mengapa BI menahan suku bunga?" })
        .buffer(true);

      expect(postRes.status).toBe(200);
      expect(postRes.headers["content-type"]).toMatch(/text\/event-stream/i);
      expect(postRes.text).not.toContain("SENTINEL_ARTICLE_1_");

      const events = parseSseEvents(postRes.text);
      expect(events.map((e) => e.event)).toEqual([
        "message_start",
        "delta",
        "delta",
        "sources",
        "message_end",
      ]);

      const startPayload = events[0].data as {
        userMessageId: string;
        assistantMessageId: string;
      };
      expect(startPayload.userMessageId).toBeTruthy();
      expect(startPayload.assistantMessageId).toBeTruthy();

      expect(events[1].data).toEqual({ text: "Berdasarkan laporan, " });
      expect(events[2].data).toEqual({
        text: "BI menahan suku bunga di 6,00%.",
      });
      expect(events[3].data).toEqual({
        citations: [
          { title: "CNN Indonesia", url: "https://example.com/news/1" },
          {
            title: "https://www.bi.go.id/id/publikasi",
            url: "https://www.bi.go.id/id/publikasi",
          },
        ],
      });

      const endPayload = events[4].data as {
        messageId: string;
        createdAt: string;
        quota: unknown;
      };
      expect(endPayload.messageId).toBe(startPayload.assistantMessageId);
      expect(Number.isNaN(Date.parse(endPayload.createdAt))).toBe(false);
      expect(endPayload.quota).toEqual({
        used: 1,
        limit: 15,
        remaining: 14,
        unlimited: false,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      // Verify grounding inputs passed to StoryChatAgent
      expect(capturedInputs).toHaveLength(1);
      const agentInput = capturedInputs[0];
      expect(agentInput.systemInstruction.toLowerCase()).toContain("cite");
      expect(agentInput.systemInstruction.toLowerCase()).toContain(
        "tidak ditemukan",
      );
      expect(agentInput.userMessage).toBe("Mengapa BI menahan suku bunga?");
      expect(agentInput.history).toEqual([]);
      expect(agentInput.story.title).toContain("Bank Indonesia");
      expect(agentInput.story.keyPoints).toHaveLength(2);
      expect(agentInput.story.perspectiveComparison).toHaveLength(2);

      const totalArticleChars = agentInput.story.sourceArticles.reduce(
        (sum, a) => sum + (a.extractedText?.length ?? 0),
        0,
      );
      expect(totalArticleChars).toBeLessThanOrEqual(
        MAX_TOTAL_ARTICLES_CONTEXT_CHARS,
      );
      for (const article of agentInput.story.sourceArticles) {
        expect(article.extractedText?.length ?? 0).toBeLessThanOrEqual(
          MAX_ARTICLE_CONTEXT_CHARS,
        );
      }

      // Verify GET /chat returns persisted thread & ordered messages with isPinned: false
      const getUserARes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");

      expect(getUserARes.status).toBe(200);
      expect(getUserARes.body.data.threadId).toBeTruthy();
      expect(getUserARes.body.data.messages).toHaveLength(2);
      expect(getUserARes.body.data.messages[0]).toMatchObject({
        id: startPayload.userMessageId,
        role: "USER",
        content: "Mengapa BI menahan suku bunga?",
        citations: null,
        isPinned: false,
      });
      expect(getUserARes.body.data.messages[1]).toMatchObject({
        id: startPayload.assistantMessageId,
        role: "ASSISTANT",
        content: "Berdasarkan laporan, BI menahan suku bunga di 6,00%.",
        citations: [
          { title: "CNN Indonesia", url: "https://example.com/news/1" },
          {
            title: "https://www.bi.go.id/id/publikasi",
            url: "https://www.bi.go.id/id/publikasi",
          },
        ],
        isPinned: false,
      });

      // Verify second user has an isolated empty thread for the same Story
      const getUserBRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-b");

      expect(getUserBRes.status).toBe(200);
      expect(getUserBRes.body.data.threadId).toBeNull();
      expect(getUserBRes.body.data.messages).toEqual([]);
    });

    it("sends only the last 10 prior ChatMessages in chronological order to the agent", async () => {
      const { storyId } = await seedStoryWithArticles();
      await prisma.user.create({
        data: { id: userAId, email: "a@example.com", displayName: "User A" },
      });
      const thread = await prisma.chatThread.create({
        data: { userId: userAId, storyId },
      });

      for (let i = 1; i <= 12; i++) {
        await prisma.chatMessage.create({
          data: {
            threadId: thread.id,
            role: i % 2 === 1 ? "USER" : "ASSISTANT",
            content: `History message ${i}`,
          },
        });
      }

      const capturedInputs: StoryChatStreamInput[] = [];
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        storyChatAgent: {
          async *streamReply(input) {
            capturedInputs.push(input);
            yield { type: "delta", text: "Jawaban lanjutan." };
          },
        },
      });

      const res = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan ke-13" })
        .buffer(true);

      expect(res.status).toBe(200);
      expect(capturedInputs).toHaveLength(1);
      const history = capturedInputs[0].history;
      expect(history).toHaveLength(MAX_CHAT_HISTORY_MESSAGES);
      expect(history.map((m) => m.content)).toEqual([
        "History message 3",
        "History message 4",
        "History message 5",
        "History message 6",
        "History message 7",
        "History message 8",
        "History message 9",
        "History message 10",
        "History message 11",
        "History message 12",
      ]);
    });
  });

  describe("Slice 4: Pre-Stream & Mid-Stream LLM Error Handling", () => {
    it("emits SSE error event cleanly on mid-stream provider error without persisting any ChatMessage for the turn", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "Sebagian jawaban..." };
            throw new Error("Upstream LLM stream reset");
          },
        },
      });

      const res = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Apa dampaknya?" })
        .buffer(true);

      expect(res.status).toBe(200);
      const events = parseSseEvents(res.text);
      expect(events.map((e) => e.event)).toEqual([
        "message_start",
        "delta",
        "error",
      ]);
      expect(events[2].data).toEqual({
        code: "AI_PROVIDER_ERROR",
        message: "Failed to generate AI response",
      });

      const savedMessages = await prisma.chatMessage.findMany({
        orderBy: { sequence: "asc" },
      });
      expect(savedMessages).toHaveLength(0);
    });

    it("emits SSE error event cleanly when provider throws before first delta", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        storyChatAgent: {
          async *streamReply() {
            throw new Error("LLM API unavailable");
          },
        },
      });

      const res = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Apa dampaknya?" })
        .buffer(true);

      expect(res.status).toBe(200);
      const events = parseSseEvents(res.text);
      expect(events.map((e) => e.event)).toEqual(["message_start", "error"]);
      expect(events[1].data).toEqual({
        code: "AI_PROVIDER_ERROR",
        message: "Failed to generate AI response",
      });
    });
  });

  describe("Slice 5: Storyline Context & Empty Refusal Citations", () => {
    it("forwards whatsNew and previousStory summary without loading previousStory SourceArticles", async () => {
      const topic = await prisma.topic.findUniqueOrThrow({
        where: { slug: "ekonomi" },
        select: { id: true },
      });

      const prevDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });
      const prevStory = await prisma.story.create({
        data: {
          digestId: prevDigest.id,
          topicId: topic.id,
          title: "Judul Kemarin",
          summary: "Ringkasan kejadian kemarin.",
          keyPoints: ["Poin kemarin"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
        select: { id: true },
      });
      await prisma.sourceArticle.create({
        data: {
          digestId: prevDigest.id,
          storyId: prevStory.id,
          sourceName: "CNN Indonesia",
          canonicalUrl: "https://example.com/prev/1",
          title: "Artikel Kemarin",
          extractedText: "PREVIOUS_STORY_FULL_TEXT_SHOULD_NOT_LOAD",
          isExcerptOnly: false,
          publishedAt: new Date("2026-12-02T08:00:00.000Z"),
        },
      });

      const currentDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });
      const linkedStory = await prisma.story.create({
        data: {
          digestId: currentDigest.id,
          topicId: topic.id,
          title: "Judul Hari Ini",
          summary: "Ringkasan kejadian hari ini.",
          keyPoints: ["Poin hari ini"],
          perspectiveComparison: [],
          previousStoryId: prevStory.id,
          whatsNew: "BI resmi menahan suku bunga acuan.",
          sourceCount: 1,
        },
        select: { id: true },
      });
      await prisma.sourceArticle.create({
        data: {
          digestId: currentDigest.id,
          storyId: linkedStory.id,
          sourceName: "Detik",
          canonicalUrl: "https://example.com/curr/1",
          title: "Artikel Hari Ini",
          extractedText: "Teks hari ini.",
          isExcerptOnly: false,
          publishedAt: new Date("2026-12-03T08:00:00.000Z"),
        },
      });

      const standaloneStory = await prisma.story.create({
        data: {
          digestId: currentDigest.id,
          topicId: topic.id,
          title: "Judul Mandiri",
          summary: "Ringkasan mandiri.",
          keyPoints: ["Poin mandiri"],
          perspectiveComparison: [],
          sourceCount: 0,
        },
        select: { id: true },
      });

      const capturedInputs: StoryChatStreamInput[] = [];
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply(input) {
            capturedInputs.push(input);
            yield { type: "delta", text: "Perkembangan baru [1]." };
            yield { type: "citations", citations: [] };
          },
        },
      });

      const linkedRes = await request(app)
        .post(`/api/v1/stories/${linkedStory.id}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Apa yang baru dibanding kemarin?" })
        .buffer(true);
      expect(linkedRes.status).toBe(200);

      const standaloneRes = await request(app)
        .post(`/api/v1/stories/${standaloneStory.id}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Apa intinya?" })
        .buffer(true);
      expect(standaloneRes.status).toBe(200);

      expect(capturedInputs).toHaveLength(2);
      expect(capturedInputs[0].story.whatsNew).toBe(
        "BI resmi menahan suku bunga acuan.",
      );
      expect(capturedInputs[0].story.previousStory).toEqual({
        digestDate: "2026-12-02",
        title: "Judul Kemarin",
        summary: "Ringkasan kejadian kemarin.",
      });
      expect(capturedInputs[0].story.sourceArticles).toHaveLength(1);
      expect(JSON.stringify(capturedInputs[0].story)).not.toContain(
        "PREVIOUS_STORY_FULL_TEXT_SHOULD_NOT_LOAD",
      );

      expect(capturedInputs[1].story.whatsNew).toBeNull();
      expect(capturedInputs[1].story.previousStory).toBeNull();
    });

    it("emits and persists empty citations [] when the agent returns no citations on refusal", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            yield {
              type: "delta",
              text: "Informasi tersebut tidak ditemukan dalam sumber berita yang tersedia.",
            };
            yield { type: "citations", citations: [] };
          },
        },
      });

      const postRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Berapa target tahun 2030?" })
        .buffer(true);

      expect(postRes.status).toBe(200);
      const events = parseSseEvents(postRes.text);
      expect(events[0]?.event).toBe("message_start");
      expect(events.at(-2)?.event).toBe("sources");
      expect(events.at(-1)?.event).toBe("message_end");
      const middleEvents = events.slice(1, -2);
      expect(middleEvents.length).toBeGreaterThan(0);
      expect(middleEvents.every((e) => e.event === "delta")).toBe(true);
      expect(events[2].data).toEqual({ citations: [] });

      const getRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.messages).toHaveLength(2);
      expect(getRes.body.data.messages[0].citations).toBeNull();
      expect(getRes.body.data.messages[1].citations).toEqual([]);
    });
  });

  describe("Slice 6: Real OpenRouter Adapter Clean Streaming, Citation Recovery & Quota Refund", () => {
    beforeEach(() => {
      createCompletionMock.mockReset();
    });

    it("streams clean deltas and populated sources from chunk-split 【2 + †L1-L4】 + . and persists clean ChatMessage + citations via GET", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      async function* fakeOpenRouterStream() {
        yield {
          choices: [{ delta: { content: "BI menahan suku bunga 【2" } }],
        };
        yield { choices: [{ delta: { content: "†L1-L4】" } }] };
        yield { choices: [{ delta: { content: "." } }] };
      }
      createCompletionMock.mockResolvedValueOnce(fakeOpenRouterStream());

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        now: () => fixedNow,
        storyChatAgent: createOpenRouterStoryChatAgent(
          "test-key",
          "openai/gpt-oss-120b",
          silentLogger,
        ),
      });

      const postRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Bagaimana respons pasar?" })
        .buffer(true);

      expect(postRes.status).toBe(200);
      const events = parseSseEvents(postRes.text);
      expect(events[0]?.event).toBe("message_start");
      expect(events.at(-2)?.event).toBe("sources");
      expect(events.at(-1)?.event).toBe("message_end");
      const middleEvents = events.slice(1, -2);
      expect(middleEvents.length).toBeGreaterThan(0);
      expect(middleEvents.every((e) => e.event === "delta")).toBe(true);

      const streamedText = events
        .filter((e) => e.event === "delta")
        .map((e) => (e.data as { text: string }).text)
        .join("");
      expect(streamedText).toBe("BI menahan suku bunga.");

      const sourcesEvent = events.find((e) => e.event === "sources");
      expect(sourcesEvent?.data).toEqual({
        citations: [
          {
            title: "Detik: Artikel Sumber 2",
            url: "https://example.com/news/2",
          },
        ],
      });

      const getRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");

      expect(getRes.status).toBe(200);
      expect(getRes.body.data.messages).toHaveLength(2);
      expect(getRes.body.data.messages[1].content).toBe(
        "BI menahan suku bunga.",
      );
      expect(getRes.body.data.messages[1].citations).toEqual([
        {
          title: "Detik: Artikel Sumber 2",
          url: "https://example.com/news/2",
        },
      ]);
    });

    it("emits message_start + error with zero deltas/sources, persists 0 messages, and refunds DailyQuota on marker-only stream", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      async function* markerOnlyStream() {
        yield { choices: [{ delta: { content: "【1†L1-L4】" } }] };
        yield { choices: [{ delta: { content: " [2] " } }] };
      }
      createCompletionMock.mockResolvedValueOnce(markerOnlyStream());

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 5,
        now: () => fixedNow,
        storyChatAgent: createOpenRouterStoryChatAgent(
          "test-key",
          "openai/gpt-oss-120b",
          silentLogger,
        ),
      });

      const postRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Apa intinya?" })
        .buffer(true);

      expect(postRes.status).toBe(200);
      const events = parseSseEvents(postRes.text);
      expect(events.map((e) => e.event)).toEqual(["message_start", "error"]);
      expect(events[1].data).toEqual({
        code: "AI_PROVIDER_ERROR",
        message: "Failed to generate AI response",
      });

      const savedMessages = await prisma.chatMessage.findMany({
        orderBy: { sequence: "asc" },
      });
      expect(savedMessages).toHaveLength(0);

      const getRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.quota.remaining).toBe(5);
      expect(getRes.body.data.quota.used).toBe(0);
    });
  });

  describe("Slice 7: Web search in Story chat (ADR-0012)", () => {
    const tokenA = {
      "token-a": {
        ok: true as const,
        user: { id: userAId, email: "a@example.com", displayName: "User A" },
      },
    };

    beforeEach(() => {
      createCompletionMock.mockReset();
    });

    it("streams a searching event, persists SOURCE + WEB citations, returns them via GET, and spends one quota unit", async () => {
      const { storyId } = await seedStoryWithArticles();
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier(tokenA),
        dailyQuotaLimit: 5,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "searching", query: "kurs rupiah hari ini" };
            yield { type: "searching", query: "BI rate Desember" };
            yield { type: "delta", text: "Rupiah menguat tipis." };
            yield {
              type: "citations",
              citations: [
                {
                  title: "CNN Indonesia: Artikel Sumber 1",
                  url: "https://example.com/news/1",
                },
                {
                  kind: "WEB",
                  title: "Kurs Rupiah Hari Ini",
                  url: "https://www.kontan.co.id/kurs",
                  siteName: "kontan.co.id",
                },
              ],
            };
          },
        },
      });

      const postRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Benarkah rupiah menguat hari ini?" })
        .buffer(true);

      expect(postRes.status).toBe(200);
      const events = parseSseEvents(postRes.text);
      expect(events.map((e) => e.event)).toEqual([
        "message_start",
        "searching",
        "searching",
        "delta",
        "sources",
        "message_end",
      ]);
      expect(events[1].data).toEqual({ query: "kurs rupiah hari ini" });
      expect(events[2].data).toEqual({ query: "BI rate Desember" });

      const expectedCitations = [
        {
          title: "CNN Indonesia: Artikel Sumber 1",
          url: "https://example.com/news/1",
        },
        {
          kind: "WEB",
          title: "Kurs Rupiah Hari Ini",
          url: "https://www.kontan.co.id/kurs",
          siteName: "kontan.co.id",
        },
      ];
      expect(events[4].data).toEqual({ citations: expectedCitations });
      expect((events[5].data as { quota: { used: number } }).quota.used).toBe(
        1,
      );

      const saved = await prisma.chatMessage.findMany({
        where: { role: "ASSISTANT" },
        select: { citations: true },
      });
      expect(saved).toEqual([{ citations: expectedCitations }]);

      const getRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.messages[1].citations).toEqual(expectedCitations);
      expect(getRes.body.data.quota).toMatchObject({ used: 1, remaining: 4 });
    });

    it("still loads legacy citation rows that have no kind", async () => {
      const { storyId } = await seedStoryWithArticles();
      await prisma.user.create({
        data: { id: userAId, email: "a@example.com", displayName: "User A" },
      });
      const thread = await prisma.chatThread.create({
        data: { userId: userAId, storyId },
        select: { id: true },
      });
      const legacyCitations = [
        {
          title: "CNN Indonesia: Artikel Sumber 1",
          url: "https://example.com/news/1",
        },
      ];
      await prisma.chatMessage.create({
        data: { threadId: thread.id, role: "USER", content: "Apa intinya?" },
      });
      await prisma.chatMessage.create({
        data: {
          threadId: thread.id,
          role: "ASSISTANT",
          content: "BI menahan suku bunga.",
          citations: legacyCitations,
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier(tokenA),
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "unused" };
          },
        },
      });

      const getRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.messages).toHaveLength(2);
      expect(getRes.body.data.messages[1].citations).toEqual(legacyCitations);
    });

    it("runs the real adapter tool loop with a fake WebSearcher end to end", async () => {
      const { storyId } = await seedStoryWithArticles();
      const searchedQueries: string[] = [];
      const webSearcher: WebSearcher = {
        async search(query) {
          searchedQueries.push(query);
          return [
            {
              title: "Kurs Rupiah Hari Ini",
              url: "https://www.kontan.co.id/kurs",
              snippet: "Rupiah ditutup menguat.",
              siteName: "kontan.co.id",
            },
          ];
        },
      };

      async function* toolCallTurn() {
        yield {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: "call-1",
                    type: "function",
                    function: {
                      name: "web_search",
                      arguments: JSON.stringify({ query: "kurs rupiah" }),
                    },
                  },
                ],
              },
            },
          ],
        };
      }
      async function* answerTurn() {
        yield {
          choices: [{ delta: { content: "Rupiah ditutup menguat [3]." } }],
        };
        yield {
          choices: [{ delta: { content: " BI menahan suku bunga [1]." } }],
        };
      }
      createCompletionMock
        .mockResolvedValueOnce(toolCallTurn())
        .mockResolvedValueOnce(answerTurn());

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier(tokenA),
        dailyQuotaLimit: 5,
        now: () => fixedNow,
        storyChatAgent: createOpenRouterStoryChatAgent(
          "test-key",
          "openai/gpt-oss-120b",
          silentLogger,
          { webSearcher, maxWebSearches: 2 },
        ),
      });

      const postRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Benarkah rupiah menguat?" })
        .buffer(true);

      expect(postRes.status).toBe(200);
      const events = parseSseEvents(postRes.text);
      const eventNames = events.map((e) => e.event);
      expect(eventNames.slice(0, 2)).toEqual(["message_start", "searching"]);
      expect(eventNames.slice(-2)).toEqual(["sources", "message_end"]);
      const deltas = events.filter((e) => e.event === "delta");
      expect(deltas.length).toBe(eventNames.length - 4);
      expect(searchedQueries).toEqual(["kurs rupiah"]);
      expect(
        deltas.map((e) => (e.data as { text: string }).text).join(""),
      ).toBe("Rupiah ditutup menguat. BI menahan suku bunga.");
      expect(events.at(-2)?.data).toEqual({
        citations: [
          {
            title: "CNN Indonesia: Artikel Sumber 1",
            url: "https://example.com/news/1",
          },
          {
            kind: "WEB",
            title: "Kurs Rupiah Hari Ini",
            url: "https://www.kontan.co.id/kurs",
            siteName: "kontan.co.id",
          },
        ],
      });

      const getRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");
      expect(getRes.body.data.messages[1].citations[1]).toMatchObject({
        kind: "WEB",
        siteName: "kontan.co.id",
      });
      expect(getRes.body.data.quota).toMatchObject({ used: 1, remaining: 4 });
    });
  });
});
