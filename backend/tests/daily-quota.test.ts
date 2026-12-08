import http from "node:http";
import type { AddressInfo } from "node:net";
import dotenv from "dotenv";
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
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { StoryChatAgent } from "../src/lib/chat/openrouter.js";
import type { Logger } from "../src/lib/logger.js";

dotenv.config({ path: ".env.test" });

const testDatabaseUrl = process.env["DATABASE_URL"];
if (!testDatabaseUrl || !testDatabaseUrl.endsWith("_test")) {
  throw new Error(
    `Refusing to run integration tests without a *_test DATABASE_URL (got: ${testDatabaseUrl ?? "undefined"})`,
  );
}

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

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.chatMessage.deleteMany();
  await prisma.chatThread.deleteMany();
  await prisma.sourceArticle.deleteMany();
  await prisma.story.deleteMany();
  await prisma.digest.deleteMany();
  await prisma.dailyQuota.deleteMany();
  await prisma.userTopic.deleteMany();
  await prisma.user.deleteMany();
  await prisma.topic.deleteMany();
}

describe("DailyQuota Enforcement, Burst Protection & Refund HTTP seam", () => {
  let prisma: PrismaClient;

  const userAId = "11111111-1111-4111-8111-111111111111";
  const userBId = "22222222-2222-4222-8222-222222222222";
  const fixedNow = new Date("2026-12-03T10:00:00.000Z");

  beforeAll(() => {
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

  async function seedStoryWithArticles(): Promise<{ storyId: string }> {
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
        title: "Bank Indonesia Tahan Suku Bunga Acuan",
        summary: "BI mempertahankan suku bunga acuan.",
        keyPoints: ["BI Rate bertahan di 6,00 persen"],
        perspectiveComparison: [
          { sourceName: "CNN Indonesia", angle: "Fokus nilai tukar rupiah" },
        ],
        sourceCount: 1,
      },
      select: { id: true },
    });

    await prisma.sourceArticle.create({
      data: {
        digestId: digest.id,
        storyId: story.id,
        sourceName: "CNN Indonesia",
        canonicalUrl: "https://example.com/news/1",
        title: "Artikel Sumber 1",
        extractedText: "Teks internal artikel sumber.",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T09:00:00.000Z"),
      },
    });

    return { storyId: story.id };
  }

  describe("Slice 1: Atomic Quota Reservation, Live Quota Sync & 429 RATE_LIMITED", () => {
    it("reserves quota atomically, updates live quota across endpoints, and returns 429 RATE_LIMITED JSON when exhausted", async () => {
      const { storyId } = await seedStoryWithArticles();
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

      let agentCalls = 0;
      const storyChatAgent: StoryChatAgent = {
        async *streamReply() {
          agentCalls += 1;
          yield { type: "delta", text: "Jawaban terverifikasi." };
        },
      };

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 2,
        now: () => fixedNow,
        storyChatAgent,
      });

      // 1st request succeeds -> used: 1, remaining: 1
      const res1 = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan 1" })
        .buffer(true);

      expect(res1.status).toBe(200);
      const events1 = parseSseEvents(res1.text);
      const end1 = events1.find((e) => e.event === "message_end")?.data as {
        quota: unknown;
      };
      expect(end1.quota).toEqual({
        used: 1,
        limit: 2,
        remaining: 1,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      // 2nd request succeeds -> used: 2, remaining: 0
      const res2 = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan 2" })
        .buffer(true);

      expect(res2.status).toBe(200);
      const events2 = parseSseEvents(res2.text);
      const end2 = events2.find((e) => e.event === "message_end")?.data as {
        quota: unknown;
      };
      expect(end2.quota).toEqual({
        used: 2,
        limit: 2,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      // Live quota on GET /stories/:id/chat and GET /users/me
      const [chatGet, meGet] = await Promise.all([
        request(app)
          .get(`/api/v1/stories/${storyId}/chat`)
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(chatGet.status).toBe(200);
      expect(chatGet.body.data.quota).toEqual({
        used: 2,
        limit: 2,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });
      expect(meGet.status).toBe(200);
      expect(meGet.body.data.quota).toEqual({
        used: 2,
        limit: 2,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      // 3rd request -> 429 RATE_LIMITED JSON (not SSE)
      const res3 = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan 3" });

      expect(res3.status).toBe(429);
      expect(res3.headers["content-type"]).toMatch(/application\/json/i);
      expect(res3.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "RATE_LIMITED",
          message: "Daily AI chat quota exceeded",
          details: {
            limit: 2,
            used: 2,
            remaining: 0,
            resetsAt: "2026-12-03T17:00:00.000Z",
          },
        },
      });

      expect(agentCalls).toBe(2);
      // 2 user messages + 2 assistant messages = 4 messages total (no 5th message)
      expect(await prisma.chatMessage.count()).toBe(4);

      // User B is unaffected
      const resB = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-b")
        .send({ content: "Pertanyaan User B" })
        .buffer(true);

      expect(resB.status).toBe(200);
      const eventsB = parseSseEvents(resB.text);
      const endB = eventsB.find((e) => e.event === "message_end")?.data as {
        quota: unknown;
      };
      expect(endB.quota).toEqual({
        used: 1,
        limit: 2,
        remaining: 1,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });
    });

    it("rejects immediately with 429 RATE_LIMITED when dailyQuotaLimit is 0 without creating ChatThread", async () => {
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
        dailyQuotaLimit: 0,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            agentCalls += 1;
            yield { type: "delta", text: "unused" };
          },
        },
      });

      const res = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan" });

      expect(res.status).toBe(429);
      expect(res.headers["content-type"]).toMatch(/application\/json/i);
      expect(res.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "RATE_LIMITED",
          message: "Daily AI chat quota exceeded",
          details: {
            limit: 0,
            used: 0,
            remaining: 0,
            resetsAt: "2026-12-03T17:00:00.000Z",
          },
        },
      });
      expect(agentCalls).toBe(0);
      expect(await prisma.chatThread.count()).toBe(0);
    });

    it("respects DAILY_QUOTA_LIMIT env var when deps.dailyQuotaLimit is omitted", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      const prevEnv = process.env["DAILY_QUOTA_LIMIT"];
      process.env["DAILY_QUOTA_LIMIT"] = "1";
      try {
        const app = createApp({
          prisma,
          logger: silentLogger,
          authVerifier,
          now: () => fixedNow,
          storyChatAgent: {
            async *streamReply() {
              yield { type: "delta", text: "OK" };
            },
          },
        });

        const first = await request(app)
          .post(`/api/v1/stories/${storyId}/chat/messages`)
          .set("Authorization", "Bearer token-a")
          .send({ content: "Pertanyaan 1" })
          .buffer(true);

        expect(first.status).toBe(200);

        const second = await request(app)
          .post(`/api/v1/stories/${storyId}/chat/messages`)
          .set("Authorization", "Bearer token-a")
          .send({ content: "Pertanyaan 2" });

        expect(second.status).toBe(429);
        expect(second.body.error.code).toBe("RATE_LIMITED");
        expect(second.body.error.details).toEqual({
          limit: 1,
          used: 1,
          remaining: 0,
          resetsAt: "2026-12-03T17:00:00.000Z",
        });
      } finally {
        if (prevEnv === undefined) {
          delete process.env["DAILY_QUOTA_LIMIT"];
        } else {
          process.env["DAILY_QUOTA_LIMIT"] = prevEnv;
        }
      }
    });
  });

  describe("Slice 2: Concurrent Burst Protection", () => {
    it("allows at most 1 request through when 1 unit remains on an existing DailyQuota row under concurrent burst", async () => {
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

      let agentCalls = 0;
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 5,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            agentCalls += 1;
            await new Promise((resolve) => setTimeout(resolve, 30));
            yield { type: "delta", text: "Satu-satunya jawaban." };
          },
        },
      });

      const responses = await Promise.all(
        Array.from({ length: 6 }, (_, idx) =>
          request(app)
            .post(`/api/v1/stories/${storyId}/chat/messages`)
            .set("Authorization", "Bearer token-a")
            .send({ content: `Burst ${idx + 1}` })
            .buffer(true),
        ),
      );

      const okResponses = responses.filter((r) => r.status === 200);
      const rateLimitedResponses = responses.filter((r) => r.status === 429);

      expect(okResponses).toHaveLength(1);
      expect(rateLimitedResponses).toHaveLength(5);

      const okEvents = parseSseEvents(okResponses[0].text);
      const endData = okEvents.find((e) => e.event === "message_end")?.data as {
        quota: unknown;
      };
      expect(endData.quota).toEqual({
        used: 5,
        limit: 5,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      for (const rejected of rateLimitedResponses) {
        expect(rejected.headers["content-type"]).toMatch(/application\/json/i);
        expect(rejected.body).toEqual({
          success: false,
          data: null,
          error: {
            code: "RATE_LIMITED",
            message: "Daily AI chat quota exceeded",
            details: {
              limit: 5,
              used: 5,
              remaining: 0,
              resetsAt: "2026-12-03T17:00:00.000Z",
            },
          },
        });
      }

      expect(agentCalls).toBe(1);
      const quotaRow = await prisma.dailyQuota.findUniqueOrThrow({
        where: { userId_dateWib: { userId: userAId, dateWib: "2026-12-03" } },
      });
      expect(quotaRow.usedCount).toBe(5);
    });

    it("handles concurrent first-ever burst on a fresh WIB day with dailyQuotaLimit: 1 without race over-consumption", async () => {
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
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            agentCalls += 1;
            await new Promise((resolve) => setTimeout(resolve, 30));
            yield { type: "delta", text: "Jawaban tunggal." };
          },
        },
      });

      const responses = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          request(app)
            .post(`/api/v1/stories/${storyId}/chat/messages`)
            .set("Authorization", "Bearer token-a")
            .send({ content: `Fresh burst ${idx + 1}` })
            .buffer(true),
        ),
      );

      const okResponses = responses.filter((r) => r.status === 200);
      const rateLimitedResponses = responses.filter((r) => r.status === 429);

      expect(okResponses).toHaveLength(1);
      expect(rateLimitedResponses).toHaveLength(4);
      expect(agentCalls).toBe(1);

      const quotaRow = await prisma.dailyQuota.findUniqueOrThrow({
        where: { userId_dateWib: { userId: userAId, dateWib: "2026-12-03" } },
      });
      expect(quotaRow.usedCount).toBe(1);
    });
  });

  describe("Slice 3: Automatic Refund on Pre-Stream, Mid-Stream, Empty & Rollover Failures", () => {
    it("refunds reserved DailyQuota on pre-stream async throw so retry succeeds", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      let shouldFail = true;
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            if (shouldFail) {
              throw new Error("LLM API unavailable");
            }
            yield { type: "delta", text: "Berhasil setelah retry." };
          },
        },
      });

      const failRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan gagal pre-stream" })
        .buffer(true);

      expect(failRes.status).toBe(200);
      const failEvents = parseSseEvents(failRes.text);
      expect(failEvents.map((e) => e.event)).toEqual([
        "message_start",
        "error",
      ]);

      const [meRes, chatRes] = await Promise.all([
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get(`/api/v1/stories/${storyId}/chat`)
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(meRes.body.data.quota).toEqual({
        used: 0,
        limit: 1,
        remaining: 1,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });
      expect(chatRes.body.data.quota).toEqual({
        used: 0,
        limit: 1,
        remaining: 1,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      shouldFail = false;
      const retryRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan retry" })
        .buffer(true);

      expect(retryRes.status).toBe(200);
      const retryEvents = parseSseEvents(retryRes.text);
      const endData = retryEvents.find((e) => e.event === "message_end")
        ?.data as {
        quota: unknown;
      };
      expect(endData.quota).toEqual({
        used: 1,
        limit: 1,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });
    });

    it("refunds reserved DailyQuota when streamReply throws synchronously before returning an AsyncIterable", async () => {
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
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          streamReply() {
            throw new Error("Missing OPENROUTER_API_KEY environment variable");
          },
        },
      });

      const res = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan sync throw" })
        .buffer(true);

      expect(res.status).toBe(200);
      const events = parseSseEvents(res.text);
      expect(events.map((e) => e.event)).toEqual(["message_start", "error"]);

      const meRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(meRes.body.data.quota.used).toBe(0);
      expect(meRes.body.data.quota.remaining).toBe(1);
    });

    it("refunds reserved DailyQuota on mid-stream throw after partial delta so follow-up succeeds", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      let shouldFail = true;
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            if (shouldFail) {
              yield { type: "delta", text: "Sebagian jawaban..." };
              throw new Error("Upstream LLM stream reset");
            }
            yield { type: "delta", text: "Jawaban penuh." };
          },
        },
      });

      const failRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan mid-stream fail" })
        .buffer(true);

      expect(failRes.status).toBe(200);
      const events = parseSseEvents(failRes.text);
      expect(events.map((e) => e.event)).toEqual([
        "message_start",
        "delta",
        "error",
      ]);

      const [meRes, chatRes] = await Promise.all([
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get(`/api/v1/stories/${storyId}/chat`)
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(meRes.body.data.quota.used).toBe(0);
      expect(meRes.body.data.quota.remaining).toBe(1);
      expect(chatRes.body.data.quota.used).toBe(0);
      expect(chatRes.body.data.quota.remaining).toBe(1);

      shouldFail = false;
      const retryRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan berikutnya" })
        .buffer(true);

      expect(retryRes.status).toBe(200);
      const retryEvents = parseSseEvents(retryRes.text);
      expect(retryEvents.map((e) => e.event)).toEqual([
        "message_start",
        "delta",
        "sources",
        "message_end",
      ]);
    });

    it("refunds reserved DailyQuota when the LLM yields empty response", async () => {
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
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            // yields nothing
          },
        },
      });

      const res = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan empty response" })
        .buffer(true);

      expect(res.status).toBe(200);
      const events = parseSseEvents(res.text);
      expect(events.map((e) => e.event)).toEqual(["message_start", "error"]);

      const meRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(meRes.body.data.quota.used).toBe(0);
      expect(meRes.body.data.quota.remaining).toBe(1);
    });

    it("refunds the reserved dateWib row even when WIB midnight rolls over mid-failing-stream", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      let currentNow = new Date("2026-12-03T16:59:59.000Z"); // 2026-12-03 23:59:59 WIB
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 1,
        now: () => currentNow,
        storyChatAgent: {
          async *streamReply() {
            currentNow = new Date("2026-12-03T17:00:01.000Z"); // 2026-12-04 00:00:01 WIB
            throw new Error("Stream failed right after midnight WIB");
          },
        },
      });

      const res = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan lintas tengah malam" })
        .buffer(true);

      expect(res.status).toBe(200);
      const events = parseSseEvents(res.text);
      expect(events.map((e) => e.event)).toEqual(["message_start", "error"]);

      const oldDayQuota = await prisma.dailyQuota.findUniqueOrThrow({
        where: { userId_dateWib: { userId: userAId, dateWib: "2026-12-03" } },
      });
      expect(oldDayQuota.usedCount).toBe(0);
    });
  });

  describe("Slice 4: WIB Date Boundary Rollover", () => {
    it("resets DailyQuota to used: 0 at 00:00 WIB (17:00 UTC) and isolates rows per dateWib", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      let currentNow = new Date("2026-12-03T16:59:59.000Z"); // 2026-12-03 23:59:59 WIB
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 1,
        now: () => currentNow,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "Jawaban valid." };
          },
        },
      });

      // 1st request at 23:59:59 WIB succeeds
      const resBefore = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan sebelum tengah malam" })
        .buffer(true);

      expect(resBefore.status).toBe(200);
      const beforeEvents = parseSseEvents(resBefore.text);
      const beforeEnd = beforeEvents.find((e) => e.event === "message_end")
        ?.data as { quota: unknown };
      expect(beforeEnd.quota).toEqual({
        used: 1,
        limit: 1,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      // 2nd request at 23:59:59 WIB returns 429 RATE_LIMITED
      const blockedBefore = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan kedua sebelum tengah malam" });

      expect(blockedBefore.status).toBe(429);
      expect(blockedBefore.body.error.code).toBe("RATE_LIMITED");
      expect(blockedBefore.body.error.details).toEqual({
        limit: 1,
        used: 1,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });

      // Roll over to 00:00:00 WIB (2026-12-03T17:00:00.000Z)
      currentNow = new Date("2026-12-03T17:00:00.000Z");

      const [meAfterRollover, chatAfterRollover] = await Promise.all([
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get(`/api/v1/stories/${storyId}/chat`)
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(meAfterRollover.status).toBe(200);
      expect(meAfterRollover.body.data.quota).toEqual({
        used: 0,
        limit: 1,
        remaining: 1,
        resetsAt: "2026-12-04T17:00:00.000Z",
      });
      expect(chatAfterRollover.status).toBe(200);
      expect(chatAfterRollover.body.data.quota).toEqual({
        used: 0,
        limit: 1,
        remaining: 1,
        resetsAt: "2026-12-04T17:00:00.000Z",
      });

      // Request on the new WIB day succeeds
      const resAfter = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan setelah tengah malam WIB" })
        .buffer(true);

      expect(resAfter.status).toBe(200);
      const afterEvents = parseSseEvents(resAfter.text);
      const afterEnd = afterEvents.find((e) => e.event === "message_end")
        ?.data as { quota: unknown };
      expect(afterEnd.quota).toEqual({
        used: 1,
        limit: 1,
        remaining: 0,
        resetsAt: "2026-12-04T17:00:00.000Z",
      });

      const quotaRows = await prisma.dailyQuota.findMany({
        where: { userId: userAId },
        orderBy: { dateWib: "asc" },
      });
      expect(quotaRows).toHaveLength(2);
      expect(quotaRows[0]).toMatchObject({
        dateWib: "2026-12-03",
        usedCount: 1,
      });
      expect(quotaRows[1]).toMatchObject({
        dateWib: "2026-12-04",
        usedCount: 1,
      });
    });
  });

  describe("Slice 5: Fair DailyQuota Refund on Client Abort & Post-Commit Failure", () => {
    function createDeferred<T = void>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    async function streamAndAbortOnEvent(options: {
      app: ReturnType<typeof createApp>;
      storyId: string;
      token: string;
      content: string;
      abortOnEvent: string;
    }): Promise<void> {
      const server = await new Promise<http.Server>((resolve) => {
        const srv = options.app.listen(0, "127.0.0.1", () => resolve(srv));
      });

      try {
        const { port } = server.address() as AddressInfo;
        const payload = JSON.stringify({ content: options.content });

        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = (err?: Error) => {
            if (settled) {
              return;
            }
            settled = true;
            if (err) {
              reject(err);
            } else {
              resolve();
            }
          };

          const clientReq = http.request(
            {
              host: "127.0.0.1",
              port,
              path: `/api/v1/stories/${options.storyId}/chat/messages`,
              method: "POST",
              headers: {
                Authorization: `Bearer ${options.token}`,
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload),
              },
            },
            (res) => {
              let buffer = "";
              res.setEncoding("utf8");
              res.on("data", (chunk: string) => {
                buffer += chunk;
                if (buffer.includes(`event: ${options.abortOnEvent}`)) {
                  clientReq.destroy();
                  finish();
                }
              });
              res.on("end", () => {
                finish(
                  new Error(
                    `Stream ended before seeing event: ${options.abortOnEvent}`,
                  ),
                );
              });
              res.on("close", () => finish());
              res.on("error", (err) => finish(err));
            },
          );

          clientReq.on("error", (err) => {
            if (!settled) {
              finish(err);
            }
          });

          clientReq.write(payload);
          clientReq.end();
        });
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    }

    it("does not refund DailyQuota and persists 0 ChatMessages when client aborts after receiving first delta", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      const agentFinished = createDeferred();
      const loggerErrorCalled = createDeferred();

      const app = createApp({
        prisma,
        logger: {
          ...silentLogger,
          error: () => {
            loggerErrorCalled.resolve();
          },
        },
        authVerifier,
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply(input) {
            try {
              yield { type: "delta", text: "Token pertama..." };
              await new Promise<never>((_resolve, reject) => {
                const abort = () => {
                  const err = new Error("Client aborted");
                  err.name = "AbortError";
                  reject(err);
                };
                if (input.signal?.aborted) {
                  abort();
                } else {
                  input.signal?.addEventListener("abort", abort, {
                    once: true,
                  });
                }
              });
            } finally {
              agentFinished.resolve();
            }
          },
        },
      });

      await streamAndAbortOnEvent({
        app,
        storyId,
        token: "token-a",
        content: "Pertanyaan abort setelah delta",
        abortOnEvent: "delta",
      });

      await agentFinished.promise;
      await Promise.race([
        loggerErrorCalled.promise,
        new Promise((resolve) => setTimeout(resolve, 150)),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 150));

      const [meRes, chatRes] = await Promise.all([
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get(`/api/v1/stories/${storyId}/chat`)
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.quota.used).toBe(1);
      expect(meRes.body.data.quota.remaining).toBe(0);
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.data.quota.used).toBe(1);
      expect(chatRes.body.data.messages).toEqual([]);
      expect(await prisma.chatMessage.count()).toBe(0);
    });

    it("refunds DailyQuota and persists 0 ChatMessages when client aborts before any delta is emitted", async () => {
      const { storyId } = await seedStoryWithArticles();
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userAId, email: "a@example.com", displayName: "User A" },
        },
      });

      const agentFinished = createDeferred();

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply(input) {
            try {
              await new Promise<never>((_resolve, reject) => {
                const abort = () => {
                  const err = new Error("Client aborted before delta");
                  err.name = "AbortError";
                  reject(err);
                };
                if (input.signal?.aborted) {
                  abort();
                } else {
                  input.signal?.addEventListener("abort", abort, {
                    once: true,
                  });
                }
              });
            } finally {
              agentFinished.resolve();
            }
          },
        },
      });

      await streamAndAbortOnEvent({
        app,
        storyId,
        token: "token-a",
        content: "Pertanyaan abort sebelum delta",
        abortOnEvent: "message_start",
      });

      await agentFinished.promise;

      const deadline = Date.now() + 2000;
      let meRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      while (meRes.body.data.quota.used !== 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
        meRes = await request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a");
      }

      const chatRes = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.quota.used).toBe(0);
      expect(meRes.body.data.quota.remaining).toBe(1);
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.data.quota.used).toBe(0);
      expect(chatRes.body.data.messages).toEqual([]);
      expect(await prisma.chatMessage.count()).toBe(0);
    });

    it("does not refund DailyQuota and preserves committed ChatMessages when a post-commit error occurs", async () => {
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
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "Jawaban tersimpan." };
            yield { type: "citations", citations: [] };
          },
        },
      });

      const findUniqueSpy = vi
        .spyOn(prisma.dailyQuota, "findUnique")
        .mockRejectedValueOnce(
          new Error("Simulated post-commit quota lookup failure"),
        );

      try {
        const postRes = await request(app)
          .post(`/api/v1/stories/${storyId}/chat/messages`)
          .set("Authorization", "Bearer token-a")
          .send({ content: "Pertanyaan gagal post-commit" })
          .buffer(true);

        expect(postRes.status).toBe(200);
        const events = parseSseEvents(postRes.text);
        expect(events.map((e) => e.event)).toEqual([
          "message_start",
          "delta",
          "sources",
          "error",
        ]);
      } finally {
        findUniqueSpy.mockRestore();
      }

      const [meRes, chatRes] = await Promise.all([
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get(`/api/v1/stories/${storyId}/chat`)
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.quota.used).toBe(1);
      expect(meRes.body.data.quota.remaining).toBe(0);
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.data.quota.used).toBe(1);
      expect(chatRes.body.data.messages).toHaveLength(2);
    });

    it("refunds DailyQuota and persists 0 ChatMessages on mid-stream provider error before commit", async () => {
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
        dailyQuotaLimit: 1,
        now: () => fixedNow,
        storyChatAgent: {
          async *streamReply() {
            yield { type: "delta", text: "Sebagian jawaban..." };
            throw new Error("Upstream provider timeout");
          },
        },
      });

      const postRes = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan timeout mid-stream" })
        .buffer(true);

      expect(postRes.status).toBe(200);
      const events = parseSseEvents(postRes.text);
      expect(events.map((e) => e.event)).toEqual([
        "message_start",
        "delta",
        "error",
      ]);

      const [meRes, chatRes] = await Promise.all([
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get(`/api/v1/stories/${storyId}/chat`)
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.quota.used).toBe(0);
      expect(meRes.body.data.quota.remaining).toBe(1);
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.data.quota.used).toBe(0);
      expect(chatRes.body.data.messages).toEqual([]);
      expect(await prisma.chatMessage.count()).toBe(0);
    });
  });
});
