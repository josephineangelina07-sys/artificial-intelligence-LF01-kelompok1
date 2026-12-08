import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { RawRssItem } from "../src/lib/ingest/adapters.js";
import type { FeedConfig } from "../src/lib/ingest/feeds.js";
import type { StorySynthesizer } from "../src/lib/ingest/openrouter.js";
import type { Logger } from "../src/lib/logger.js";
import { startInProcessIngestScheduler } from "../src/lib/ingest/cron.js";
import {
  INGEST_LEASE_EXPIRED_MESSAGE,
  IngestAlreadyRunningError,
  runIngestPipeline,
} from "../src/lib/ingest/pipeline.js";
import { pollIngestRun } from "./helpers/ingest.js";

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

const defaultFeeds: FeedConfig[] = [
  {
    id: "cnn-ekonomi",
    sourceName: "CNN Indonesia",
    topicSlug: "ekonomi",
    url: "https://www.cnnindonesia.com/ekonomi/rss",
  },
];

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.ingestRun.deleteMany();
  await prisma.sourceArticle.deleteMany();
  await prisma.story.deleteMany();
  await prisma.digest.deleteMany();
  await prisma.dailyQuota.deleteMany();
  await prisma.userTopic.deleteMany();
  await prisma.user.deleteMany();
  await prisma.topic.deleteMany();
}

describe("Async IngestRun lease, polling & cron mutual exclusion", () => {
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

  function buildApp(
    options: {
      now?: () => Date;
      logger?: Logger;
      feeds?: FeedConfig[];
      rssFetcher?: {
        fetchFeed: (
          url: string,
          opts?: { signal?: AbortSignal },
        ) => Promise<RawRssItem[]>;
      };
      storySynthesizer?: StorySynthesizer;
      ingestConfig?: Parameters<typeof createApp>[0]["ingestConfig"];
      rateLimits?: Parameters<typeof createApp>[0]["rateLimits"];
    } = {},
  ) {
    const now = options.now ?? (() => new Date("2026-12-03T00:00:00.000Z"));
    return createApp({
      prisma,
      logger: options.logger ?? silentLogger,
      ingestSecret: "secret-123",
      now,
      feedRegistry: options.feeds ?? defaultFeeds,
      ingestConfig: { maxRetries: 0, ...options.ingestConfig },
      rateLimits: options.rateLimits,
      rssFetcher: options.rssFetcher ?? {
        async fetchFeed(): Promise<RawRssItem[]> {
          return [
            {
              title: "BI Tahan Suku Bunga",
              link: "https://www.cnnindonesia.com/ekonomi/20261203/bi-rate",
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
      storySynthesizer: options.storySynthesizer ?? {
        async classifyTopics() {
          return JSON.stringify({ classifications: [] });
        },
        async synthesizeTopic(_slug, articles) {
          return JSON.stringify({
            stories: [
              {
                title: "BI Pertahankan Suku Bunga",
                summary: "Ringkasan berita ekonomi.",
                keyPoints: ["BI tahan suku bunga"],
                perspectiveComparison: [
                  { sourceName: "CNN Indonesia", angle: "Dampak pasar" },
                ],
                sourceArticleIds: articles.map((a) => a.id),
              },
            ],
          });
        },
      },
    });
  }

  it("returns 202 Accepted on POST, enforces secret & 404 on GET, and polls until COMPLETED", async () => {
    const now = new Date("2026-12-03T00:00:00.000Z"); // 2026-12-03 07:00 WIB
    const app = buildApp({ now: () => now });

    const forbiddenGet = await request(app)
      .get("/api/v1/internal/ingest/some-id")
      .set("X-Ingest-Secret", "wrong");
    expect(forbiddenGet.status).toBe(403);
    expect(forbiddenGet.body.error.code).toBe("FORBIDDEN");

    const notFoundGet = await request(app)
      .get("/api/v1/internal/ingest/non-existent-run-id")
      .set("X-Ingest-Secret", "secret-123");
    expect(notFoundGet.status).toBe(404);
    expect(notFoundGet.body.error.code).toBe("NOT_FOUND");

    const postRes = await request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({ force: true });

    expect(postRes.status).toBe(202);
    expect(postRes.body).toEqual({
      success: true,
      data: {
        runId: expect.any(String),
        status: "RUNNING",
        digestDate: "2026-12-03",
        force: true,
        startedAt: now.toISOString(),
      },
      error: null,
    });

    const runId = postRes.body.data.runId as string;
    const finalRes = await pollIngestRun(app, runId, "secret-123");

    expect(finalRes.status).toBe(200);
    expect(finalRes.body).toEqual({
      success: true,
      data: {
        runId,
        status: "COMPLETED",
        digestDate: "2026-12-03",
        force: true,
        startedAt: now.toISOString(),
        finishedAt: expect.any(String),
        succeededSources: ["CNN Indonesia"],
        failedSources: [],
        articleCount: 1,
        storyCount: 1,
        durationMs: expect.any(Number),
        errorMessage: null,
      },
      error: null,
    });
  });

  it("persists FAILED on pipeline error and on hard execution cap, then allows a subsequent run", async () => {
    const appWithError = buildApp({
      logger: {
        info: (message) => {
          if (message === "Ingest pipeline completed") {
            throw new Error("Simulated pipeline failure");
          }
        },
        warn: () => {},
        error: () => {},
      },
    });

    const errPost = await request(appWithError)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(errPost.status).toBe(202);

    const errPoll = await pollIngestRun(
      appWithError,
      errPost.body.data.runId as string,
      "secret-123",
    );
    expect(errPoll.status).toBe(200);
    expect(errPoll.body.data.status).toBe("FAILED");
    expect(errPoll.body.data.errorMessage).toContain(
      "Simulated pipeline failure",
    );
    expect(errPoll.body.data.finishedAt).toEqual(expect.any(String));
    expect(errPoll.body.data.durationMs).toEqual(expect.any(Number));

    let releaseSlowFeed!: () => void;
    const slowFeedGate = new Promise<void>((resolve) => {
      releaseSlowFeed = resolve;
    });

    const appWithCap = buildApp({
      rssFetcher: {
        async fetchFeed() {
          await slowFeedGate;
          return [];
        },
      },
      ingestConfig: {
        maxRunDurationMs: 40,
      },
    });

    const capPost = await request(appWithCap)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(capPost.status).toBe(202);

    const capPoll = await pollIngestRun(
      appWithCap,
      capPost.body.data.runId as string,
      "secret-123",
    );
    expect(capPoll.status).toBe(200);
    expect(capPoll.body.data.status).toBe("FAILED");
    expect(capPoll.body.data.errorMessage).toContain("40ms execution cap");
    releaseSlowFeed();

    const recoveryApp = buildApp();
    const recoveryPost = await request(recoveryApp)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(recoveryPost.status).toBe(202);

    const recoveryPoll = await pollIngestRun(
      recoveryApp,
      recoveryPost.body.data.runId as string,
      "secret-123",
    );
    expect(recoveryPoll.body.data.status).toBe("COMPLETED");
  });

  it("returns 409 CONFLICT on concurrent trigger and recovers expired stale leases automatically", async () => {
    let releaseSynthesis!: () => void;
    const synthesisGate = new Promise<void>((resolve) => {
      releaseSynthesis = resolve;
    });
    let markStarted!: () => void;
    const synthesisStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });

    const app = buildApp({
      storySynthesizer: {
        async classifyTopics() {
          return JSON.stringify({ classifications: [] });
        },
        async synthesizeTopic(_slug, articles) {
          markStarted();
          await synthesisGate;
          return JSON.stringify({
            stories: [
              {
                title: "BI Tahan Suku Bunga",
                summary: "Ringkasan.",
                keyPoints: ["Poin"],
                perspectiveComparison: [
                  { sourceName: "CNN Indonesia", angle: "Sudut" },
                ],
                sourceArticleIds: articles.map((a) => a.id),
              },
            ],
          });
        },
      },
    });

    const firstPost = await request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(firstPost.status).toBe(202);

    await synthesisStarted;

    const conflictPost = await request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(conflictPost.status).toBe(409);
    expect(conflictPost.body).toEqual({
      success: false,
      data: null,
      error: { code: "CONFLICT", message: "Ingest already running" },
    });

    releaseSynthesis();
    const firstPoll = await pollIngestRun(
      app,
      firstPost.body.data.runId as string,
      "secret-123",
    );
    expect(firstPoll.body.data.status).toBe("COMPLETED");

    // Stale lease recovery: seed an expired RUNNING row and trigger a new run
    const now = new Date("2026-12-03T05:00:00.000Z");
    const staleRow = await prisma.ingestRun.create({
      data: {
        digestDate: "2026-12-03",
        force: false,
        status: "RUNNING",
        startedAt: new Date(now.getTime() - 5 * 60_000),
        leaseExpiresAt: new Date(now.getTime() - 1_000),
      },
    });

    const recoveredApp = buildApp({ now: () => now });
    const recoveredPost = await request(recoveredApp)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(recoveredPost.status).toBe(202);

    const expiredStale = await prisma.ingestRun.findUniqueOrThrow({
      where: { id: staleRow.id },
    });
    expect(expiredStale.status).toBe("FAILED");
    expect(expiredStale.finishedAt).toEqual(now);
    expect(expiredStale.errorMessage).toBe(INGEST_LEASE_EXPIRED_MESSAGE);

    const recoveredPoll = await pollIngestRun(
      recoveredApp,
      recoveredPost.body.data.runId as string,
      "secret-123",
    );
    expect(recoveredPoll.body.data.status).toBe("COMPLETED");
  });

  it("applies publicRateLimiter to GET polling while keeping POST capped at ingestRateLimiter", async () => {
    const app = buildApp({
      rateLimits: { publicPerMinute: 12, ingestPerMinute: 1 },
    });

    const firstPost = await request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(firstPost.status).toBe(202);
    const runId = firstPost.body.data.runId as string;

    // Wait for completion first using GET polling
    const doneRes = await pollIngestRun(app, runId, "secret-123");
    expect(doneRes.status).toBe(200);

    // 2nd POST is blocked by ingestRateLimiter (1/min)
    const limitedPost = await request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(limitedPost.status).toBe(429);
    expect(limitedPost.body.error.code).toBe("RATE_LIMITED");

    // Multiple GET polls succeed under publicRateLimiter (12/min)
    for (let i = 0; i < 4; i += 1) {
      const poll = await request(app)
        .get(`/api/v1/internal/ingest/${runId}`)
        .set("X-Ingest-Secret", "secret-123");
      expect(poll.status).toBe(200);
    }

    // Exceeding publicPerMinute (12/min) eventually returns 429
    let sawGetRateLimit = false;
    for (let i = 0; i < 12; i += 1) {
      const poll = await request(app)
        .get(`/api/v1/internal/ingest/${runId}`)
        .set("X-Ingest-Secret", "secret-123");
      if (poll.status === 429) {
        expect(poll.body.error.code).toBe("RATE_LIMITED");
        sawGetRateLimit = true;
        break;
      }
      expect(poll.status).toBe(200);
    }
    expect(sawGetRateLimit).toBe(true);
  });

  it("coordinates in-process cron scheduler and HTTP triggers through the same IngestRun lease", async () => {
    let releaseHttp!: () => void;
    const httpGate = new Promise<void>((resolve) => {
      releaseHttp = resolve;
    });
    let markHttpStarted!: () => void;
    const httpStarted = new Promise<void>((resolve) => {
      markHttpStarted = resolve;
    });

    const httpNow = new Date("2026-12-03T04:59:59.990Z");
    const httpApp = buildApp({
      now: () => httpNow,
      rssFetcher: {
        async fetchFeed(): Promise<RawRssItem[]> {
          return [
            {
              title: "BI Tahan Suku Bunga",
              link: "https://www.cnnindonesia.com/ekonomi/20261203/bi-rate",
              pubDate: "2026-12-03T04:30:00.000Z",
            },
          ];
        },
      },
      storySynthesizer: {
        async classifyTopics() {
          return JSON.stringify({ classifications: [] });
        },
        async synthesizeTopic(_slug, articles) {
          markHttpStarted();
          await httpGate;
          return JSON.stringify({
            stories: [
              {
                title: "Story HTTP",
                summary: "Ringkasan",
                keyPoints: ["Poin"],
                perspectiveComparison: [],
                sourceArticleIds: articles.map((a) => a.id),
              },
            ],
          });
        },
      },
    });

    const httpPost = await request(httpApp)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(httpPost.status).toBe(202);
    await httpStarted;

    const warnMessages: string[] = [];
    let markCronAttempted!: () => void;
    const cronAttempted = new Promise<void>((resolve) => {
      markCronAttempted = resolve;
    });

    const cronLogger: Logger = {
      info: () => {},
      warn: (message) => {
        warnMessages.push(message);
        markCronAttempted();
      },
      error: () => {},
    };

    const scheduler = startInProcessIngestScheduler({
      logger: cronLogger,
      now: () => new Date("2026-12-03T04:59:59.990Z"), // 10ms before 05:00 UTC slot
      runIngest: () =>
        runIngestPipeline({
          prisma,
          logger: silentLogger,
          feedRegistry: defaultFeeds,
          rssFetcher: {
            async fetchFeed() {
              return [];
            },
          },
          articleExtractor: {
            async extract() {
              return null;
            },
          },
          storySynthesizer: {
            async classifyTopics() {
              return JSON.stringify({ classifications: [] });
            },
            async synthesizeTopic() {
              return JSON.stringify({ stories: [] });
            },
          },
          now: () => new Date("2026-12-03T05:00:00.000Z"),
        }),
    });

    await cronAttempted;
    scheduler.stop();
    expect(warnMessages.some((m) => m.includes("IngestRun lease"))).toBe(true);

    releaseHttp();
    const httpPoll = await pollIngestRun(
      httpApp,
      httpPost.body.data.runId as string,
      "secret-123",
    );
    expect(httpPoll.body.data.status).toBe("COMPLETED");

    // Reverse direction: runIngestPipeline holds the lease, HTTP POST gets 409
    let releaseCron!: () => void;
    const cronGate = new Promise<void>((resolve) => {
      releaseCron = resolve;
    });
    let markCronStarted!: () => void;
    const cronStarted = new Promise<void>((resolve) => {
      markCronStarted = resolve;
    });

    const cronRunPromise = runIngestPipeline({
      prisma,
      logger: silentLogger,
      feedRegistry: defaultFeeds,
      rssFetcher: {
        async fetchFeed() {
          markCronStarted();
          await cronGate;
          return [];
        },
      },
      articleExtractor: {
        async extract() {
          return null;
        },
      },
      storySynthesizer: {
        async classifyTopics() {
          return JSON.stringify({ classifications: [] });
        },
        async synthesizeTopic() {
          return JSON.stringify({ stories: [] });
        },
      },
      now: () => httpNow,
    });

    await cronStarted;

    const blockedHttp = await request(httpApp)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "secret-123")
      .send({});
    expect(blockedHttp.status).toBe(409);
    expect(blockedHttp.body.error.code).toBe("CONFLICT");

    // Also verify runIngestPipeline throws IngestAlreadyRunningError when overlapping
    await expect(
      runIngestPipeline({
        prisma,
        logger: silentLogger,
        feedRegistry: defaultFeeds,
        rssFetcher: {
          async fetchFeed() {
            return [];
          },
        },
        articleExtractor: {
          async extract() {
            return null;
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic() {
            return JSON.stringify({ stories: [] });
          },
        },
        now: () => httpNow,
      }),
    ).rejects.toBeInstanceOf(IngestAlreadyRunningError);

    releaseCron();
    const cronResult = await cronRunPromise;
    expect(cronResult.digestDate).toBe("2026-12-03");
  });
});
