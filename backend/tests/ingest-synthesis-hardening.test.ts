import { readFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import {
  seedCanonicalTopics,
  type CanonicalTopicSlug,
} from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier } from "../src/lib/auth.js";
import type { StoryChatAgent } from "../src/lib/chat/openrouter.js";
import type { RawRssItem } from "../src/lib/ingest/adapters.js";
import type { FeedConfig } from "../src/lib/ingest/feeds.js";
import type {
  SynthesisArticleInput,
  SynthesizeTopicOptions,
} from "../src/lib/ingest/openrouter.js";
import {
  DEFAULT_MAX_GENERAL_ARTICLES,
  parseMaxGeneralArticles,
} from "../src/lib/ingest/synthesizer.js";
import type { Logger } from "../src/lib/logger.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";
import { triggerAndWaitForIngest } from "./helpers/ingest.js";

const testDatabaseUrl = getTestDatabaseUrl();

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe("POST /api/v1/internal/ingest LLM synthesis hardening HTTP seam (Slices 7-9)", () => {
  let prisma: PrismaClient;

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
  describe("Slice 7: Distinct-publisher Story.sourceCount & historical backfill", () => {
    it("stores distinct-publisher sourceCount and ranks single-publisher multi-article Stories below multi-publisher Stories in GET /api/v1/digest", async () => {
      let currentNow = new Date("2026-12-03T00:00:00.000Z"); // 07:00 WIB
      let phase: 1 | 2 = 1;

      const feeds: FeedConfig[] = [
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
        },
        {
          id: "detik-finance",
          sourceName: "Detik",
          topicSlug: "ekonomi",
          url: "https://finance.detik.com/rss",
        },
      ];

      const app = createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => currentNow,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(url: string): Promise<RawRssItem[]> {
            const pubDate = currentNow.toISOString();
            const isCnn = url.includes("cnnindonesia.com");
            if (phase === 1) {
              return isCnn
                ? [
                    {
                      title: "BI Tahan Suku Bunga Acuan",
                      link: "https://www.cnnindonesia.com/ekonomi/multi-1",
                      pubDate,
                    },
                  ]
                : [
                    {
                      title: "Respons Pasar atas Suku Bunga BI",
                      link: "https://finance.detik.com/berita/multi-2",
                      pubDate,
                    },
                  ];
            }

            return isCnn
              ? [
                  {
                    title: "Harga Emas Naik Pagi Ini",
                    link: "https://www.cnnindonesia.com/ekonomi/same-pub-1",
                    pubDate,
                  },
                  {
                    title: "Analis Soroti Tren Emas Domestik",
                    link: "https://www.cnnindonesia.com/ekonomi/same-pub-2",
                    pubDate,
                  },
                ]
              : [];
          },
        },
        articleExtractor: {
          async extract(url: string) {
            return { text: `Konten artikel ${url}. `.repeat(15) };
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_topicSlug, articles) {
            const title =
              phase === 1
                ? "Multi-Publisher Story"
                : "Same-Publisher Two-Article Story";
            return JSON.stringify({
              stories: [
                {
                  title,
                  summary: `Ringkasan ${title}`,
                  keyPoints: [`Poin ${title}`],
                  perspectiveComparison: [
                    { sourceName: "CNN Indonesia", angle: "Sudut CNN" },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      const { pollRes: run1 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(run1.status).toBe(200);
      expect(run1.body.data.storyCount).toBe(1);

      phase = 2;
      currentNow = new Date("2026-12-03T05:00:00.000Z"); // 12:00 WIB (newer updatedAt)
      const { pollRes: run2 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(run2.status).toBe(200);
      expect(run2.body.data.storyCount).toBe(1);

      const digestRes = await request(app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      const items = digestRes.body.data.items as Array<{
        id: string;
        title: string;
        sourceCount: number;
        sourceNames: string[];
      }>;
      expect(items).toHaveLength(2);

      expect(items[0].title).toBe("Multi-Publisher Story");
      expect(items[0].sourceCount).toBe(2);
      expect(items[0].sourceNames).toEqual(["CNN Indonesia", "Detik"]);
      expect(items[0].sourceCount).toBe(items[0].sourceNames.length);

      expect(items[1].title).toBe("Same-Publisher Two-Article Story");
      expect(items[1].sourceCount).toBe(1);
      expect(items[1].sourceNames).toEqual(["CNN Indonesia"]);
      expect(items[1].sourceCount).toBe(items[1].sourceNames.length);

      const multiDetail = await request(app).get(
        `/api/v1/stories/${items[0].id}`,
      );
      expect(multiDetail.status).toBe(200);
      expect(multiDetail.body.data.sourceCount).toBe(2);
      expect(multiDetail.body.data.sourceArticles).toHaveLength(2);

      const samePubDetail = await request(app).get(
        `/api/v1/stories/${items[1].id}`,
      );
      expect(samePubDetail.status).toBe(200);
      expect(samePubDetail.body.data.sourceCount).toBe(1);
      expect(samePubDetail.body.data.sourceArticles).toHaveLength(2);
    });

    it("recomputes distinct-publisher sourceCount from actually linked SourceArticles when some requested articles are already linked", async () => {
      const now = new Date("2026-12-03T00:00:00.000Z"); // 07:00 WIB
      const pubDate = "2026-12-02T23:30:00.000Z";

      const feeds: FeedConfig[] = [
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
        },
        {
          id: "detik-finance",
          sourceName: "Detik",
          topicSlug: "ekonomi",
          url: "https://finance.detik.com/rss",
        },
      ];

      let preExistingStoryId = "";

      const app = createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(url: string): Promise<RawRssItem[]> {
            if (url.includes("cnnindonesia.com")) {
              return [
                {
                  title: "Berita CNN 1",
                  link: "https://www.cnnindonesia.com/ekonomi/partial-1",
                  pubDate,
                },
                {
                  title: "Berita CNN 2",
                  link: "https://www.cnnindonesia.com/ekonomi/partial-2",
                  pubDate,
                },
              ];
            }
            return [
              {
                title: "Berita Detik 1",
                link: "https://finance.detik.com/berita/partial-3",
                pubDate,
              },
            ];
          },
        },
        articleExtractor: {
          async extract(url: string) {
            return { text: `Konten artikel ${url}. `.repeat(15) };
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_topicSlug, articles) {
            const detikArticle = articles.find((a) => a.sourceName === "Detik");
            if (!detikArticle) {
              throw new Error("Expected Detik article in synthesis batch");
            }

            const digest = await prisma.digest.findUniqueOrThrow({
              where: { digestDate: "2026-12-03" },
            });
            const topic = await prisma.topic.findUniqueOrThrow({
              where: { slug: "ekonomi" },
            });
            const preExistingStory = await prisma.story.create({
              data: {
                digestId: digest.id,
                topicId: topic.id,
                title: "Pre-existing Detik Story",
                summary: "Ringkasan awal.",
                keyPoints: ["Poin awal"],
                perspectiveComparison: [],
                sourceCount: 1,
                createdAt: new Date("2026-12-02T23:00:00.000Z"),
                updatedAt: new Date("2026-12-02T23:00:00.000Z"),
              },
            });
            preExistingStoryId = preExistingStory.id;

            await prisma.sourceArticle.update({
              where: { id: detikArticle.id },
              data: { storyId: preExistingStory.id },
            });

            return JSON.stringify({
              stories: [
                {
                  title: "Partial Link Same-Publisher Story",
                  summary: "Ringkasan partial link.",
                  keyPoints: ["Poin partial link"],
                  perspectiveComparison: [
                    { sourceName: "CNN Indonesia", angle: "Sudut CNN" },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      const { pollRes } = await triggerAndWaitForIngest(app, "secret-123");
      expect(pollRes.status).toBe(200);
      expect(pollRes.body.data.storyCount).toBe(1);

      const digestRes = await request(app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      const items = digestRes.body.data.items as Array<{
        id: string;
        title: string;
        sourceCount: number;
        sourceNames: string[];
      }>;
      const newStoryItem = items.find((item) => item.id !== preExistingStoryId);
      expect(newStoryItem).toBeDefined();
      expect(newStoryItem?.title).toBe("Partial Link Same-Publisher Story");
      expect(newStoryItem?.sourceCount).toBe(1);
      expect(newStoryItem?.sourceNames).toEqual(["CNN Indonesia"]);
      expect(newStoryItem?.sourceCount).toBe(newStoryItem?.sourceNames.length);

      const storyDetailRes = await request(app).get(
        `/api/v1/stories/${newStoryItem!.id}`,
      );
      expect(storyDetailRes.status).toBe(200);
      expect(storyDetailRes.body.data.sourceCount).toBe(1);
      expect(storyDetailRes.body.data.sourceArticles).toHaveLength(2);
    });

    it("backfill migration corrects legacy Story rows with stale article-based sourceCount and unlinked Stories to distinct publisher counts", async () => {
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });
      const topic = await prisma.topic.findUniqueOrThrow({
        where: { slug: "ekonomi" },
      });

      const samePubTime = new Date("2026-12-03T06:00:00.000Z");
      const multiPubTime = new Date("2026-12-03T05:00:00.000Z");
      const unlinkedTime = new Date("2026-12-03T04:00:00.000Z");

      const samePublisherStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: topic.id,
          title: "Legacy Same Publisher Story",
          summary: "Ringkasan same publisher.",
          keyPoints: ["Poin 1"],
          perspectiveComparison: [],
          sourceCount: 2,
          createdAt: samePubTime,
          updatedAt: samePubTime,
        },
      });
      await prisma.sourceArticle.createMany({
        data: [
          {
            digestId: digest.id,
            storyId: samePublisherStory.id,
            sourceName: "CNN Indonesia",
            canonicalUrl: "https://www.cnnindonesia.com/ekonomi/legacy-1",
            title: "Legacy CNN 1",
            publishedAt: samePubTime,
          },
          {
            digestId: digest.id,
            storyId: samePublisherStory.id,
            sourceName: "CNN Indonesia",
            canonicalUrl: "https://www.cnnindonesia.com/ekonomi/legacy-2",
            title: "Legacy CNN 2",
            publishedAt: samePubTime,
          },
        ],
      });

      const multiPublisherStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: topic.id,
          title: "Legacy Multi Publisher Story",
          summary: "Ringkasan multi publisher.",
          keyPoints: ["Poin 1"],
          perspectiveComparison: [],
          sourceCount: 3,
          createdAt: multiPubTime,
          updatedAt: multiPubTime,
        },
      });
      await prisma.sourceArticle.createMany({
        data: [
          {
            digestId: digest.id,
            storyId: multiPublisherStory.id,
            sourceName: "CNN Indonesia",
            canonicalUrl: "https://www.cnnindonesia.com/ekonomi/legacy-3",
            title: "Legacy CNN 3",
            publishedAt: multiPubTime,
          },
          {
            digestId: digest.id,
            storyId: multiPublisherStory.id,
            sourceName: "CNN Indonesia",
            canonicalUrl: "https://www.cnnindonesia.com/ekonomi/legacy-4",
            title: "Legacy CNN 4",
            publishedAt: multiPubTime,
          },
          {
            digestId: digest.id,
            storyId: multiPublisherStory.id,
            sourceName: "Detik",
            canonicalUrl: "https://finance.detik.com/berita/legacy-5",
            title: "Legacy Detik 5",
            publishedAt: multiPubTime,
          },
        ],
      });

      const unlinkedStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: topic.id,
          title: "Legacy Unlinked Story",
          summary: "Ringkasan tanpa artikel.",
          keyPoints: ["Poin 1"],
          perspectiveComparison: [],
          sourceCount: 1,
          createdAt: unlinkedTime,
          updatedAt: unlinkedTime,
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => new Date("2026-12-03T07:00:00.000Z"),
      });

      const preBackfillRes = await request(app).get("/api/v1/digest");
      expect(preBackfillRes.status).toBe(200);
      expect(preBackfillRes.body.data.items[0].id).toBe(samePublisherStory.id);

      const migrationSql = readFileSync(
        path.resolve(
          import.meta.dirname,
          "../prisma/migrations/20261208100000_backfill_story_source_count/migration.sql",
        ),
        "utf8",
      );
      await prisma.$executeRawUnsafe(migrationSql);

      const postBackfillRes = await request(app).get("/api/v1/digest");
      expect(postBackfillRes.status).toBe(200);
      const items = postBackfillRes.body.data.items as Array<{
        id: string;
        sourceCount: number;
        sourceNames: string[];
        updatedAt: string;
      }>;
      expect(items.map((item) => item.id)).toEqual([
        multiPublisherStory.id,
        samePublisherStory.id,
        unlinkedStory.id,
      ]);

      expect(items[0].sourceCount).toBe(2);
      expect(items[0].sourceNames).toEqual(["CNN Indonesia", "Detik"]);
      expect(items[0].updatedAt).toBe(multiPubTime.toISOString());

      expect(items[1].sourceCount).toBe(1);
      expect(items[1].sourceNames).toEqual(["CNN Indonesia"]);
      expect(items[1].updatedAt).toBe(samePubTime.toISOString());

      expect(items[2].sourceCount).toBe(0);
      expect(items[2].sourceNames).toEqual([]);
      expect(items[2].updatedAt).toBe(unlinkedTime.toISOString());

      for (const item of items) {
        expect(item.sourceCount).toBe(item.sourceNames.length);
      }

      // Idempotency check
      await prisma.$executeRawUnsafe(migrationSql);
      const idempotentRes = await request(app).get("/api/v1/digest");
      expect(idempotentRes.status).toBe(200);
      expect(
        (idempotentRes.body.data.items as Array<{ sourceCount: number }>).map(
          (i) => i.sourceCount,
        ),
      ).toEqual([2, 1, 0]);
    });
  });

  describe("Slice 8: Per-Story salvage, keyPoints cap, perspectiveComparison filtering & decoupled general ANTARA cap", () => {
    it("salvages valid Stories when a chunk has unknown or duplicate sourceArticleIds, drops only 0-valid-ID Stories, and logs warnings", async () => {
      const now = new Date("2026-12-03T00:00:00.000Z");
      const freshPubDate = "2026-12-02T23:30:00.000Z";

      const warnCalls: Array<{
        message: string;
        context?: Record<string, unknown>;
      }> = [];
      const errorCalls: Array<{
        message: string;
        context?: Record<string, unknown>;
      }> = [];
      const recordingLogger: Logger = {
        info: () => {},
        warn: (message, context) => {
          warnCalls.push({ message, context });
        },
        error: (message, context) => {
          errorCalls.push({ message, context });
        },
      };

      const feeds: FeedConfig[] = [
        {
          id: "cnn-teknologi",
          sourceName: "CNN Indonesia",
          topicSlug: "teknologi",
          url: "https://www.cnnindonesia.com/teknologi/rss",
        },
      ];

      const app = createApp({
        prisma,
        logger: recordingLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(): Promise<RawRssItem[]> {
            return [
              {
                title: "Artikel Teknologi 1",
                link: "https://www.cnnindonesia.com/teknologi/art-1",
                pubDate: freshPubDate,
              },
              {
                title: "Artikel Teknologi 2",
                link: "https://www.cnnindonesia.com/teknologi/art-2",
                pubDate: freshPubDate,
              },
              {
                title: "Artikel Teknologi 3",
                link: "https://www.cnnindonesia.com/teknologi/art-3",
                pubDate: freshPubDate,
              },
            ];
          },
        },
        articleExtractor: {
          async extract() {
            return { text: "Konten lengkap teknologi. ".repeat(15) };
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_topicSlug, articles) {
            const sorted = [...articles].sort((a, b) =>
              a.title.localeCompare(b.title),
            );
            const [a1, a2] = sorted;
            return JSON.stringify({
              stories: [
                {
                  title: "Story Salvaged Unknown",
                  summary: "Ringkasan story 1",
                  keyPoints: ["Poin 1"],
                  perspectiveComparison: [
                    { sourceName: "CNN Indonesia", angle: "Sudut 1" },
                  ],
                  sourceArticleIds: [a1.id, "hallucinated-id"],
                },
                {
                  title: "Story Dropped Duplicate",
                  summary: "Ringkasan story 2",
                  keyPoints: ["Poin 2"],
                  perspectiveComparison: [],
                  sourceArticleIds: [a1.id],
                },
                {
                  title: "Story Salvaged Mixed Duplicate",
                  summary: "Ringkasan story 3",
                  keyPoints: ["Poin 3"],
                  perspectiveComparison: [
                    { sourceName: "CNN Indonesia", angle: "Sudut 3" },
                  ],
                  sourceArticleIds: [a1.id, a2.id],
                },
                {
                  title: "Story Dropped Unknown Only",
                  summary: "Ringkasan story 4",
                  keyPoints: ["Poin 4"],
                  perspectiveComparison: [],
                  sourceArticleIds: ["unknown-only"],
                },
              ],
            });
          },
        },
      });

      const { pollRes } = await triggerAndWaitForIngest(app, "secret-123");
      expect(pollRes.status).toBe(200);
      expect(pollRes.body.data.articleCount).toBe(3);
      expect(pollRes.body.data.storyCount).toBe(2);
      expect(errorCalls).toEqual([]);
      expect(warnCalls.length).toBeGreaterThanOrEqual(4);

      const digestRes = await request(app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      const titles = digestRes.body.data.items.map(
        (item: { title: string }) => item.title,
      );
      expect(titles.sort()).toEqual([
        "Story Salvaged Mixed Duplicate",
        "Story Salvaged Unknown",
      ]);

      for (const item of digestRes.body.data.items as Array<{ id: string }>) {
        const detail = await request(app).get(`/api/v1/stories/${item.id}`);
        expect(detail.status).toBe(200);
        expect(detail.body.data.sourceArticles).toHaveLength(1);
      }

      const unlinked = await prisma.sourceArticle.findMany({
        where: { storyId: null },
      });
      expect(unlinked).toHaveLength(1);
      expect(unlinked[0].title).toBe("Artikel Teknologi 3");
    });

    it("truncates keyPoints to 5 and filters perspectiveComparison to linked publishers (case-insensitively trimmed) with warn logs without discarding the Story", async () => {
      const now = new Date("2026-12-03T00:00:00.000Z");
      const freshPubDate = "2026-12-02T23:30:00.000Z";

      const warnCalls: Array<{
        message: string;
        context?: Record<string, unknown>;
      }> = [];
      const recordingLogger: Logger = {
        info: () => {},
        warn: (message, context) => {
          warnCalls.push({ message, context });
        },
        error: () => {},
      };

      const feeds: FeedConfig[] = [
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
        },
        {
          id: "detik-finance",
          sourceName: "Detik",
          topicSlug: "ekonomi",
          url: "https://finance.detik.com/rss",
        },
        {
          id: "cnn-teknologi",
          sourceName: "CNN Indonesia",
          topicSlug: "teknologi",
          url: "https://www.cnnindonesia.com/teknologi/rss",
        },
      ];

      const app = createApp({
        prisma,
        logger: recordingLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(url: string): Promise<RawRssItem[]> {
            if (url.includes("cnnindonesia.com/ekonomi")) {
              return [
                {
                  title: "Berita Ekonomi CNN",
                  link: "https://www.cnnindonesia.com/ekonomi/kp-1",
                  pubDate: freshPubDate,
                },
              ];
            }
            if (url.includes("finance.detik.com")) {
              return [
                {
                  title: "Berita Ekonomi Detik",
                  link: "https://finance.detik.com/berita/kp-2",
                  pubDate: freshPubDate,
                },
              ];
            }
            return [
              {
                title: "Berita Teknologi CNN",
                link: "https://www.cnnindonesia.com/teknologi/kp-3",
                pubDate: freshPubDate,
              },
            ];
          },
        },
        articleExtractor: {
          async extract() {
            return { text: "Konten lengkap berita. ".repeat(15) };
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(topicSlug, articles) {
            if (topicSlug === "ekonomi") {
              return JSON.stringify({
                stories: [
                  {
                    title: "Story Ekonomi Sanitised",
                    summary: "Ringkasan ekonomi.",
                    keyPoints: [
                      "Poin 1",
                      "Poin 2",
                      "Poin 3",
                      "Poin 4",
                      "Poin 5",
                      "Poin 6",
                      "Poin 7",
                    ],
                    perspectiveComparison: [
                      { sourceName: "  cnn indonesia ", angle: "Sudut CNN" },
                      { sourceName: "Detik", angle: "Sudut Detik" },
                      { sourceName: "Kompas", angle: "Halusinasi Kompas" },
                      { sourceName: "ANTARA", angle: "Halusinasi ANTARA" },
                    ],
                    sourceArticleIds: articles.map((a) => a.id),
                  },
                ],
              });
            }

            return JSON.stringify({
              stories: [
                {
                  title: "Story Teknologi Exact Five",
                  summary: "Ringkasan teknologi.",
                  keyPoints: ["T1", "T2", "T3", "T4", "T5"],
                  perspectiveComparison: [
                    { sourceName: "Detik", angle: "Unlinked publisher" },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      const { pollRes } = await triggerAndWaitForIngest(app, "secret-123");
      expect(pollRes.status).toBe(200);
      expect(pollRes.body.data.storyCount).toBe(2);

      const digestRes = await request(app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      const items = digestRes.body.data.items as Array<{
        id: string;
        title: string;
      }>;

      const ekonomiItem = items.find(
        (i) => i.title === "Story Ekonomi Sanitised",
      );
      const techItem = items.find(
        (i) => i.title === "Story Teknologi Exact Five",
      );
      expect(ekonomiItem).toBeDefined();
      expect(techItem).toBeDefined();

      const ekonomiDetail = await request(app).get(
        `/api/v1/stories/${ekonomiItem!.id}`,
      );
      expect(ekonomiDetail.status).toBe(200);
      expect(ekonomiDetail.body.data.keyPoints).toEqual([
        "Poin 1",
        "Poin 2",
        "Poin 3",
        "Poin 4",
        "Poin 5",
      ]);
      expect(ekonomiDetail.body.data.perspectiveComparison).toEqual([
        { sourceName: "cnn indonesia", angle: "Sudut CNN" },
        { sourceName: "Detik", angle: "Sudut Detik" },
      ]);

      const techDetail = await request(app).get(
        `/api/v1/stories/${techItem!.id}`,
      );
      expect(techDetail.status).toBe(200);
      expect(techDetail.body.data.keyPoints).toEqual([
        "T1",
        "T2",
        "T3",
        "T4",
        "T5",
      ]);
      expect(techDetail.body.data.perspectiveComparison).toEqual([]);

      const truncationWarns = warnCalls.filter((w) =>
        w.message.toLowerCase().includes("keypoints"),
      );
      expect(truncationWarns).toHaveLength(1);
      expect(
        warnCalls.filter((w) =>
          w.message.toLowerCase().includes("perspectivecomparison"),
        ),
      ).toHaveLength(2);
    });

    it("parses INGEST_MAX_GENERAL_ARTICLES with default 60 and rejects invalid values", () => {
      expect(DEFAULT_MAX_GENERAL_ARTICLES).toBe(60);
      expect(parseMaxGeneralArticles(undefined)).toBe(60);
      expect(parseMaxGeneralArticles("   ")).toBe(60);
      expect(parseMaxGeneralArticles("45")).toBe(45);
      expect(() => parseMaxGeneralArticles("0")).toThrow(
        /INGEST_MAX_GENERAL_ARTICLES/,
      );
      expect(() => parseMaxGeneralArticles("-5")).toThrow(
        /INGEST_MAX_GENERAL_ARTICLES/,
      );
      expect(() => parseMaxGeneralArticles("abc")).toThrow(
        /INGEST_MAX_GENERAL_ARTICLES/,
      );
      expect(() => parseMaxGeneralArticles("2.5")).toThrow(
        /INGEST_MAX_GENERAL_ARTICLES/,
      );
    });

    it("caps general ANTARA pre-classification at 60 independently of maxArticlesPerTopic (20) in chunks of 20 and routes classified articles to synthesis", async () => {
      const now = new Date("2026-12-03T12:00:00.000Z");

      const feeds: FeedConfig[] = [
        {
          id: "antara-top-news",
          sourceName: "ANTARA",
          topicSlug: null,
          url: "https://www.antaranews.com/rss/top-news.xml",
        },
      ];

      const classifyChunkSizes: number[] = [];
      const classifiedIds: string[] = [];
      const synthesizeCalls: Array<{
        topicSlug: CanonicalTopicSlug;
        articleCount: number;
      }> = [];
      const targetTopics: CanonicalTopicSlug[] = [
        "teknologi",
        "internasional",
        "olahraga",
      ];

      const app = createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(): Promise<RawRssItem[]> {
            return Array.from({ length: 65 }, (_, idx) => {
              const num = idx + 1;
              return {
                title: `Berita Umum Antara ${num}`,
                link: `https://www.antaranews.com/berita/cap60-${num}`,
                pubDate: new Date(
                  now.getTime() - (65 - num) * 60_000,
                ).toISOString(),
              };
            });
          },
        },
        articleExtractor: {
          async extract() {
            return { text: "Konten lengkap berita ANTARA. ".repeat(15) };
          },
        },
        storySynthesizer: {
          async classifyTopics(articles) {
            classifyChunkSizes.push(articles.length);
            return JSON.stringify({
              classifications: articles.map((a) => {
                const topicSlug =
                  targetTopics[classifiedIds.length % targetTopics.length];
                classifiedIds.push(a.id);
                return {
                  articleId: a.id,
                  topicSlug,
                };
              }),
            });
          },
          async synthesizeTopic(topicSlug, articles) {
            synthesizeCalls.push({ topicSlug, articleCount: articles.length });
            return JSON.stringify({
              stories: [
                {
                  title: `Story ${topicSlug}`,
                  summary: `Ringkasan ${topicSlug}.`,
                  keyPoints: [`Poin ${topicSlug}`],
                  perspectiveComparison: [
                    { sourceName: "ANTARA", angle: "Sudut ANTARA" },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      const { pollRes } = await triggerAndWaitForIngest(app, "secret-123");
      expect(pollRes.status).toBe(200);
      expect(pollRes.body.data.articleCount).toBe(65);
      expect(classifyChunkSizes).toEqual([20, 20, 20]);
      expect(classifiedIds).toHaveLength(60);

      expect(synthesizeCalls).toHaveLength(3);
      expect(synthesizeCalls.map((c) => c.topicSlug).sort()).toEqual([
        "internasional",
        "olahraga",
        "teknologi",
      ]);
      for (const call of synthesizeCalls) {
        expect(call.articleCount).toBe(20);
      }
      expect(pollRes.body.data.storyCount).toBe(3);
    });
  });

  describe("Slice 9: Single-pass same-day Story merge", () => {
    const userId = "00000000-0000-4000-8000-000000000001";
    const auth = { Authorization: "Bearer token-a" };
    const SLOT_1 = new Date("2026-12-03T00:00:00.000Z"); // 07:00 WIB
    const SLOT_2 = new Date("2026-12-03T05:00:00.000Z"); // 12:00 WIB

    type SynthesizeHandler = (
      topicSlug: CanonicalTopicSlug,
      articles: readonly SynthesisArticleInput[],
      opts: SynthesizeTopicOptions | undefined,
    ) => unknown;

    interface MergeHarness {
      app: ReturnType<typeof createApp>;
      warnMessages: string[];
      synthesizeCalls: Array<{
        topicSlug: CanonicalTopicSlug;
        articles: readonly SynthesisArticleInput[];
        opts: SynthesizeTopicOptions | undefined;
      }>;
      setNow(next: Date): void;
      setHandler(handler: SynthesizeHandler): void;
      setRssItems(items: (url: string) => RawRssItem[]): void;
    }

    function buildMergeHarness(): MergeHarness {
      let currentNow = SLOT_1;
      let handler: SynthesizeHandler = () => ({ stories: [] });
      let rssItems: (url: string) => RawRssItem[] = () => [];
      const warnMessages: string[] = [];
      const synthesizeCalls: MergeHarness["synthesizeCalls"] = [];

      const feeds: FeedConfig[] = [
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
        },
        {
          id: "detik-finance",
          sourceName: "Detik",
          topicSlug: "ekonomi",
          url: "https://finance.detik.com/rss",
        },
      ];
      const authVerifier: AuthVerifier = {
        async verifyToken(token: string) {
          return token === "token-a"
            ? {
                ok: true,
                user: {
                  id: userId,
                  email: "a@example.com",
                  displayName: "User A",
                },
              }
            : { ok: false, reason: "invalid" };
        },
      };
      const storyChatAgent: StoryChatAgent = {
        async *streamReply() {
          yield { type: "delta", text: "Jawaban terkait BI [1]." };
        },
      };

      const app = createApp({
        prisma,
        logger: {
          info: () => {},
          warn: (message) => {
            warnMessages.push(message);
          },
          error: () => {},
        },
        ingestSecret: "secret-123",
        now: () => currentNow,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        authVerifier,
        storyChatAgent,
        dailyQuotaLimit: 5,
        rssFetcher: {
          async fetchFeed(url: string): Promise<RawRssItem[]> {
            return rssItems(url);
          },
        },
        articleExtractor: {
          async extract(url: string) {
            return { text: `Konten ${url}. `.repeat(20) };
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(topicSlug, articles, opts) {
            synthesizeCalls.push({ topicSlug, articles, opts });
            return JSON.stringify(handler(topicSlug, articles, opts));
          },
        },
      });

      return {
        app,
        warnMessages,
        synthesizeCalls,
        setNow: (next) => {
          currentNow = next;
        },
        setHandler: (next) => {
          handler = next;
        },
        setRssItems: (next) => {
          rssItems = next;
        },
      };
    }

    async function seedDay1Story(
      title: string,
      digestDate = "2026-12-02",
    ): Promise<{ id: string }> {
      const topic = await prisma.topic.findUniqueOrThrow({
        where: { slug: "ekonomi" },
        select: { id: true },
      });
      const digest = await prisma.digest.upsert({
        where: { digestDate },
        create: { digestDate },
        update: {},
      });
      return prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: topic.id,
          title,
          summary: `Ringkasan ${title}`,
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
        select: { id: true },
      });
    }

    it("merges a later-slot article into the existing same-day Story in one LLM pass, preserving Story.id, Storyline link, Bookmark, ReadingHistory and ChatThread", async () => {
      const day1Story = await seedDay1Story("Berita BI Kemarin");
      const harness = buildMergeHarness();
      let slot: 1 | 2 = 1;

      harness.setRssItems((url) => {
        const pubDate = (slot === 1 ? SLOT_1 : SLOT_2).toISOString();
        if (url.includes("cnnindonesia.com")) {
          return [
            {
              title: "BI Tahan Suku Bunga Acuan",
              link: "https://www.cnnindonesia.com/ekonomi/merge-cnn",
              pubDate: SLOT_1.toISOString(),
            },
          ];
        }
        return slot === 1
          ? []
          : [
              {
                title: "Suku Bunga BI Tetap, IHSG Menguat",
                link: "https://finance.detik.com/berita/merge-detik",
                pubDate,
              },
            ];
      });

      harness.setHandler((_slug, articles, opts) => {
        if (slot === 1) {
          return {
            stories: [
              {
                title: "BI Tahan Suku Bunga",
                summary: "BI mempertahankan suku bunga.",
                keyPoints: ["Suku bunga tetap"],
                perspectiveComparison: [
                  { sourceName: "CNN Indonesia", angle: "Fokus perbankan" },
                ],
                sourceArticleIds: articles.map((a) => a.id),
                continuesStoryId: day1Story.id,
                whatsNew: "Perkembangan pagi dari CNN.",
              },
            ],
          };
        }
        return {
          stories: [
            {
              title: "BI Tahan Suku Bunga, Pasar Respons Positif",
              summary: "BI menahan suku bunga dan IHSG menguat.",
              keyPoints: ["Suku bunga tetap", "IHSG menguat"],
              perspectiveComparison: [
                { sourceName: "CNN Indonesia", angle: "Fokus perbankan" },
                { sourceName: "Detik", angle: "Fokus pasar saham" },
                { sourceName: "Kompas", angle: "Halusinasi" },
              ],
              sourceArticleIds: articles.map((a) => a.id),
              mergeIntoStoryId: opts?.existingStories?.[0]?.id ?? null,
              continuesStoryId: null,
              whatsNew: null,
            },
          ],
        };
      });

      // Slot 1: creates the Story, linked to yesterday's Story.
      harness.setNow(SLOT_1);
      const { pollRes: run1 } = await triggerAndWaitForIngest(
        harness.app,
        "secret-123",
      );
      expect(run1.status).toBe(200);
      expect(run1.body.data.storyCount).toBe(1);
      expect(harness.synthesizeCalls).toHaveLength(1);
      expect(harness.synthesizeCalls[0].opts?.existingStories ?? []).toEqual(
        [],
      );

      const slot1Story = await prisma.story.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      expect(slot1Story.previousStoryId).toBe(day1Story.id);
      expect(slot1Story.sourceCount).toBe(1);

      // User state on the morning Story.
      const bookmarkRes = await request(harness.app)
        .post(`/api/v1/bookmarks/${slot1Story.id}`)
        .set(auth);
      expect(bookmarkRes.status).toBe(201);
      const readRes = await request(harness.app)
        .get(`/api/v1/stories/${slot1Story.id}`)
        .set(auth);
      expect(readRes.status).toBe(200);
      const chatRes = await request(harness.app)
        .post(`/api/v1/stories/${slot1Story.id}/chat/messages`)
        .set(auth)
        .send({ content: "Apa intinya?" })
        .buffer(true);
      expect(chatRes.status).toBe(200);

      // Slot 2: Detik covers the same event -> merged in place.
      slot = 2;
      harness.setNow(SLOT_2);
      const { pollRes: run2 } = await triggerAndWaitForIngest(
        harness.app,
        "secret-123",
      );
      expect(run2.status).toBe(200);
      expect(run2.body.data.storyCount).toBe(1);

      expect(harness.synthesizeCalls).toHaveLength(2);
      const slot2Existing = harness.synthesizeCalls[1].opts?.existingStories;
      expect(slot2Existing).toEqual([
        {
          id: slot1Story.id,
          title: "BI Tahan Suku Bunga",
          summary: "BI mempertahankan suku bunga.",
          keyPoints: ["Suku bunga tetap"],
          perspectiveComparison: [
            { sourceName: "CNN Indonesia", angle: "Fokus perbankan" },
          ],
          sourceNames: ["CNN Indonesia"],
        },
      ]);

      const digestRes = await request(harness.app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      expect(digestRes.body.data.items).toHaveLength(1);
      expect(digestRes.body.data.items[0]).toMatchObject({
        id: slot1Story.id,
        title: "BI Tahan Suku Bunga, Pasar Respons Positif",
        summary: "BI menahan suku bunga dan IHSG menguat.",
        sourceCount: 2,
        sourceNames: ["CNN Indonesia", "Detik"],
        updatedAt: SLOT_2.toISOString(),
        whatsNew: "Perkembangan pagi dari CNN.",
        continuesFrom: { id: day1Story.id },
      });

      const detailRes = await request(harness.app).get(
        `/api/v1/stories/${slot1Story.id}`,
      );
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.keyPoints).toEqual([
        "Suku bunga tetap",
        "IHSG menguat",
      ]);
      expect(detailRes.body.data.perspectiveComparison).toEqual([
        { sourceName: "CNN Indonesia", angle: "Fokus perbankan" },
        { sourceName: "Detik", angle: "Fokus pasar saham" },
      ]);
      expect(detailRes.body.data.sourceCount).toBe(2);
      expect(detailRes.body.data.sourceArticles).toHaveLength(2);
      expect(detailRes.body.data.previousStory.id).toBe(day1Story.id);
      expect(detailRes.body.data.whatsNew).toBe("Perkembangan pagi dari CNN.");
      expect(harness.warnMessages.join("|").toLowerCase()).toContain(
        "perspectivecomparison",
      );

      const merged = await prisma.story.findUniqueOrThrow({
        where: { id: slot1Story.id },
      });
      expect(merged.createdAt.toISOString()).toBe(SLOT_1.toISOString());
      expect(merged.updatedAt.toISOString()).toBe(SLOT_2.toISOString());

      // User state survives the merge.
      const bookmarks = await request(harness.app)
        .get("/api/v1/bookmarks")
        .set(auth);
      expect(
        bookmarks.body.data.items.map((i: { id: string }) => i.id),
      ).toEqual([slot1Story.id]);
      const history = await request(harness.app)
        .get("/api/v1/history")
        .set(auth);
      expect(history.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        slot1Story.id,
      ]);
      const thread = await request(harness.app)
        .get(`/api/v1/stories/${slot1Story.id}/chat`)
        .set(auth);
      expect(thread.status).toBe(200);
      expect(thread.body.data.messages).toHaveLength(2);
    });

    const cnnItem: RawRssItem = {
      title: "BI Tahan Suku Bunga Acuan",
      link: "https://www.cnnindonesia.com/ekonomi/edge-cnn",
      pubDate: SLOT_1.toISOString(),
    };

    function detikItems(count: number): RawRssItem[] {
      return Array.from({ length: count }, (_, idx) => ({
        title: `Berita Detik ${idx + 1}`,
        link: `https://finance.detik.com/berita/edge-detik-${idx + 1}`,
        pubDate: SLOT_2.toISOString(),
      }));
    }

    function story(
      articleIds: string[],
      title: string,
      perspectives: string[],
      extra: Record<string, unknown> = {},
    ) {
      return {
        title,
        summary: `Ringkasan ${title}`,
        keyPoints: ["k"],
        perspectiveComparison: perspectives.map((sourceName) => ({
          sourceName,
          angle: `Sudut ${sourceName}`,
        })),
        sourceArticleIds: articleIds,
        ...extra,
      };
    }

    it("lets mergeIntoStoryId win over continuesStoryId/whatsNew without consuming the Storyline candidate", async () => {
      const day1A = await seedDay1Story("Hari 1 A");
      const day1B = await seedDay1Story("Hari 1 B");
      const harness = buildMergeHarness();
      let slot: 1 | 2 = 1;
      harness.setRssItems((url) =>
        url.includes("cnnindonesia.com")
          ? [cnnItem]
          : slot === 1
            ? []
            : detikItems(2),
      );
      harness.setHandler((_slug, articles, opts) =>
        slot === 1
          ? {
              stories: [
                story(
                  articles.map((a) => a.id),
                  "Story Pagi",
                  ["CNN Indonesia"],
                  { continuesStoryId: day1A.id, whatsNew: "Awal A" },
                ),
              ],
            }
          : {
              stories: [
                story([articles[0].id], "Story Digabung", ["Detik"], {
                  mergeIntoStoryId: opts?.existingStories?.[0]?.id,
                  continuesStoryId: day1B.id,
                  whatsNew: "Seharusnya diabaikan",
                }),
                story([articles[1].id], "Story Lanjutan B", ["Detik"], {
                  mergeIntoStoryId: null,
                  continuesStoryId: day1B.id,
                  whatsNew: "Lanjutan B",
                }),
              ],
            },
      );

      harness.setNow(SLOT_1);
      await triggerAndWaitForIngest(harness.app, "secret-123");
      const slot1Story = await prisma.story.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      expect(slot1Story.previousStoryId).toBe(day1A.id);

      slot = 2;
      harness.setNow(SLOT_2);
      const { pollRes } = await triggerAndWaitForIngest(
        harness.app,
        "secret-123",
      );
      expect(pollRes.body.data.storyCount).toBe(2);
      expect(harness.warnMessages.join("|")).toContain(
        "mergeIntoStoryId takes precedence",
      );

      const merged = await prisma.story.findUniqueOrThrow({
        where: { id: slot1Story.id },
      });
      expect(merged.title).toBe("Story Digabung");
      expect(merged.previousStoryId).toBe(day1A.id);
      expect(merged.whatsNew).toBe("Awal A");

      const created = await prisma.story.findFirstOrThrow({
        where: { title: "Story Lanjutan B" },
      });
      expect(created.previousStoryId).toBe(day1B.id);
      expect(created.whatsNew).toBe("Lanjutan B");
    });

    it("falls back to creating new Stories with a warning on duplicate or unknown mergeIntoStoryId claims", async () => {
      const harness = buildMergeHarness();
      let slot: 1 | 2 = 1;
      harness.setRssItems((url) =>
        url.includes("cnnindonesia.com")
          ? [cnnItem]
          : slot === 1
            ? []
            : detikItems(3),
      );
      harness.setHandler((_slug, articles, opts) => {
        if (slot === 1) {
          return {
            stories: [
              story(
                articles.map((a) => a.id),
                "Story Pagi",
                ["CNN Indonesia"],
              ),
            ],
          };
        }
        const targetId = opts?.existingStories?.[0]?.id;
        return {
          stories: [
            story([articles[0].id], "Cluster Merge", ["Detik"], {
              mergeIntoStoryId: targetId,
            }),
            story(
              [articles[1].id],
              "Cluster Duplicate",
              ["CNN Indonesia", "Detik"],
              { mergeIntoStoryId: targetId },
            ),
            story([articles[2].id], "Cluster Unknown", ["Detik"], {
              mergeIntoStoryId: "00000000-0000-4000-8000-999999999999",
            }),
          ],
        };
      });

      harness.setNow(SLOT_1);
      await triggerAndWaitForIngest(harness.app, "secret-123");
      const slot1Story = await prisma.story.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-03" } },
      });

      slot = 2;
      harness.setNow(SLOT_2);
      const { pollRes } = await triggerAndWaitForIngest(
        harness.app,
        "secret-123",
      );
      expect(pollRes.body.data.storyCount).toBe(3);

      const warns = harness.warnMessages.join("|");
      expect(warns).toContain("Duplicate mergeIntoStoryId");
      expect(warns).toContain("Unknown mergeIntoStoryId");

      const stories = await prisma.story.findMany({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      expect(stories).toHaveLength(3);
      const byTitle = new Map(stories.map((s) => [s.title, s]));
      expect(byTitle.get("Cluster Merge")?.id).toBe(slot1Story.id);
      expect(byTitle.get("Cluster Merge")?.sourceCount).toBe(2);
      expect(byTitle.get("Cluster Duplicate")?.sourceCount).toBe(1);
      expect(byTitle.get("Cluster Unknown")?.sourceCount).toBe(1);
      expect(byTitle.get("Cluster Duplicate")?.perspectiveComparison).toEqual([
        { sourceName: "Detik", angle: "Sudut Detik" },
      ]);
    });

    it("passes at most 20 same-day Stories of the Topic ordered by updatedAt desc with distinct sourceNames, and none on force rebuilds", async () => {
      const [ekonomi, teknologi] = await Promise.all([
        prisma.topic.findUniqueOrThrow({ where: { slug: "ekonomi" } }),
        prisma.topic.findUniqueOrThrow({ where: { slug: "teknologi" } }),
      ]);
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });
      const seeded: Array<{ id: string; title: string }> = [];
      for (let i = 0; i < 22; i += 1) {
        seeded.push(
          await prisma.story.create({
            data: {
              digestId: digest.id,
              topicId: ekonomi.id,
              title: `Story ${i}`,
              summary: `Ringkasan ${i}`,
              keyPoints: ["k"],
              perspectiveComparison: [],
              sourceCount: 1,
              createdAt: SLOT_1,
              updatedAt: new Date(SLOT_1.getTime() + i * 60_000),
            },
            select: { id: true, title: true },
          }),
        );
      }
      await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: teknologi.id,
          title: "Story Teknologi",
          summary: "Ringkasan teknologi",
          keyPoints: ["k"],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date(SLOT_1.getTime() + 60 * 60_000),
        },
      });
      const newest = seeded[21];
      const sources: Array<[string, string]> = [
        ["CNN Indonesia", "a"],
        ["CNN Indonesia", "b"],
        ["Detik", "c"],
      ];
      for (const [sourceName, key] of sources) {
        await prisma.sourceArticle.create({
          data: {
            digestId: digest.id,
            storyId: newest.id,
            sourceName,
            canonicalUrl: `https://example.com/seed-${key}`,
            title: `Seed ${key}`,
            publishedAt: SLOT_1,
          },
        });
      }

      const harness = buildMergeHarness();
      harness.setRssItems((url) =>
        url.includes("finance.detik.com") ? detikItems(1) : [],
      );
      harness.setNow(SLOT_2);

      await triggerAndWaitForIngest(harness.app, "secret-123");
      expect(harness.synthesizeCalls).toHaveLength(1);
      const existing = harness.synthesizeCalls[0].opts?.existingStories ?? [];
      expect(existing).toHaveLength(20);
      expect(existing.map((s) => s.title)).toEqual(
        Array.from({ length: 20 }, (_, idx) => `Story ${21 - idx}`),
      );
      expect(existing[0].sourceNames).toEqual(["CNN Indonesia", "Detik"]);

      await triggerAndWaitForIngest(harness.app, "secret-123", {
        force: true,
      });
      expect(harness.synthesizeCalls).toHaveLength(2);
      expect(harness.synthesizeCalls[1].opts?.existingStories ?? []).toEqual(
        [],
      );
    });

    it("persists structured brief, caps highlights & suggestedQuestions, and derives keyPoints automatically", async () => {
      const harness = buildMergeHarness();
      harness.setRssItems((url) =>
        url.includes("finance.detik.com") ? detikItems(1) : [],
      );
      harness.setHandler((_topicSlug, articles) => ({
        stories: [
          {
            title: "Suku Bunga Acuan Tetap",
            summary: "Bank Indonesia menahan suku bunga acuan bulan ini.",
            brief: {
              highlights: [
                { heading: "Poin Satu", body: "Penjelasan satu." },
                { heading: "Poin Dua:", body: "Penjelasan dua." },
                { heading: "Poin Tiga", body: "Penjelasan tiga." },
                { heading: "Poin Empat", body: "Penjelasan empat." },
                { heading: "Poin Lima", body: "Penjelasan lima." },
              ],
              whyItMatters: "Menjaga stabilitas cicilan kredit masyarakat.",
              suggestedQuestions: [
                "Apa dampaknya ke KPR?",
                "Apa dampaknya ke KPR?",
                "Kapan rapat BI berikutnya?",
                "Bagaimana respons pasar?",
                "Pertanyaan kelima berlebih?",
              ],
            },
            perspectiveComparison: [],
            sourceArticleIds: [articles[0].id],
          },
        ],
      }));

      await triggerAndWaitForIngest(harness.app, "secret-123");

      const digestRes = await request(harness.app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      const storyId = digestRes.body.data.items[0].id;

      const detailRes = await request(harness.app).get(
        `/api/v1/stories/${storyId}`,
      );
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.brief.highlights).toHaveLength(4);
      expect(detailRes.body.data.brief.highlights[1].heading).toBe("Poin Dua");
      expect(detailRes.body.data.brief.whyItMatters).toBe(
        "Menjaga stabilitas cicilan kredit masyarakat.",
      );
      expect(detailRes.body.data.brief.suggestedQuestions).toEqual([
        "Apa dampaknya ke KPR?",
        "Kapan rapat BI berikutnya?",
        "Bagaimana respons pasar?",
      ]);
      expect(detailRes.body.data.keyPoints).toEqual([
        "Poin Satu: Penjelasan satu.",
        "Poin Dua: Penjelasan dua.",
        "Poin Tiga: Penjelasan tiga.",
        "Poin Empat: Penjelasan empat.",
      ]);
    });
  });
});
