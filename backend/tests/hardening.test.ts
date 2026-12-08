import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type {
  StoryChatAgent,
  StoryChatStreamInput,
} from "../src/lib/chat/openrouter.js";
import type { RawRssItem } from "../src/lib/ingest/adapters.js";
import type { FeedConfig } from "../src/lib/ingest/feeds.js";
import type { StorySynthesizer } from "../src/lib/ingest/openrouter.js";
import type { Logger } from "../src/lib/logger.js";
import { pollIngestRun, triggerAndWaitForIngest } from "./helpers/ingest.js";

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

const userId = "33333333-3333-4333-8333-333333333333";

function createFakeAuthVerifier(): AuthVerifier {
  const tokens: Record<string, AuthVerifyResult> = {
    "token-a": {
      ok: true,
      user: { id: userId, email: "hardening@example.com", displayName: null },
    },
  };
  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      return tokens[token] ?? { ok: false, reason: "invalid" };
    },
  };
}

function parseSseEventNames(rawText: string): string[] {
  return rawText
    .replace(/\r\n/g, "\n")
    .split("\n\n")
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
    .map((block) => {
      const line = block.split("\n").find((l) => l.startsWith("event:"));
      return line ? line.slice("event:".length).trim() : "message";
    });
}

function parseSseData(rawText: string, eventName: string): unknown {
  const block = rawText
    .replace(/\r\n/g, "\n")
    .split("\n\n")
    .find((b) => b.includes(`event: ${eventName}`));
  const dataLine = block?.split("\n").find((l) => l.startsWith("data:"));
  return dataLine ? JSON.parse(dataLine.slice("data:".length).trim()) : null;
}

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.ingestRun.deleteMany();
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

describe("Ticket 08 hardening HTTP seam", () => {
  let prisma: PrismaClient;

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

  async function seedStory(): Promise<string> {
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
        title: "BI Tahan Suku Bunga",
        summary: "Bank Indonesia mempertahankan suku bunga acuan.",
        keyPoints: ["BI Rate bertahan"],
        perspectiveComparison: [],
        sourceCount: 1,
      },
      select: { id: true },
    });
    await prisma.sourceArticle.create({
      data: {
        digestId: digest.id,
        storyId: story.id,
        sourceName: "CNN Indonesia",
        canonicalUrl: "https://example.com/news/hardening-1",
        title: "Artikel Sumber",
        extractedText: "Teks internal.",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T09:00:00.000Z"),
      },
    });
    return story.id;
  }

  describe("Ingest single-flight lock", () => {
    const now = new Date("2026-12-03T00:00:00.000Z");
    const feeds: FeedConfig[] = [
      {
        id: "cnn-ekonomi",
        sourceName: "CNN Indonesia",
        topicSlug: "ekonomi",
        url: "https://www.cnnindonesia.com/ekonomi/rss",
      },
    ];

    function createIngestApp(synthesizer: StorySynthesizer) {
      return createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(): Promise<RawRssItem[]> {
            return [
              {
                title: "BI Tahan Suku Bunga Acuan",
                link: "https://www.cnnindonesia.com/ekonomi/20261203/bi-suku-bunga",
                pubDate: "2026-12-02T23:30:00.000Z",
              },
            ];
          },
        },
        articleExtractor: {
          async extract(url: string) {
            return { text: `Teks artikel lengkap ${url} `.repeat(20) };
          },
        },
        storySynthesizer: synthesizer,
      });
    }

    function storyJson(ids: readonly string[]): string {
      return JSON.stringify({
        stories: [
          {
            title: "BI Pertahankan Suku Bunga",
            summary: "Bank Indonesia mempertahankan suku bunga acuan.",
            keyPoints: ["BI menahan suku bunga"],
            perspectiveComparison: [
              { sourceName: "CNN Indonesia", angle: "Dampak ke perbankan" },
            ],
            sourceArticleIds: [...ids],
          },
        ],
      });
    }

    it("lets exactly one concurrent ingest run, rejects the other with 409 CONFLICT, and accepts a later run", async () => {
      let releaseSynthesis!: () => void;
      const synthesisGate = new Promise<void>((resolve) => {
        releaseSynthesis = resolve;
      });
      let markSynthesisStarted!: () => void;
      const synthesisStarted = new Promise<void>((resolve) => {
        markSynthesisStarted = resolve;
      });
      let synthesizeCalls = 0;

      const slowSynthesizer: StorySynthesizer = {
        async classifyTopics() {
          return JSON.stringify({ classifications: [] });
        },
        async synthesizeTopic(_topicSlug, articles) {
          synthesizeCalls += 1;
          markSynthesisStarted();
          await synthesisGate;
          return storyJson(articles.map((a) => a.id));
        },
      };

      const app = createIngestApp(slowSynthesizer);

      const firstTrigger = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123")
        .send({});
      expect(firstTrigger.status).toBe(202);
      const firstRunId = firstTrigger.body.data.runId as string;

      await synthesisStarted;

      const blocked = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123")
        .send({});
      expect(blocked.status).toBe(409);
      expect(blocked.body).toEqual({
        success: false,
        data: null,
        error: { code: "CONFLICT", message: "Ingest already running" },
      });

      releaseSynthesis();
      const first = await pollIngestRun(app, firstRunId, "secret-123");
      expect(first.status).toBe(200);
      expect(first.body.data.status).toBe("COMPLETED");
      expect(first.body.data.storyCount).toBe(1);
      expect(synthesizeCalls).toBe(1);

      const { pollRes: later } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(later.status).toBe(200);
      expect(later.body.data.status).toBe("COMPLETED");
      expect(await prisma.story.count()).toBe(1);
    });

    it("checks the ingest secret before attempting the lock", async () => {
      const app = createIngestApp({
        async classifyTopics() {
          throw new Error("should not run");
        },
        async synthesizeTopic() {
          throw new Error("should not run");
        },
      });

      const res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "wrong")
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    });
  });

  describe("Atomic chat turn persistence", () => {
    it("writes no ChatMessage for a failed turn, refunds quota, and keeps the next turn's history free of dangling user turns", async () => {
      const storyId = await seedStory();
      const capturedInputs: StoryChatStreamInput[] = [];
      let failNext = true;

      const agent: StoryChatAgent = {
        async *streamReply(input) {
          capturedInputs.push(input);
          if (failNext) {
            failNext = false;
            yield { type: "delta", text: "Sebagian..." };
            throw new Error("Upstream LLM stream reset");
          }
          yield { type: "delta", text: "Jawaban lengkap." };
        },
      };

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier(),
        now: () => new Date("2026-12-03T10:00:00.000Z"),
        storyChatAgent: agent,
      });

      const failed = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan pertama" })
        .buffer(true);
      expect(parseSseEventNames(failed.text)).toEqual([
        "message_start",
        "delta",
        "error",
      ]);
      expect(await prisma.chatMessage.count()).toBe(0);
      const quotaAfterFailure = await prisma.dailyQuota.findFirst({
        where: { userId },
      });
      expect(quotaAfterFailure?.usedCount ?? 0).toBe(0);

      const threadView = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-a");
      expect(threadView.status).toBe(200);
      expect(typeof threadView.body.data.threadId).toBe("string");
      expect(threadView.body.data.messages).toEqual([]);

      const succeeded = await request(app)
        .post(`/api/v1/stories/${storyId}/chat/messages`)
        .set("Authorization", "Bearer token-a")
        .send({ content: "Pertanyaan kedua" })
        .buffer(true);
      expect(parseSseEventNames(succeeded.text)).toEqual([
        "message_start",
        "delta",
        "sources",
        "message_end",
      ]);
      expect(capturedInputs[1]?.history).toEqual([]);

      const start = parseSseData(succeeded.text, "message_start") as {
        userMessageId: string;
        assistantMessageId: string;
      };
      const saved = await prisma.chatMessage.findMany({
        orderBy: [{ createdAt: "asc" }, { sequence: "asc" }],
        select: { id: true, role: true, content: true },
      });
      expect(saved).toEqual([
        {
          id: start.userMessageId,
          role: "USER",
          content: "Pertanyaan kedua",
        },
        {
          id: start.assistantMessageId,
          role: "ASSISTANT",
          content: "Jawaban lengkap.",
        },
      ]);
    });
  });

  describe("HTTP guards", () => {
    it("rate limits public routes per IP with the standard RATE_LIMITED envelope and never limits /health", async () => {
      const app = createApp({
        prisma,
        logger: silentLogger,
        rateLimits: { publicPerMinute: 2, ingestPerMinute: 2 },
      });

      expect((await request(app).get("/api/v1/topics")).status).toBe(200);
      expect((await request(app).get("/api/v1/topics")).status).toBe(200);

      const limited = await request(app).get("/api/v1/topics");
      expect(limited.status).toBe(429);
      expect(limited.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests, please slow down",
        },
      });

      for (let i = 0; i < 5; i += 1) {
        expect((await request(app).get("/api/v1/health")).status).toBe(200);
      }
    });

    it("rate limits /api/v1/users per IP with RATE_LIMITED and leaves /health unaffected", async () => {
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier(),
        rateLimits: { publicPerMinute: 2, ingestPerMinute: 2 },
      });

      expect(
        (
          await request(app)
            .get("/api/v1/users/me")
            .set("Authorization", "Bearer token-a")
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .get("/api/v1/users/me")
            .set("Authorization", "Bearer token-a")
        ).status,
      ).toBe(200);

      const limited = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(limited.status).toBe(429);
      expect(limited.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests, please slow down",
        },
      });

      expect((await request(app).get("/api/v1/health")).status).toBe(200);
    });

    it("rate limits the ingest endpoint with its own budget", async () => {
      const app = createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        rateLimits: { publicPerMinute: 100, ingestPerMinute: 1 },
      });

      const first = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "wrong")
        .send({});
      expect(first.status).toBe(403);

      const second = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "wrong")
        .send({});
      expect(second.status).toBe(429);
      expect(second.body.error.code).toBe("RATE_LIMITED");
    });

    it("sets helmet security headers", async () => {
      const app = createApp({ prisma, logger: silentLogger });
      const res = await request(app).get("/api/v1/health");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-powered-by"]).toBeUndefined();
    });

    it("logs errorName, errorMessage, and stack on unexpected 500 without leaking auth headers, body, or PII", async () => {
      const errorLogs: Array<{
        message: string;
        context?: Record<string, unknown>;
      }> = [];
      const capturingLogger: Logger = {
        info: () => {},
        warn: () => {},
        error: (message, context) => {
          errorLogs.push({ message, context });
        },
      };

      const failingAuthVerifier: AuthVerifier = {
        async verifyToken() {
          throw new Error("Upstream auth service crashed");
        },
      };

      const app = createApp({
        prisma,
        logger: capturingLogger,
        authVerifier: failingAuthVerifier,
      });

      const res = await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer super-secret-jwt-token")
        .send({
          topicSlugs: ["teknologi"],
          secretNote: "user-pii@private.example",
        });

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "INTERNAL_ERROR",
          message: "Internal server error",
        },
      });

      expect(errorLogs).toHaveLength(1);
      expect(errorLogs[0]?.message).toBe("Unhandled request error");
      expect(errorLogs[0]?.context).toMatchObject({
        method: "PATCH",
        path: "/api/v1/users/me/topics",
        errorName: "Error",
        errorMessage: "Upstream auth service crashed",
      });
      expect(typeof errorLogs[0]?.context?.["stack"]).toBe("string");
      expect(errorLogs[0]?.context?.["stack"]).toContain(
        "Upstream auth service crashed",
      );

      const serialized = JSON.stringify(errorLogs[0]);
      expect(serialized).not.toContain("super-secret-jwt-token");
      expect(serialized).not.toContain("Bearer");
      expect(serialized).not.toContain("user-pii@private.example");
      expect(serialized).not.toContain("secretNote");
      expect(serialized).not.toContain("topicSlugs");
    });
  });
});
