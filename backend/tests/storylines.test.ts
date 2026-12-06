import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import {
  seedCanonicalTopics,
  type CanonicalTopicSlug,
} from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { RawRssItem } from "../src/lib/ingest/adapters.js";
import type { IngestConfig } from "../src/lib/ingest/collector.js";
import type { FeedConfig } from "../src/lib/ingest/feeds.js";
import type {
  StorylineCandidateInput,
  StorySynthesizer,
  SynthesisArticleInput,
  SynthesizeTopicOptions,
} from "../src/lib/ingest/openrouter.js";
import type { Logger } from "../src/lib/logger.js";

dotenv.config({ path: ".env.test" });

const testDatabaseUrl = process.env["DATABASE_URL"];
if (!testDatabaseUrl || !testDatabaseUrl.endsWith("_test")) {
  throw new Error(
    `Refusing to run integration tests without a *_test DATABASE_URL (got: ${testDatabaseUrl ?? "undefined"})`,
  );
}

interface LogEntry {
  level: "info" | "warn" | "error";
  message: string;
  context?: Record<string, unknown>;
}

function createRecordingLogger(): { logger: Logger; entries: LogEntry[] } {
  const entries: LogEntry[] = [];
  return {
    entries,
    logger: {
      info: (message, context) => {
        entries.push({ level: "info", message, context });
      },
      warn: (message, context) => {
        entries.push({ level: "warn", message, context });
      },
      error: (message, context) => {
        entries.push({ level: "error", message, context });
      },
    },
  };
}

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

function createFakeAuthVerifier(
  tokens: Record<string, AuthVerifyResult> = {},
): AuthVerifier {
  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      return tokens[token] ?? { ok: false, reason: "invalid" };
    },
  };
}

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.bookmark.deleteMany();
  await prisma.readingHistory.deleteMany();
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

describe("Storylines Across Digests HTTP seam", () => {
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

  async function getTopicId(slug: CanonicalTopicSlug): Promise<string> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug },
      select: { id: true },
    });
    return topic.id;
  }

  function buildIngestApp(options: {
    now: () => Date;
    feeds: FeedConfig[];
    rssItemsByUrl: (url: string) => RawRssItem[];
    storySynthesizer: StorySynthesizer;
    logger?: Logger;
    ingestConfig?: IngestConfig;
    authVerifier?: AuthVerifier;
  }) {
    return createApp({
      prisma,
      logger: options.logger ?? silentLogger,
      ingestSecret: "secret-123",
      now: options.now,
      feedRegistry: options.feeds,
      ingestConfig: { maxRetries: 0, ...options.ingestConfig },
      authVerifier: options.authVerifier ?? createFakeAuthVerifier(),
      rssFetcher: {
        async fetchFeed(url: string) {
          return options.rssItemsByUrl(url);
        },
      },
      articleExtractor: {
        async extract(url: string) {
          return { text: `EXTRACTED ${url} `.repeat(20) };
        },
      },
      storySynthesizer: options.storySynthesizer,
    });
  }

  describe("Ingest linking, candidates, validation, and WIB boundaries", () => {
    it("links Day 2 Story to Day 1 Story with previousStoryId and whatsNew, and clears link on Day 1 deletion", async () => {
      let currentNow = new Date("2026-12-02T05:00:00.000Z"); // 12:00 WIB Dec 2
      const feeds: FeedConfig[] = [
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
        },
      ];

      const synthesizeCalls: Array<{
        topicSlug: CanonicalTopicSlug;
        candidates: readonly StorylineCandidateInput[] | undefined;
      }> = [];

      const app = buildIngestApp({
        now: () => currentNow,
        feeds,
        rssItemsByUrl: () => {
          const day = currentNow.toISOString().slice(0, 10);
          return [
            {
              title: `Berita BBM ${day}`,
              link: `https://www.cnnindonesia.com/ekonomi/${day}/bbm`,
              pubDate: new Date(
                currentNow.getTime() - 30 * 60 * 1000,
              ).toISOString(),
            },
          ];
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(
            topicSlug: CanonicalTopicSlug,
            articles: readonly SynthesisArticleInput[],
            opts?: SynthesizeTopicOptions,
          ) {
            synthesizeCalls.push({ topicSlug, candidates: opts?.candidates });
            const candidate = opts?.candidates?.[0];
            return JSON.stringify({
              stories: [
                {
                  title: candidate
                    ? "Harga BBM Resmi Naik"
                    : "Wacana Kenaikan BBM",
                  summary: candidate
                    ? "Pemerintah resmi menaikkan harga BBM subsidi."
                    : "Pemerintah membahas penyesuaian harga BBM subsidi.",
                  keyPoints: ["Poin utama"],
                  perspectiveComparison: [
                    {
                      sourceName: "CNN Indonesia",
                      angle: "Fokus dampak konsumen",
                    },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                  ...(candidate
                    ? {
                        continuesStoryId: candidate.id,
                        whatsNew:
                          "Pemerintah resmi menetapkan kenaikan mulai besok pagi.",
                      }
                    : {}),
                },
              ],
            });
          },
        },
      });

      const day1Res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123");
      expect(day1Res.status).toBe(200);
      expect(day1Res.body.data.storyCount).toBe(1);
      expect(synthesizeCalls[0]?.candidates ?? []).toEqual([]);

      const storyA = await prisma.story.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-02" } },
      });
      expect(storyA.previousStoryId).toBeNull();
      expect(storyA.whatsNew).toBeNull();

      // Day 2: 2026-12-03 12:00 WIB
      currentNow = new Date("2026-12-03T05:00:00.000Z");
      const day2Res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123");
      expect(day2Res.status).toBe(200);
      expect(day2Res.body.data.storyCount).toBe(1);

      expect(synthesizeCalls[1]?.candidates).toEqual([
        {
          id: storyA.id,
          digestDate: "2026-12-02",
          title: "Wacana Kenaikan BBM",
          summary: "Pemerintah membahas penyesuaian harga BBM subsidi.",
        },
      ]);

      const storyB = await prisma.story.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      expect(storyB.previousStoryId).toBe(storyA.id);
      expect(storyB.whatsNew).toBe(
        "Pemerintah resmi menetapkan kenaikan mulai besok pagi.",
      );

      // Deleting Story A (simulated force rebuild) leaves Story B unlinked via SetNull
      await prisma.story.delete({ where: { id: storyA.id } });
      const storyBAfterDelete = await prisma.story.findUniqueOrThrow({
        where: { id: storyB.id },
      });
      expect(storyBAfterDelete.previousStoryId).toBeNull();
    });

    it("filters candidates by Topic, lookback window, cap, summary truncation, and excludes already-linked Stories", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const teknologiId = await getTopicId("teknologi");

      const dDec01 = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });
      const dDec02 = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });
      const dDec03 = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      // Dec 1 story already has a successor in Dec 2 -> should be excluded
      const chainStart = await prisma.story.create({
        data: {
          digestId: dDec01.id,
          topicId: ekonomiId,
          title: "Chain Start",
          summary: "Already has successor",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: dDec02.id,
          topicId: ekonomiId,
          title: "Chain End",
          summary: "S".repeat(50),
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
          previousStoryId: chainStart.id,
          whatsNew: "Lanjutan",
          updatedAt: new Date("2026-12-02T09:00:00.000Z"),
        },
      });

      // Another Dec 1 ekonomi story (no successor, older)
      await prisma.story.create({
        data: {
          digestId: dDec01.id,
          topicId: ekonomiId,
          title: "Dec 1 Open",
          summary: "Open dec 1",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-01T09:00:00.000Z"),
        },
      });

      // Dec 2 teknologi story -> different Topic, excluded for ekonomi
      await prisma.story.create({
        data: {
          digestId: dDec02.id,
          topicId: teknologiId,
          title: "Teknologi Dec 2",
          summary: "Should not appear for ekonomi",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      // Dec 3 ekonomi story -> same Digest as runNow, must be excluded
      await prisma.story.create({
        data: {
          digestId: dDec03.id,
          topicId: ekonomiId,
          title: "Same Day Dec 3",
          summary: "Same day",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const receivedCandidates: StorylineCandidateInput[] = [];
      const app = buildIngestApp({
        now: () => new Date("2026-12-03T05:00:00.000Z"), // Dec 3 12:00 WIB
        feeds: [
          {
            id: "cnn-ekonomi",
            sourceName: "CNN Indonesia",
            topicSlug: "ekonomi",
            url: "https://www.cnnindonesia.com/ekonomi/rss",
          },
        ],
        rssItemsByUrl: () => [
          {
            title: "Ekonomi Dec 3 Baru",
            link: "https://www.cnnindonesia.com/ekonomi/2026-12-03/baru",
            pubDate: "2026-12-03T04:00:00.000Z",
          },
        ],
        ingestConfig: {
          storylineLookbackDays: 2,
          maxStorylineCandidates: 2,
          maxCandidateSummaryChars: 15,
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_slug, articles, opts) {
            receivedCandidates.push(...(opts?.candidates ?? []));
            return JSON.stringify({
              stories: [
                {
                  title: "Story Baru",
                  summary: "Ringkasan",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      const res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123");
      expect(res.status).toBe(200);
      expect(receivedCandidates).toHaveLength(2);
      expect(receivedCandidates.map((c) => c.title)).toEqual([
        "Chain End",
        "Dec 1 Open",
      ]);
      expect(receivedCandidates[0]?.summary).toBe("S".repeat(15));
    });

    it("removes a candidate linked by batch 1 from candidates offered to batch 2 of the same Topic", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const dDec02 = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });
      const prev1 = await prisma.story.create({
        data: {
          digestId: dDec02.id,
          topicId: ekonomiId,
          title: "Prev 1",
          summary: "Summary 1",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-02T10:00:00.000Z"),
        },
      });
      const prev2 = await prisma.story.create({
        data: {
          digestId: dDec02.id,
          topicId: ekonomiId,
          title: "Prev 2",
          summary: "Summary 2",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-02T09:00:00.000Z"),
        },
      });

      const batchCandidateIds: string[][] = [];
      const app = buildIngestApp({
        now: () => new Date("2026-12-03T05:00:00.000Z"),
        feeds: [
          {
            id: "cnn-ekonomi",
            sourceName: "CNN Indonesia",
            topicSlug: "ekonomi",
            url: "https://www.cnnindonesia.com/ekonomi/rss",
          },
        ],
        rssItemsByUrl: () =>
          Array.from({ length: 22 }, (_, i) => ({
            title: `Ekonomi Artikel ${i}`,
            link: `https://www.cnnindonesia.com/ekonomi/2026-12-03/item-${i}`,
            pubDate: "2026-12-03T04:00:00.000Z",
          })),
        ingestConfig: { maxArticlesPerTopic: 25 },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_slug, articles, opts) {
            const cands = opts?.candidates ?? [];
            batchCandidateIds.push(cands.map((c) => c.id));
            const firstCand = cands[0];
            return JSON.stringify({
              stories: [
                {
                  title: `Batch Story ${articles.length}`,
                  summary: "Ringkasan",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: articles.map((a) => a.id),
                  continuesStoryId: firstCand?.id ?? null,
                  whatsNew: firstCand ? "Pembaruan batch" : null,
                },
              ],
            });
          },
        },
      });

      const res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123");
      expect(res.status).toBe(200);
      expect(res.body.data.storyCount).toBe(2);
      expect(batchCandidateIds).toEqual([[prev1.id, prev2.id], [prev2.id]]);
    });

    it("drops bad storyline links without failing the batch and logs warnings", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const dDec02 = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });
      const validCand = await prisma.story.create({
        data: {
          digestId: dDec02.id,
          topicId: ekonomiId,
          title: "Valid Candidate",
          summary: "Summary",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const { logger, entries } = createRecordingLogger();
      const app = buildIngestApp({
        logger,
        now: () => new Date("2026-12-03T05:00:00.000Z"),
        feeds: [
          {
            id: "cnn-ekonomi",
            sourceName: "CNN Indonesia",
            topicSlug: "ekonomi",
            url: "https://www.cnnindonesia.com/ekonomi/rss",
          },
        ],
        rssItemsByUrl: () => [
          {
            title: "Artikel 1",
            link: "https://www.cnnindonesia.com/ekonomi/2026-12-03/a1",
            pubDate: "2026-12-03T04:00:00.000Z",
          },
          {
            title: "Artikel 2",
            link: "https://www.cnnindonesia.com/ekonomi/2026-12-03/a2",
            pubDate: "2026-12-03T04:00:00.000Z",
          },
          {
            title: "Artikel 3",
            link: "https://www.cnnindonesia.com/ekonomi/2026-12-03/a3",
            pubDate: "2026-12-03T04:00:00.000Z",
          },
          {
            title: "Artikel 4",
            link: "https://www.cnnindonesia.com/ekonomi/2026-12-03/a4",
            pubDate: "2026-12-03T04:00:00.000Z",
          },
        ],
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_slug, articles) {
            return JSON.stringify({
              stories: [
                {
                  title: "S1 Hallucinated",
                  summary: "R1",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: [articles[0].id],
                  continuesStoryId: "non-existent-id",
                  whatsNew: "Should be dropped",
                },
                {
                  title: "S2 First Claim Empty WhatsNew",
                  summary: "R2",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: [articles[1].id],
                  continuesStoryId: validCand.id,
                  whatsNew: "   ",
                },
                {
                  title: "S3 Duplicate Claim",
                  summary: "R3",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: [articles[2].id],
                  continuesStoryId: validCand.id,
                  whatsNew: "Duplicate should be dropped",
                },
                {
                  title: "S4 WhatsNew Without Link",
                  summary: "R4",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: [articles[3].id],
                  continuesStoryId: null,
                  whatsNew: "Orphan whatsNew",
                },
              ],
            });
          },
        },
      });

      const res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123");
      expect(res.status).toBe(200);
      expect(res.body.data.storyCount).toBe(4);

      const stories = await prisma.story.findMany({
        where: { digest: { digestDate: "2026-12-03" } },
        orderBy: { title: "asc" },
      });
      expect(
        stories.map((s) => [s.title, s.previousStoryId, s.whatsNew]),
      ).toEqual([
        ["S1 Hallucinated", null, null],
        ["S2 First Claim Empty WhatsNew", validCand.id, null],
        ["S3 Duplicate Claim", null, null],
        ["S4 WhatsNew Without Link", null, null],
      ]);

      const warnings = entries.filter((e) => e.level === "warn");
      expect(warnings.length).toBeGreaterThanOrEqual(4);
    });

    it("handles a unique-constraint race on previousStoryId by keeping the Story without the link", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const dDec01 = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });
      const dDec02 = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });
      const cand = await prisma.story.create({
        data: {
          digestId: dDec01.id,
          topicId: ekonomiId,
          title: "Cand",
          summary: "Summary",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const { logger, entries } = createRecordingLogger();
      const app = buildIngestApp({
        logger,
        now: () => new Date("2026-12-03T05:00:00.000Z"),
        feeds: [
          {
            id: "cnn-ekonomi",
            sourceName: "CNN Indonesia",
            topicSlug: "ekonomi",
            url: "https://www.cnnindonesia.com/ekonomi/rss",
          },
        ],
        rssItemsByUrl: () => [
          {
            title: "Artikel Race",
            link: "https://www.cnnindonesia.com/ekonomi/2026-12-03/race",
            pubDate: "2026-12-03T04:00:00.000Z",
          },
        ],
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_slug, articles) {
            // Simulate another concurrent writer claiming `cand` after candidates were loaded
            await prisma.story.create({
              data: {
                digestId: dDec02.id,
                topicId: ekonomiId,
                title: "Competing Writer",
                summary: "Won the race",
                keyPoints: ["k"],
                perspectiveComparison: [],
                sourceCount: 1,
                previousStoryId: cand.id,
                whatsNew: "First!",
              },
            });

            return JSON.stringify({
              stories: [
                {
                  title: "Raced Story",
                  summary: "Should survive without link",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: articles.map((a) => a.id),
                  continuesStoryId: cand.id,
                  whatsNew: "Lost the race",
                },
              ],
            });
          },
        },
      });

      const res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123");
      expect(res.status).toBe(200);
      expect(res.body.data.storyCount).toBe(1);

      const created = await prisma.story.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      expect(created.title).toBe("Raced Story");
      expect(created.previousStoryId).toBeNull();
      expect(created.whatsNew).toBeNull();
      expect(entries.some((e) => e.level === "warn")).toBe(true);
    });

    it("respects the WIB 2-day lookback boundary across 17:00 UTC (00:00 WIB)", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const dNov30 = await prisma.digest.create({
        data: { digestDate: "2026-11-30" },
      });
      const dDec01 = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });

      await prisma.story.create({
        data: {
          digestId: dNov30.id,
          topicId: ekonomiId,
          title: "3 Dates Ago (Nov 30)",
          summary: "Too old",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: dDec01.id,
          topicId: ekonomiId,
          title: "2 Dates Ago (Dec 1)",
          summary: "In window",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      // 2026-12-02T17:00:00Z = 2026-12-03 00:00 WIB -> lookback 2 = [2026-12-02, 2026-12-01]
      const receivedTitles: string[] = [];
      const app = buildIngestApp({
        now: () => new Date("2026-12-02T17:00:00.000Z"),
        feeds: [
          {
            id: "cnn-ekonomi",
            sourceName: "CNN Indonesia",
            topicSlug: "ekonomi",
            url: "https://www.cnnindonesia.com/ekonomi/rss",
          },
        ],
        rssItemsByUrl: () => [
          {
            title: "Midnight WIB Artikel",
            link: "https://www.cnnindonesia.com/ekonomi/2026-12-03/midnight",
            pubDate: "2026-12-02T16:30:00.000Z",
          },
        ],
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_slug, articles, opts) {
            receivedTitles.push(
              ...(opts?.candidates ?? []).map((c) => c.title),
            );
            return JSON.stringify({
              stories: [
                {
                  title: "Midnight Story",
                  summary: "Ringkasan",
                  keyPoints: ["p"],
                  perspectiveComparison: [],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      const res = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123");
      expect(res.status).toBe(200);
      expect(receivedTitles).toEqual(["2 Dates Ago (Dec 1)"]);
    });
  });

  describe("Story cards, Story detail, and GET /api/v1/stories/:id/timeline", () => {
    it("exposes whatsNew, previousStory, nextStory on GET /stories/:id and continuesFrom on /digest, /bookmarks, and /history", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const userId = "66666666-6666-4666-8666-666666666666";
      const d1 = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });
      const d2 = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });
      const d3 = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      const storyA = await prisma.story.create({
        data: {
          digestId: d1.id,
          topicId: ekonomiId,
          title: "Story A",
          summary: "Summary A",
          keyPoints: ["k1"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      const storyB = await prisma.story.create({
        data: {
          digestId: d2.id,
          topicId: ekonomiId,
          title: "Story B",
          summary: "Summary B",
          keyPoints: ["k2"],
          perspectiveComparison: [],
          sourceCount: 2,
          previousStoryId: storyA.id,
          whatsNew: "Perkembangan hari kedua.",
        },
      });
      const storyC = await prisma.story.create({
        data: {
          digestId: d3.id,
          topicId: ekonomiId,
          title: "Story C",
          summary: "Summary C",
          keyPoints: ["k3"],
          perspectiveComparison: [],
          sourceCount: 1,
          previousStoryId: storyB.id,
          whatsNew: "Perkembangan hari ketiga.",
        },
      });
      await prisma.sourceArticle.create({
        data: {
          digestId: d2.id,
          storyId: storyB.id,
          sourceName: "Detik",
          canonicalUrl: "https://example.com/storylines/b",
          title: "Sumber B",
          extractedText: "SECRET_EXTRACTED_TEXT_STORYLINE",
          publishedAt: new Date("2026-12-02T09:00:00.000Z"),
        },
      });

      const app = buildIngestApp({
        now: () => new Date("2026-12-03T05:00:00.000Z"),
        feeds: [],
        rssItemsByUrl: () => [],
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic() {
            return JSON.stringify({ stories: [] });
          },
        },
        authVerifier: createFakeAuthVerifier({
          "token-reader": {
            ok: true,
            user: {
              id: userId,
              email: "reader@example.com",
              displayName: "Reader",
            },
          },
        }),
      });

      const detailB = await request(app)
        .get(`/api/v1/stories/${storyB.id}`)
        .set("Authorization", "Bearer token-reader");
      expect(detailB.status).toBe(200);
      expect(detailB.body.data).toMatchObject({
        id: storyB.id,
        whatsNew: "Perkembangan hari kedua.",
        previousStory: {
          id: storyA.id,
          digestDate: "2026-12-01",
          title: "Story A",
        },
        nextStory: {
          id: storyC.id,
          digestDate: "2026-12-03",
          title: "Story C",
        },
      });
      expect(detailB.text).not.toContain("SECRET_EXTRACTED_TEXT_STORYLINE");

      const digestRes = await request(app).get(
        "/api/v1/digest?date=2026-12-03",
      );
      expect(digestRes.status).toBe(200);
      expect(digestRes.body.data.items[0]).toMatchObject({
        id: storyC.id,
        whatsNew: "Perkembangan hari ketiga.",
        continuesFrom: { id: storyB.id, digestDate: "2026-12-02" },
      });

      await request(app)
        .post(`/api/v1/bookmarks/${storyB.id}`)
        .set("Authorization", "Bearer token-reader");
      const bookmarksRes = await request(app)
        .get("/api/v1/bookmarks")
        .set("Authorization", "Bearer token-reader");
      expect(bookmarksRes.status).toBe(200);
      expect(bookmarksRes.body.data.items[0]).toMatchObject({
        id: storyB.id,
        whatsNew: "Perkembangan hari kedua.",
        continuesFrom: { id: storyA.id, digestDate: "2026-12-01" },
      });

      const historyRes = await request(app)
        .get("/api/v1/history")
        .set("Authorization", "Bearer token-reader");
      expect(historyRes.status).toBe(200);
      expect(historyRes.body.data.items[0]).toMatchObject({
        id: storyB.id,
        whatsNew: "Perkembangan hari kedua.",
        continuesFrom: { id: storyA.id, digestDate: "2026-12-01" },
      });
    });

    it("returns oldest-first timeline with isCurrent and auth-only isRead, handles standalone & 404, and never writes ReadingHistory", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const userId = "77777777-7777-4777-8777-777777777777";
      const d1 = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });
      const d2 = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });

      const storyA = await prisma.story.create({
        data: {
          digestId: d1.id,
          topicId: ekonomiId,
          title: "Story A",
          summary: "Summary A",
          keyPoints: ["k1"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      const storyB = await prisma.story.create({
        data: {
          digestId: d2.id,
          topicId: ekonomiId,
          title: "Story B",
          summary: "Summary B",
          keyPoints: ["k2"],
          perspectiveComparison: [],
          sourceCount: 3,
          previousStoryId: storyA.id,
          whatsNew: "Lanjutan hari kedua.",
        },
      });
      const standalone = await prisma.story.create({
        data: {
          digestId: d2.id,
          topicId: ekonomiId,
          title: "Standalone",
          summary: "No links",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const app = buildIngestApp({
        now: () => new Date("2026-12-02T05:00:00.000Z"),
        feeds: [],
        rssItemsByUrl: () => [],
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic() {
            return JSON.stringify({ stories: [] });
          },
        },
        authVerifier: createFakeAuthVerifier({
          "token-reader": {
            ok: true,
            user: {
              id: userId,
              email: "reader@example.com",
              displayName: "Reader",
            },
          },
        }),
      });

      // Open only storyA as authenticated user to record ReadingHistory for storyA
      await request(app)
        .get(`/api/v1/stories/${storyA.id}`)
        .set("Authorization", "Bearer token-reader");

      const timelineFromA = await request(app)
        .get(`/api/v1/stories/${storyA.id}/timeline`)
        .set("Authorization", "Bearer token-reader");
      expect(timelineFromA.status).toBe(200);
      expect(timelineFromA.body.data).toEqual([
        {
          id: storyA.id,
          digestDate: "2026-12-01",
          title: "Story A",
          whatsNew: null,
          sourceCount: 1,
          isCurrent: true,
          isRead: true,
        },
        {
          id: storyB.id,
          digestDate: "2026-12-02",
          title: "Story B",
          whatsNew: "Lanjutan hari kedua.",
          sourceCount: 3,
          isCurrent: false,
          isRead: false,
        },
      ]);

      // Calling timeline must not record ReadingHistory for storyB
      expect(await prisma.readingHistory.count()).toBe(1);

      const timelineFromBGuest = await request(app).get(
        `/api/v1/stories/${storyB.id}/timeline`,
      );
      expect(timelineFromBGuest.status).toBe(200);
      expect(timelineFromBGuest.body.data).toEqual([
        {
          id: storyA.id,
          digestDate: "2026-12-01",
          title: "Story A",
          whatsNew: null,
          sourceCount: 1,
          isCurrent: false,
          isRead: false,
        },
        {
          id: storyB.id,
          digestDate: "2026-12-02",
          title: "Story B",
          whatsNew: "Lanjutan hari kedua.",
          sourceCount: 3,
          isCurrent: true,
          isRead: false,
        },
      ]);

      const standaloneRes = await request(app).get(
        `/api/v1/stories/${standalone.id}/timeline`,
      );
      expect(standaloneRes.status).toBe(200);
      expect(standaloneRes.body.data).toEqual([
        {
          id: standalone.id,
          digestDate: "2026-12-02",
          title: "Standalone",
          whatsNew: null,
          sourceCount: 1,
          isCurrent: true,
          isRead: false,
        },
      ]);

      const notFoundRes = await request(app).get(
        "/api/v1/stories/00000000-0000-4000-8000-000000000000/timeline",
      );
      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.error.code).toBe("NOT_FOUND");
    });

    it("caps timelines at 14 entries centred on the requested Story and terminates cleanly on corrupt cycles", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const chainIds: string[] = [];
      let prevId: string | null = null;

      for (let i = 1; i <= 18; i += 1) {
        const day = String(i).padStart(2, "0");
        const digest = await prisma.digest.create({
          data: { digestDate: `2026-11-${day}` },
        });
        const story: { id: string } = await prisma.story.create({
          data: {
            digestId: digest.id,
            topicId: ekonomiId,
            title: `Chain ${i}`,
            summary: `Summary ${i}`,
            keyPoints: ["k"],
            perspectiveComparison: [],
            sourceCount: 1,
            previousStoryId: prevId,
            whatsNew: prevId ? `Update ${i}` : null,
          },
          select: { id: true },
        });
        chainIds.push(story.id);
        prevId = story.id;
      }

      const app = buildIngestApp({
        now: () => new Date("2026-12-03T05:00:00.000Z"),
        feeds: [],
        rssItemsByUrl: () => [],
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic() {
            return JSON.stringify({ stories: [] });
          },
        },
      });

      // Middle story (#10, index 9) -> 6 before (4..9), current (10), 7 after (11..17)
      const middleRes = await request(app).get(
        `/api/v1/stories/${chainIds[9]}/timeline`,
      );
      expect(middleRes.status).toBe(200);
      expect(middleRes.body.data).toHaveLength(14);
      expect(
        middleRes.body.data.map((e: { title: string }) => e.title),
      ).toEqual(Array.from({ length: 14 }, (_, idx) => `Chain ${idx + 4}`));
      expect(middleRes.body.data[6]?.isCurrent).toBe(true);

      // First story (#1) -> 1..14
      const firstRes = await request(app).get(
        `/api/v1/stories/${chainIds[0]}/timeline`,
      );
      expect(firstRes.status).toBe(200);
      expect(firstRes.body.data).toHaveLength(14);
      expect(firstRes.body.data[0]?.title).toBe("Chain 1");
      expect(firstRes.body.data[0]?.isCurrent).toBe(true);

      // Last story (#18) -> 5..18
      const lastRes = await request(app).get(
        `/api/v1/stories/${chainIds[17]}/timeline`,
      );
      expect(lastRes.status).toBe(200);
      expect(lastRes.body.data).toHaveLength(14);
      expect(lastRes.body.data[13]?.title).toBe("Chain 18");
      expect(lastRes.body.data[13]?.isCurrent).toBe(true);

      // Corrupt cycle: point Chain 1's previousStoryId to Chain 18 (which has no successor)
      await prisma.$executeRaw`UPDATE "Story" SET "previousStoryId" = ${chainIds[17]} WHERE "id" = ${chainIds[0]}`;
      const cycleRes = await request(app).get(
        `/api/v1/stories/${chainIds[0]}/timeline`,
      );
      expect(cycleRes.status).toBe(200);
      expect(cycleRes.body.data.length).toBeLessThanOrEqual(14);
      const uniqueIds = new Set(
        cycleRes.body.data.map((e: { id: string }) => e.id),
      );
      expect(uniqueIds.size).toBe(cycleRes.body.data.length);
    });
  });
});
