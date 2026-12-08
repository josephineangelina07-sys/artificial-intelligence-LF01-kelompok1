import { readFileSync } from "node:fs";
import path from "node:path";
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
import type { AuthVerifier } from "../src/lib/auth.js";
import type { StoryChatAgent } from "../src/lib/chat/openrouter.js";
import type { RawRssItem } from "../src/lib/ingest/adapters.js";
import {
  getNextIngestSlotUtc,
  parseEnableInProcessCron,
} from "../src/lib/ingest/cron.js";
import type { FeedConfig } from "../src/lib/ingest/feeds.js";
import type {
  StorySynthesizer,
  SynthesisArticleInput,
  SynthesizeTopicOptions,
} from "../src/lib/ingest/openrouter.js";
import {
  DEFAULT_MAX_ARTICLE_PROMPT_CHARS,
  DEFAULT_MAX_ARTICLES_PER_TOPIC,
  DEFAULT_MAX_GENERAL_ARTICLES,
  parseMaxArticlesPerTopic,
  parseMaxGeneralArticles,
  selectArticlesForTopic,
} from "../src/lib/ingest/synthesizer.js";
import type { PersistedIngestArticle } from "../src/lib/ingest/collector.js";
import type { Logger } from "../src/lib/logger.js";
import { triggerAndWaitForIngest } from "./helpers/ingest.js";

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

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.ingestRun.deleteMany();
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

describe("POST /api/v1/internal/ingest LLM synthesis & cron HTTP seam", () => {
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

  describe("Slice 1: Per-Topic synthesis & general ANTARA classification", () => {
    it("classifies general ANTARA articles, clusters per-Topic via StorySynthesizer, persists Stories & links SourceArticles, and serves them via Digest & Story endpoints", async () => {
      const now = new Date("2026-12-03T00:00:00.000Z"); // 07:00 WIB
      const freshPubDate = "2026-12-02T23:30:00.000Z";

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
          id: "antara-top-news",
          sourceName: "ANTARA",
          topicSlug: null,
          url: "https://www.antaranews.com/rss/top-news.xml",
        },
        {
          id: "cnn-teknologi",
          sourceName: "CNN Indonesia",
          topicSlug: "teknologi",
          url: "https://www.cnnindonesia.com/teknologi/rss",
        },
      ];

      const classifyCalls: SynthesisArticleInput[][] = [];
      const synthesizeCalls: Array<{
        topicSlug: CanonicalTopicSlug;
        articles: readonly SynthesisArticleInput[];
      }> = [];

      const fakeSynthesizer: StorySynthesizer = {
        async classifyTopics(articles) {
          classifyCalls.push([...articles]);
          return JSON.stringify({
            classifications: articles.map((a) => ({
              articleId: a.id,
              topicSlug: "ekonomi",
            })),
          });
        },
        async synthesizeTopic(topicSlug, articles) {
          synthesizeCalls.push({ topicSlug, articles });
          if (topicSlug === "ekonomi") {
            return JSON.stringify({
              stories: [
                {
                  title:
                    "BI Pertahankan Suku Bunga Acuan di Tengah Stabilitas Rupiah",
                  summary:
                    "Bank Indonesia mempertahankan suku bunga acuan sementara pasar merespons positif stabilitas nilai tukar.",
                  keyPoints: [
                    "BI menahan suku bunga acuan pada level saat ini",
                    "Nilai tukar rupiah tetap stabil menurut pelaku pasar",
                  ],
                  perspectiveComparison: [
                    {
                      sourceName: "CNN Indonesia",
                      angle:
                        "Menyoroti dampak kebijakan terhadap sektor perbankan",
                    },
                    {
                      sourceName: "Detik",
                      angle: "Menekankan respons pasar saham domestik",
                    },
                    {
                      sourceName: "ANTARA",
                      angle: "Mengutip pernyataan resmi gubernur bank sentral",
                    },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          }

          return JSON.stringify({
            stories: [
              {
                title: "Peluncuran Pusat Data AI Baru di Jakarta",
                summary:
                  "Infrastruktur pusat data AI baru mulai beroperasi untuk mendukung ekosistem digital nasional.",
                keyPoints: ["Kapasitas pusat data fokus pada komputasi AI"],
                perspectiveComparison: [
                  {
                    sourceName: "CNN Indonesia",
                    angle: "Fokus pada investasi infrastruktur cloud domestik",
                  },
                ],
                sourceArticleIds: articles.map((a) => a.id),
              },
            ],
          });
        },
      };

      const app = createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(url: string): Promise<RawRssItem[]> {
            if (url.includes("cnnindonesia.com/ekonomi")) {
              return [
                {
                  title: "BI Tahan Suku Bunga Acuan",
                  link: "https://www.cnnindonesia.com/ekonomi/20261203/bi-suku-bunga",
                  pubDate: freshPubDate,
                },
              ];
            }
            if (url.includes("finance.detik.com")) {
              return [
                {
                  title: "IHSG Menguat Usai Keputusan Suku Bunga BI",
                  link: "https://finance.detik.com/berita-ekonomi-bisnis/d-100/ihsg-menguat",
                  pubDate: freshPubDate,
                },
              ];
            }
            if (url.includes("antaranews.com")) {
              return [
                {
                  title: "Gubernur BI Jelaskan Arah Kebijakan Moneter",
                  link: "https://www.antaranews.com/berita/2001/arah-moneter-bi",
                  pubDate: freshPubDate,
                },
              ];
            }
            return [
              {
                title: "Pusat Data AI Beroperasi di Jakarta",
                link: "https://www.cnnindonesia.com/teknologi/20261203/pusat-data-ai",
                pubDate: freshPubDate,
              },
            ];
          },
        },
        articleExtractor: {
          async extract(url: string) {
            return {
              text: `INTERNAL_EXTRACTED_SECRET ${url} `.repeat(20),
            };
          },
        },
        storySynthesizer: fakeSynthesizer,
      });

      const { pollRes: ingestRes } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );

      expect(ingestRes.status).toBe(200);
      expect(ingestRes.body.data).toMatchObject({
        succeededSources: ["ANTARA", "CNN Indonesia", "Detik"],
        failedSources: [],
        articleCount: 4,
        storyCount: 2,
        durationMs: expect.any(Number),
      });

      expect(classifyCalls).toHaveLength(1);
      expect(classifyCalls[0]).toHaveLength(1);
      expect(classifyCalls[0][0].sourceName).toBe("ANTARA");

      expect(synthesizeCalls).toHaveLength(2);
      const ekonomiCall = synthesizeCalls.find(
        (c) => c.topicSlug === "ekonomi",
      );
      const techCall = synthesizeCalls.find((c) => c.topicSlug === "teknologi");
      expect(ekonomiCall?.articles).toHaveLength(3);
      expect(techCall?.articles).toHaveLength(1);

      const storedStories = await prisma.story.findMany({
        include: { topic: true, sourceArticles: true },
        orderBy: { sourceCount: "desc" },
      });
      expect(storedStories).toHaveLength(2);
      expect(storedStories[0].topic.slug).toBe("ekonomi");
      expect(storedStories[0].sourceCount).toBe(3);
      expect(storedStories[0].sourceArticles).toHaveLength(3);
      expect(storedStories[1].topic.slug).toBe("teknologi");
      expect(storedStories[1].sourceCount).toBe(1);
      expect(storedStories[1].sourceArticles).toHaveLength(1);

      const digestRes = await request(app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      expect(digestRes.body.data.items).toHaveLength(2);
      expect(digestRes.body.data.items[0].sourceCount).toBe(3);
      expect(digestRes.body.data.items[0].sourceNames).toEqual([
        "ANTARA",
        "CNN Indonesia",
        "Detik",
      ]);

      const storyDetailRes = await request(app).get(
        `/api/v1/stories/${storedStories[0].id}`,
      );
      expect(storyDetailRes.status).toBe(200);
      expect(storyDetailRes.body.data.sourceCount).toBe(3);
      expect(storyDetailRes.body.data.sourceArticles).toHaveLength(3);
      expect(JSON.stringify(storyDetailRes.body)).not.toContain(
        "INTERNAL_EXTRACTED_SECRET",
      );
    });
  });

  describe("Slice 2: Malformed LLM output & strict top-level schema validation", () => {
    it("isolates malformed JSON and top-level Zod failures per-Topic without failing valid topics", async () => {
      const now = new Date("2026-12-03T00:00:00.000Z");
      const freshPubDate = "2026-12-02T23:30:00.000Z";

      const feeds: FeedConfig[] = [
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
        },
        {
          id: "cnn-teknologi",
          sourceName: "CNN Indonesia",
          topicSlug: "teknologi",
          url: "https://www.cnnindonesia.com/teknologi/rss",
        },
        {
          id: "antara-top-news",
          sourceName: "ANTARA",
          topicSlug: null,
          url: "https://www.antaranews.com/rss/top-news.xml",
        },
      ];

      let techMode: "bad-json" | "zod-fail" = "bad-json";
      const errorCalls: Array<{
        message: string;
        context?: Record<string, unknown>;
      }> = [];
      const recordingLogger: Logger = {
        info: () => {},
        warn: () => {},
        error: (message, context) => {
          errorCalls.push({ message, context });
        },
      };

      const app = createApp({
        prisma,
        logger: recordingLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(url: string): Promise<RawRssItem[]> {
            if (url.includes("ekonomi")) {
              return [
                {
                  title: `Ekonomi Valid ${techMode}`,
                  link: `https://www.cnnindonesia.com/ekonomi/${techMode}`,
                  pubDate: freshPubDate,
                },
              ];
            }
            if (url.includes("teknologi")) {
              return [
                {
                  title: `Teknologi A ${techMode}`,
                  link: `https://www.cnnindonesia.com/teknologi/${techMode}-a`,
                  pubDate: freshPubDate,
                },
                {
                  title: `Teknologi B ${techMode}`,
                  link: `https://www.cnnindonesia.com/teknologi/${techMode}-b`,
                  pubDate: freshPubDate,
                },
              ];
            }
            return [
              {
                title: `Antara Umum ${techMode}`,
                link: `https://www.antaranews.com/berita/${techMode}`,
                pubDate: freshPubDate,
              },
            ];
          },
        },
        articleExtractor: {
          async extract() {
            return { text: "Konten lengkap artikel berita. ".repeat(15) };
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            // Malformed classification response must be skipped without failing pre-tagged topics
            return "{ not-valid-json";
          },
          async synthesizeTopic(topicSlug, articles) {
            if (topicSlug === "ekonomi") {
              return JSON.stringify({
                stories: [
                  {
                    title: `Story Ekonomi ${techMode}`,
                    summary: "Ringkasan ekonomi valid.",
                    keyPoints: ["Poin ekonomi"],
                    perspectiveComparison: [
                      { sourceName: "CNN Indonesia", angle: "Fokus makro" },
                    ],
                    sourceArticleIds: articles.map((a) => a.id),
                  },
                ],
              });
            }

            if (techMode === "bad-json") {
              return "{broken-json";
            }
            return JSON.stringify({
              stories: [
                {
                  title: "",
                  summary: "Missing keyPoints",
                  keyPoints: [],
                  perspectiveComparison: [],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      for (const mode of ["bad-json", "zod-fail"] as const) {
        await resetDatabase(prisma);
        await seedCanonicalTopics(prisma);
        errorCalls.length = 0;
        techMode = mode;

        const { pollRes: res } = await triggerAndWaitForIngest(
          app,
          "secret-123",
        );

        expect(res.status).toBe(200);
        expect(res.body.data.articleCount).toBe(4);
        expect(res.body.data.storyCount).toBe(1);
        expect(
          errorCalls.some((e) => e.message === "Topic synthesis failed"),
        ).toBe(true);

        const stories = await prisma.story.findMany({
          include: { topic: true },
        });
        expect(stories).toHaveLength(1);
        expect(stories[0].topic.slug).toBe("ekonomi");

        const unclustered = await prisma.sourceArticle.findMany({
          where: { storyId: null },
          orderBy: { canonicalUrl: "asc" },
        });
        expect(unclustered).toHaveLength(3); // 2 teknologi + 1 unclassified ANTARA
      }
    });
  });

  describe("Slice 3: Incremental append-new refresh on existing digestDate", () => {
    it("clusters only newly ingested articles, preserves existing Story IDs & timestamps, and refreshes Digest.updatedAt even when 0 new articles arrive", async () => {
      let currentNow = new Date("2026-12-03T00:00:00.000Z"); // 07:00 WIB
      let phase: 1 | 2 | 3 = 1;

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

      const synthesizeBatches: SynthesisArticleInput[][] = [];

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
            const batch1: RawRssItem[] = isCnn
              ? [
                  {
                    title: "Berita Pagi CNN",
                    link: "https://www.cnnindonesia.com/ekonomi/pagi-1",
                    pubDate,
                  },
                ]
              : [
                  {
                    title: "Berita Pagi Detik",
                    link: "https://finance.detik.com/berita/pagi-2",
                    pubDate,
                  },
                ];

            if (phase === 1) {
              return batch1;
            }

            const batch2: RawRssItem[] = isCnn
              ? [
                  {
                    title: "Berita Siang CNN",
                    link: "https://www.cnnindonesia.com/ekonomi/siang-1",
                    pubDate,
                  },
                ]
              : [
                  {
                    title: "Berita Siang Detik",
                    link: "https://finance.detik.com/berita/siang-2",
                    pubDate,
                  },
                ];

            return [...batch1, ...batch2];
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
            synthesizeBatches.push([...articles]);
            return JSON.stringify({
              stories: [
                {
                  title: `Story Batch ${synthesizeBatches.length}`,
                  summary: `Ringkasan batch ${synthesizeBatches.length}`,
                  keyPoints: [`Poin batch ${synthesizeBatches.length}`],
                  perspectiveComparison: [
                    { sourceName: "CNN Indonesia", angle: "Sudut CNN" },
                    { sourceName: "Detik", angle: "Sudut Detik" },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      // Run 1 at 07:00 WIB
      const { pollRes: res1 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(res1.status).toBe(200);
      expect(res1.body.data.articleCount).toBe(2);
      expect(res1.body.data.storyCount).toBe(1);

      const firstStory = await prisma.story.findFirstOrThrow({
        include: { sourceArticles: { orderBy: { canonicalUrl: "asc" } } },
      });
      const digestAfterRun1 = await prisma.digest.findUniqueOrThrow({
        where: { digestDate: "2026-12-03" },
      });
      expect(digestAfterRun1.updatedAt).toEqual(currentNow);

      // Run 2 at 12:00 WIB with 2 existing + 2 new articles
      phase = 2;
      currentNow = new Date("2026-12-03T05:00:00.000Z"); // 12:00 WIB
      const { pollRes: res2 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(res2.status).toBe(200);
      expect(res2.body.data.articleCount).toBe(2);
      expect(res2.body.data.storyCount).toBe(1);

      expect(synthesizeBatches).toHaveLength(2);
      expect(synthesizeBatches[1]).toHaveLength(2);
      expect(synthesizeBatches[1].map((a) => a.title).sort()).toEqual([
        "Berita Siang CNN",
        "Berita Siang Detik",
      ]);

      const preservedFirstStory = await prisma.story.findUniqueOrThrow({
        where: { id: firstStory.id },
        include: { sourceArticles: { orderBy: { canonicalUrl: "asc" } } },
      });
      expect(preservedFirstStory.title).toBe(firstStory.title);
      expect(preservedFirstStory.summary).toBe(firstStory.summary);
      expect(preservedFirstStory.createdAt).toEqual(firstStory.createdAt);
      expect(preservedFirstStory.updatedAt).toEqual(firstStory.updatedAt);
      expect(preservedFirstStory.sourceArticles.map((a) => a.id)).toEqual(
        firstStory.sourceArticles.map((a) => a.id),
      );

      expect(await prisma.story.count()).toBe(2);
      const digestAfterRun2 = await prisma.digest.findUniqueOrThrow({
        where: { digestDate: "2026-12-03" },
      });
      expect(digestAfterRun2.updatedAt).toEqual(currentNow);

      // Run 3 at 18:00 WIB with 0 new articles
      phase = 3;
      currentNow = new Date("2026-12-03T11:00:00.000Z"); // 18:00 WIB
      const { pollRes: res3 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(res3.status).toBe(200);
      expect(res3.body.data.articleCount).toBe(0);
      expect(res3.body.data.storyCount).toBe(0);
      expect(synthesizeBatches).toHaveLength(2);
      expect(await prisma.story.count()).toBe(2);

      const digestAfterRun3 = await prisma.digest.findUniqueOrThrow({
        where: { digestDate: "2026-12-03" },
      });
      expect(digestAfterRun3.updatedAt).toEqual(currentNow);
    });
  });

  describe('Slice 4: Explicit { "force": true } rebuild & body validation', () => {
    it("validates request body, rebuilds target digestDate from scratch on force: true without touching other dates, and preserves existing Digest on total outage", async () => {
      let currentNow = new Date("2026-12-03T00:00:00.000Z");
      let outageMode = false;
      let extractCount = 0;
      let synthesisBatch = 0;

      const yesterdayDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });
      const yesterdayArticle = await prisma.sourceArticle.create({
        data: {
          digestId: yesterdayDigest.id,
          sourceName: "Detik",
          canonicalUrl: "https://news.detik.com/berita/yesterday-1",
          title: "Artikel Kemarin",
          extractedText: "Teks kemarin",
          isExcerptOnly: false,
          publishedAt: new Date("2026-12-02T10:00:00.000Z"),
        },
      });

      const feeds: FeedConfig[] = [
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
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
          async fetchFeed(): Promise<RawRssItem[]> {
            if (outageMode) {
              throw new Error("Upstream RSS 503");
            }
            return [
              {
                title: "Berita Ekonomi Rebuild",
                link: "https://www.cnnindonesia.com/ekonomi/rebuild-1",
                pubDate: currentNow.toISOString(),
              },
            ];
          },
        },
        articleExtractor: {
          async extract(url: string) {
            extractCount += 1;
            return {
              text: `Extracted #${extractCount} for ${url}. `.repeat(15),
            };
          },
        },
        storySynthesizer: {
          async classifyTopics() {
            return JSON.stringify({ classifications: [] });
          },
          async synthesizeTopic(_topicSlug, articles) {
            synthesisBatch += 1;
            return JSON.stringify({
              stories: [
                {
                  title: `Rebuild Story v${synthesisBatch}`,
                  summary: `Summary v${synthesisBatch}`,
                  keyPoints: [`Point v${synthesisBatch}`],
                  perspectiveComparison: [
                    {
                      sourceName: "CNN Indonesia",
                      angle: `Angle v${synthesisBatch}`,
                    },
                  ],
                  sourceArticleIds: articles.map((a) => a.id),
                },
              ],
            });
          },
        },
      });

      // Run 1: initial creation
      const { pollRes: run1 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(run1.status).toBe(200);
      expect(run1.body.data.storyCount).toBe(1);
      expect(extractCount).toBe(1);

      const originalStory = await prisma.story.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      const originalArticle = await prisma.sourceArticle.findFirstOrThrow({
        where: { digest: { digestDate: "2026-12-03" } },
      });

      // Invalid body returns 400 VALIDATION_ERROR
      const badBodyRes = await request(app)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "secret-123")
        .send({ force: "yes" });
      expect(badBodyRes.status).toBe(400);
      expect(badBodyRes.body.error.code).toBe("VALIDATION_ERROR");

      // Force rebuild at 12:00 WIB
      currentNow = new Date("2026-12-03T05:00:00.000Z");
      const { pollRes: forceRes } = await triggerAndWaitForIngest(
        app,
        "secret-123",
        { force: true },
      );

      expect(forceRes.status).toBe(200);
      expect(forceRes.body.data.articleCount).toBe(1);
      expect(forceRes.body.data.storyCount).toBe(1);
      expect(extractCount).toBe(2); // re-extracted despite same canonicalUrl

      const rebuiltStories = await prisma.story.findMany({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      expect(rebuiltStories).toHaveLength(1);
      expect(rebuiltStories[0].id).not.toBe(originalStory.id);
      expect(rebuiltStories[0].title).toBe("Rebuild Story v2");

      const rebuiltArticles = await prisma.sourceArticle.findMany({
        where: { digest: { digestDate: "2026-12-03" } },
      });
      expect(rebuiltArticles).toHaveLength(1);
      expect(rebuiltArticles[0].id).not.toBe(originalArticle.id);
      expect(rebuiltArticles[0].storyId).toBe(rebuiltStories[0].id);

      // Yesterday's digest and article remain untouched
      const preservedYesterday = await prisma.sourceArticle.findUnique({
        where: { id: yesterdayArticle.id },
      });
      expect(preservedYesterday).not.toBeNull();

      // Force rebuild during total RSS outage preserves existing Digest & Stories
      outageMode = true;
      currentNow = new Date("2026-12-03T11:00:00.000Z");
      const { pollRes: outageForceRes } = await triggerAndWaitForIngest(
        app,
        "secret-123",
        { force: true },
      );

      expect(outageForceRes.status).toBe(200);
      expect(outageForceRes.body.data.articleCount).toBe(0);
      expect(outageForceRes.body.data.storyCount).toBe(0);
      expect(
        await prisma.story.count({
          where: { digest: { digestDate: "2026-12-03" } },
        }),
      ).toBe(1);
    });
  });

  describe("Slice 5: In-process cron flag & 3x daily WIB slot scheduling", () => {
    it("parses ENABLE_IN_PROCESS_CRON safely and computes next 07:00, 12:00, 18:00 WIB (00:00, 05:00, 11:00 UTC) slots", () => {
      expect(parseEnableInProcessCron(undefined)).toBe(false);
      expect(parseEnableInProcessCron("")).toBe(false);
      expect(parseEnableInProcessCron("false")).toBe(false);
      expect(parseEnableInProcessCron("TRUE")).toBe(true);
      expect(() => parseEnableInProcessCron("invalid")).toThrow(
        /ENABLE_IN_PROCESS_CRON/,
      );

      // Before 00:00 UTC (06:59 WIB) -> 00:00 UTC same day
      expect(
        getNextIngestSlotUtc(
          new Date("2026-12-03T00:00:00.000Z"),
        ).toISOString(),
      ).toBe("2026-12-03T05:00:00.000Z"); // strictly future -> next slot 05:00 UTC (12:00 WIB)

      expect(
        getNextIngestSlotUtc(
          new Date("2026-12-02T23:59:00.000Z"),
        ).toISOString(),
      ).toBe("2026-12-03T00:00:00.000Z"); // 07:00 WIB

      expect(
        getNextIngestSlotUtc(
          new Date("2026-12-03T04:59:59.000Z"),
        ).toISOString(),
      ).toBe("2026-12-03T05:00:00.000Z"); // 12:00 WIB

      expect(
        getNextIngestSlotUtc(
          new Date("2026-12-03T05:00:00.000Z"),
        ).toISOString(),
      ).toBe("2026-12-03T11:00:00.000Z"); // 18:00 WIB

      // At or after 11:00 UTC (18:00 WIB) -> next day 00:00 UTC (07:00 WIB)
      expect(
        getNextIngestSlotUtc(
          new Date("2026-12-03T11:00:00.000Z"),
        ).toISOString(),
      ).toBe("2026-12-04T00:00:00.000Z");
    });
  });

  describe("Slice 6: Per-Topic cap, pre-LLM selection, ANTARA cap & 1500-char prompt", () => {
    it("parses INGEST_MAX_ARTICLES_PER_TOPIC with default 20 and rejects invalid values", () => {
      expect(DEFAULT_MAX_ARTICLES_PER_TOPIC).toBe(20);
      expect(DEFAULT_MAX_ARTICLE_PROMPT_CHARS).toBe(1_500);
      expect(parseMaxArticlesPerTopic(undefined)).toBe(20);
      expect(parseMaxArticlesPerTopic("   ")).toBe(20);
      expect(parseMaxArticlesPerTopic("30")).toBe(30);
      expect(() => parseMaxArticlesPerTopic("0")).toThrow(
        /INGEST_MAX_ARTICLES_PER_TOPIC/,
      );
      expect(() => parseMaxArticlesPerTopic("-5")).toThrow(
        /INGEST_MAX_ARTICLES_PER_TOPIC/,
      );
      expect(() => parseMaxArticlesPerTopic("abc")).toThrow(
        /INGEST_MAX_ARTICLES_PER_TOPIC/,
      );
      expect(() => parseMaxArticlesPerTopic("2.5")).toThrow(
        /INGEST_MAX_ARTICLES_PER_TOPIC/,
      );
    });

    it("selects all articles when under cap, and on overflow prioritizes cross-publisher overlap, full text, recency, and publisher diversity", () => {
      const runNow = new Date("2026-12-03T10:00:00.000Z");
      const makeArticle = (
        overrides: Partial<PersistedIngestArticle> & {
          id: string;
          sourceName: PersistedIngestArticle["sourceName"];
          title: string;
        },
      ): PersistedIngestArticle => ({
        digestId: "digest-1",
        topicSlug: "ekonomi",
        canonicalUrl: `https://example.com/${overrides.id}`,
        extractedText: "Konten lengkap berita.",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T09:00:00.000Z"),
        ...overrides,
      });

      const underCap = [
        makeArticle({
          id: "a1",
          sourceName: "CNN Indonesia",
          title: "Judul Satu",
          publishedAt: new Date("2026-12-03T08:00:00.000Z"),
        }),
        makeArticle({
          id: "a2",
          sourceName: "Detik",
          title: "Judul Dua",
          publishedAt: new Date("2026-12-03T09:00:00.000Z"),
        }),
      ];
      expect(
        selectArticlesForTopic(underCap, 5, runNow).map((a) => a.id),
      ).toEqual(["a2", "a1"]);

      const overflowArticles: PersistedIngestArticle[] = [
        // Flood of 4 single-source Detik articles (newer, full text)
        makeArticle({
          id: "detik-flood-1",
          sourceName: "Detik",
          title: "Saham Sektor Properti Menguat Tipis",
          publishedAt: new Date("2026-12-03T09:50:00.000Z"),
        }),
        makeArticle({
          id: "detik-flood-2",
          sourceName: "Detik",
          title: "Harga Emas Antam Stagnan Hari Ini",
          publishedAt: new Date("2026-12-03T09:45:00.000Z"),
        }),
        makeArticle({
          id: "detik-flood-3",
          sourceName: "Detik",
          title: "Kementerian Keuangan Gelar Rapat Anggaran",
          publishedAt: new Date("2026-12-03T09:40:00.000Z"),
        }),
        // Excerpt-only vs full-text tie-breaker
        makeArticle({
          id: "detik-excerpt",
          sourceName: "Detik",
          title: "Ekspor Kopi Nusantara Meningkat",
          isExcerptOnly: true,
          publishedAt: new Date("2026-12-03T09:55:00.000Z"),
        }),
        // Cross-publisher event across CNN, Detik, and ANTARA (slightly older)
        makeArticle({
          id: "cnn-bi",
          sourceName: "CNN Indonesia",
          title: "Bank Indonesia Pertahankan Suku Bunga Acuan",
          publishedAt: new Date("2026-12-03T07:00:00.000Z"),
        }),
        makeArticle({
          id: "detik-bi",
          sourceName: "Detik",
          title: "Suku Bunga Acuan Bank Indonesia Tetap Stabil",
          publishedAt: new Date("2026-12-03T07:10:00.000Z"),
        }),
        makeArticle({
          id: "antara-bi",
          sourceName: "ANTARA",
          title: "Gubernur Bank Indonesia Jelaskan Suku Bunga Acuan",
          publishedAt: new Date("2026-12-03T07:20:00.000Z"),
        }),
      ];

      const selected = selectArticlesForTopic(overflowArticles, 4, runNow);
      expect(selected).toHaveLength(4);
      const selectedIds = selected.map((a) => a.id);
      expect(selectedIds).toContain("cnn-bi");
      expect(selectedIds).toContain("detik-bi");
      expect(selectedIds).toContain("antara-bi");
      expect(selectedIds).not.toContain("detik-excerpt");
    });

    it("caps per-Topic synthesis, leaves overflow SourceArticles unlinked for incremental dedup, caps ANTARA classifyTopics, and sends 1500-char excerpts", async () => {
      const now = new Date("2026-12-03T00:00:00.000Z");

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
          id: "antara-ekonomi",
          sourceName: "ANTARA",
          topicSlug: "ekonomi",
          url: "https://www.antaranews.com/rss/ekonomi-finansial.xml",
        },
        {
          id: "antara-top-news",
          sourceName: "ANTARA",
          topicSlug: null,
          url: "https://www.antaranews.com/rss/top-news.xml",
        },
      ];

      const longBody = "A".repeat(2_200);
      const classifyCalls: SynthesisArticleInput[][] = [];
      const synthesizeCalls: Array<{
        topicSlug: CanonicalTopicSlug;
        articles: readonly SynthesisArticleInput[];
      }> = [];

      const app = createApp({
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: feeds,
        ingestConfig: {
          maxRetries: 0,
          maxArticlesPerTopic: 4,
          maxGeneralArticles: 4,
        },
        rssFetcher: {
          async fetchFeed(url: string): Promise<RawRssItem[]> {
            if (url.includes("cnnindonesia.com")) {
              return [
                {
                  title: "Bank Indonesia Pertahankan Suku Bunga Acuan",
                  link: "https://www.cnnindonesia.com/ekonomi/bi-rate",
                  pubDate: "2026-12-02T22:00:00.000Z",
                },
              ];
            }
            if (url.includes("finance.detik.com")) {
              return [
                {
                  title: "Suku Bunga Acuan Bank Indonesia Tetap",
                  link: "https://finance.detik.com/berita/bi-rate",
                  pubDate: "2026-12-02T22:05:00.000Z",
                },
                {
                  title: "IHSG Melemah Tipis Awal Pekan",
                  link: "https://finance.detik.com/berita/ihsg-1",
                  pubDate: "2026-12-02T23:50:00.000Z",
                },
                {
                  title: "Harga Sawit Menguat di Bursa",
                  link: "https://finance.detik.com/berita/sawit-2",
                  pubDate: "2026-12-02T23:45:00.000Z",
                },
                {
                  title: "Ekspor Tekstil Hadapi Tantangan",
                  link: "https://finance.detik.com/berita/tekstil-3",
                  pubDate: "2026-12-02T23:40:00.000Z",
                },
                {
                  title: "Nilai Tukar Yen Menguat",
                  link: "https://finance.detik.com/berita/yen-4",
                  pubDate: "2026-12-02T23:35:00.000Z",
                },
              ];
            }
            if (url.includes("ekonomi-finansial")) {
              return [
                {
                  title: "Bank Indonesia Jelaskan Suku Bunga Acuan",
                  link: "https://www.antaranews.com/berita/100/bi-rate",
                  pubDate: "2026-12-02T22:10:00.000Z",
                },
              ];
            }
            // 6 uncategorized ANTARA items; cap=4 should classify only the 4 newest
            return [1, 2, 3, 4, 5, 6].map((idx) => ({
              title: `Berita Umum Antara ${idx}`,
              link: `https://www.antaranews.com/berita/umum-${idx}`,
              pubDate: new Date(
                Date.UTC(2026, 11, 2, 20 + Math.floor(idx / 2), idx * 5, 0),
              ).toISOString(),
            }));
          },
        },
        articleExtractor: {
          async extract() {
            return { text: longBody };
          },
        },
        storySynthesizer: {
          async classifyTopics(articles) {
            classifyCalls.push([...articles]);
            return JSON.stringify({
              classifications: articles.map((a) => ({
                articleId: a.id,
                topicSlug: "teknologi",
              })),
            });
          },
          async synthesizeTopic(topicSlug, articles) {
            synthesizeCalls.push({ topicSlug, articles });
            return JSON.stringify({
              stories: [
                {
                  title: `Story ${topicSlug}`,
                  summary: "Ringkasan berita.",
                  keyPoints: ["Poin 1"],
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

      const { pollRes: res1 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(res1.status).toBe(200);
      expect(res1.body.data.articleCount).toBe(13);

      // Uncategorized ANTARA capped at 4 newest
      expect(classifyCalls).toHaveLength(1);
      expect(classifyCalls[0]).toHaveLength(4);
      expect(classifyCalls[0].map((a) => a.title)).toEqual([
        "Berita Umum Antara 6",
        "Berita Umum Antara 5",
        "Berita Umum Antara 4",
        "Berita Umum Antara 3",
      ]);

      // Ekonomi had 7 articles -> capped at 4 in 1 LLM call, preserving cross-publisher BI event
      const ekonomiCall = synthesizeCalls.find(
        (c) => c.topicSlug === "ekonomi",
      );
      expect(ekonomiCall).toBeDefined();
      expect(ekonomiCall?.articles).toHaveLength(4);
      const ekonomiTitles = ekonomiCall?.articles.map((a) => a.title) ?? [];
      expect(ekonomiTitles).toContain(
        "Bank Indonesia Pertahankan Suku Bunga Acuan",
      );
      expect(ekonomiTitles).toContain("Suku Bunga Acuan Bank Indonesia Tetap");
      expect(ekonomiTitles).toContain(
        "Bank Indonesia Jelaskan Suku Bunga Acuan",
      );
      for (const article of ekonomiCall?.articles ?? []) {
        expect(article.extractedText?.length).toBe(1_500);
      }

      // Overflow articles remain persisted in DB with storyId: null
      const unlinkedEkonomi = await prisma.sourceArticle.findMany({
        where: {
          storyId: null,
          canonicalUrl: { contains: "finance.detik.com" },
        },
      });
      expect(unlinkedEkonomi).toHaveLength(3);

      // Second incremental run with same URLs deduplicates overflow rows & makes 0 LLM calls
      const callsBeforeRun2 = synthesizeCalls.length;
      const { pollRes: res2 } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );
      expect(res2.status).toBe(200);
      expect(res2.body.data.articleCount).toBe(0);
      expect(res2.body.data.storyCount).toBe(0);
      expect(synthesizeCalls).toHaveLength(callsBeforeRun2);
    });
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
  });
});
