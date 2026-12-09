import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import {
  createReadabilityArticleExtractor,
  extractImageUrlFromHtml,
  type RawRssItem,
} from "../src/lib/ingest/adapters.js";
import {
  normalizeAllowedImageUrl,
  type FeedConfig,
} from "../src/lib/ingest/feeds.js";
import type { StorySynthesizer } from "../src/lib/ingest/openrouter.js";
import type { Logger } from "../src/lib/logger.js";
import { triggerAndWaitForIngest } from "./helpers/ingest.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

const testDatabaseUrl = getTestDatabaseUrl();

// These tests cover collection only. Inject a synthesizer that always fails so
// the app never falls back to the real OpenRouter client (which would make
// network calls whenever OPENROUTER_API_KEY is set in .env.test) and
// storyCount stays 0.
const unavailableSynthesizer: StorySynthesizer = {
  async classifyTopics() {
    throw new Error("Synthesis disabled in collection tests");
  },
  async synthesizeTopic() {
    throw new Error("Synthesis disabled in collection tests");
  },
};

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe("POST /api/v1/internal/ingest HTTP seam", () => {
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

  describe("Slice 1: X-Ingest-Secret guard", () => {
    it("returns 403 FORBIDDEN when secret is missing, mismatched, different-length, or unset on server, and 200 when valid", async () => {
      const appWithSecret = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "super-secret-ingest-key",
        feedRegistry: [],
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
      });

      const missingRes = await request(appWithSecret).post(
        "/api/v1/internal/ingest",
      );
      expect(missingRes.status).toBe(403);
      expect(missingRes.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "FORBIDDEN",
          message: "Invalid or missing ingest secret",
        },
      });

      const wrongLengthRes = await request(appWithSecret)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "short");
      expect(wrongLengthRes.status).toBe(403);
      expect(wrongLengthRes.body.error.code).toBe("FORBIDDEN");

      const mismatchRes = await request(appWithSecret)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "super-secret-ingest-kex");
      expect(mismatchRes.status).toBe(403);
      expect(mismatchRes.body.error.code).toBe("FORBIDDEN");

      const appWithoutSecret = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "",
        feedRegistry: [],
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
      });

      const unsetRes = await request(appWithoutSecret)
        .post("/api/v1/internal/ingest")
        .set("X-Ingest-Secret", "anything");
      expect(unsetRes.status).toBe(403);
      expect(unsetRes.body.error.code).toBe("FORBIDDEN");

      const { pollRes: validRes } = await triggerAndWaitForIngest(
        appWithSecret,
        "super-secret-ingest-key",
      );
      expect(validRes.status).toBe(200);
      expect(validRes.body.success).toBe(true);
      expect(validRes.body.error).toBeNull();
      expect(validRes.body.data).toMatchObject({
        succeededSources: [],
        failedSources: [],
        articleCount: 0,
        storyCount: 0,
        durationMs: expect.any(Number),
      });
    });
  });

  describe("Slice 2: Config-driven feed registry (feeds.json)", () => {
    it("loads all 24 verified CNN, Detik, and ANTARA feeds by default, excluding Kompas and stale/404 ANTARA feeds", async () => {
      const requestedUrls: string[] = [];

      const app = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => new Date("2026-12-03T10:00:00.000Z"),
        rssFetcher: {
          async fetchFeed(url: string) {
            requestedUrls.push(url);
            return [];
          },
        },
        articleExtractor: {
          async extract() {
            return null;
          },
        },
        ingestConfig: {
          maxRetries: 0,
        },
      });

      const { pollRes: res } = await triggerAndWaitForIngest(app, "secret-123");

      expect(res.status).toBe(200);
      expect(requestedUrls).toHaveLength(24);

      const expectedUrls = [
        // CNN Indonesia (8 canonical topics)
        "https://www.cnnindonesia.com/nasional/rss",
        "https://www.cnnindonesia.com/ekonomi/rss",
        "https://www.cnnindonesia.com/teknologi/rss",
        "https://www.cnnindonesia.com/internasional/rss",
        "https://www.cnnindonesia.com/olahraga/rss",
        "https://www.cnnindonesia.com/hiburan/rss",
        "https://www.cnnindonesia.com/gaya-hidup/rss",
        "https://www.cnnindonesia.com/otomotif/rss",
        // Detik (all 8 canonical topics)
        "https://news.detik.com/berita/rss",
        "https://finance.detik.com/rss",
        "https://inet.detik.com/rss",
        "https://news.detik.com/internasional/rss",
        "https://sport.detik.com/rss",
        "https://hot.detik.com/rss",
        "https://health.detik.com/rss",
        "https://food.detik.com/rss",
        "https://oto.detik.com/rss",
        // ANTARA (7 verified active feeds)
        "https://www.antaranews.com/rss/top-news.xml",
        "https://www.antaranews.com/rss/terkini.xml",
        "https://www.antaranews.com/rss/politik.xml",
        "https://www.antaranews.com/rss/ekonomi-finansial.xml",
        "https://www.antaranews.com/rss/hiburan.xml",
        "https://www.antaranews.com/rss/lifestyle.xml",
        "https://www.antaranews.com/rss/otomotif.xml",
      ];

      expect(new Set(requestedUrls)).toEqual(new Set(expectedUrls));

      const joined = requestedUrls.join(" ");
      expect(joined).not.toContain("kompas.com");
      expect(joined).not.toContain("/rss/dunia.xml");
      expect(joined).not.toContain("/rss/olahraga.xml");
      expect(joined).not.toContain("/rss/tekno.xml");
      expect(joined).not.toContain("/rss/hukum.xml");
      expect(joined).not.toContain("/rss/nasional.xml");
    });
  });

  describe("Slice 3: Parallel fetching, retries, timeout, HTTPS allowlist & partial-source failure", () => {
    it("retries transient failures up to 2 times with backoff, enforces timeout, blocks non-allowlisted URLs, and reports partial success", async () => {
      const now = new Date("2026-12-03T10:00:00.000Z");
      const freshPubDate = "Thu, 03 Dec 2026 09:00:00 +0000";

      const testFeeds: FeedConfig[] = [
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
          id: "antara-politik",
          sourceName: "ANTARA",
          topicSlug: "nasional",
          url: "https://www.antaranews.com/rss/politik.xml",
        },
      ];

      const attemptsByUrl = new Map<string, number>();
      const sleepDelays: number[] = [];

      const app = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: testFeeds,
        ingestConfig: {
          feedTimeoutMs: 40,
          maxRetries: 2,
          retryBaseDelayMs: 25,
          sleep: async (ms: number) => {
            sleepDelays.push(ms);
          },
        },
        rssFetcher: {
          async fetchFeed(
            url: string,
            opts?: { signal?: AbortSignal },
          ): Promise<RawRssItem[]> {
            const attempt = (attemptsByUrl.get(url) ?? 0) + 1;
            attemptsByUrl.set(url, attempt);

            if (url === "https://www.cnnindonesia.com/ekonomi/rss") {
              // Fail twice, succeed on 3rd attempt (2 retries)
              if (attempt < 3) {
                throw new Error(`Transient error ${attempt}`);
              }
              return [
                {
                  title: "Berita Ekonomi CNN",
                  link: "https://www.cnnindonesia.com/ekonomi/20261203/berita-1",
                  description: "Ringkasan berita ekonomi CNN",
                  pubDate: freshPubDate,
                },
                {
                  // Disallowed domain link must be skipped, not persisted
                  title: "Berita Kompas Tidak Diizinkan",
                  link: "https://www.kompas.com/ekonomi/20261203/blocked",
                  description: "Should be dropped by allowlist",
                  pubDate: freshPubDate,
                },
                {
                  // Non-HTTPS link must be skipped
                  title: "Berita HTTP Tidak Diizinkan",
                  link: "http://www.cnnindonesia.com/ekonomi/20261203/insecure",
                  description: "Should be dropped by HTTPS check",
                  pubDate: freshPubDate,
                },
              ];
            }

            if (url === "https://finance.detik.com/rss") {
              // Always times out
              return new Promise((_resolve, reject) => {
                opts?.signal?.addEventListener("abort", () => {
                  reject(new Error("Aborted"));
                });
              });
            }

            // ANTARA succeeds immediately
            return [
              {
                title: "Berita Politik ANTARA",
                link: "https://www.antaranews.com/berita/1001/politik",
                description: "Ringkasan politik ANTARA",
                pubDate: freshPubDate,
              },
            ];
          },
        },
        articleExtractor: {
          async extract(url: string) {
            return {
              text: `Full extracted body for ${url}. `.repeat(15),
            };
          },
        },
      });

      const { pollRes: res } = await triggerAndWaitForIngest(app, "secret-123");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        succeededSources: ["ANTARA", "CNN Indonesia"],
        failedSources: [
          {
            sourceName: "Detik",
            reason: "Feed detik-finance timed out after 40ms",
          },
        ],
        articleCount: 2,
        storyCount: 0,
        durationMs: expect.any(Number),
      });

      // CNN retried 2 times (3 attempts total), Detik retried 2 times (3 attempts total)
      expect(
        attemptsByUrl.get("https://www.cnnindonesia.com/ekonomi/rss"),
      ).toBe(3);
      expect(attemptsByUrl.get("https://finance.detik.com/rss")).toBe(3);
      expect(
        attemptsByUrl.get("https://www.antaranews.com/rss/politik.xml"),
      ).toBe(1);
      // Exponential backoff: 25ms, 50ms
      expect(sleepDelays).toEqual(expect.arrayContaining([25, 50]));

      const stored = await prisma.sourceArticle.findMany({
        orderBy: { sourceName: "asc" },
      });
      expect(stored).toHaveLength(2);
      expect(stored.map((s) => s.canonicalUrl)).toEqual([
        "https://www.antaranews.com/berita/1001/politik",
        "https://www.cnnindonesia.com/ekonomi/20261203/berita-1",
      ]);
    });

    it("rejects non-HTTPS or disallowed feed URLs without retrying", async () => {
      let fetchCount = 0;
      const app = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => new Date("2026-12-03T10:00:00.000Z"),
        feedRegistry: [
          {
            id: "bad-kompas",
            sourceName: "Detik",
            topicSlug: "nasional",
            url: "https://www.kompas.com/rss",
          },
        ],
        ingestConfig: {
          maxRetries: 2,
          retryBaseDelayMs: 10,
        },
        rssFetcher: {
          async fetchFeed() {
            fetchCount += 1;
            return [];
          },
        },
        articleExtractor: {
          async extract() {
            return null;
          },
        },
      });

      const { pollRes: res } = await triggerAndWaitForIngest(app, "secret-123");

      expect(res.status).toBe(200);
      expect(fetchCount).toBe(0);
      expect(res.body.data.succeededSources).toEqual([]);
      expect(res.body.data.failedSources).toEqual([
        {
          sourceName: "Detik",
          reason: "Disallowed domain in URL: www.kompas.com",
        },
      ]);
      expect(res.body.data.articleCount).toBe(0);
    });
  });

  describe("Slice 4: 24-hour WIB pubDate freshness guard (zombie-RSS guard)", () => {
    it("skips zombie feeds whose newest item is older than 24h WIB, parses WIB timezone, and skips empty Digest creation on total outage", async () => {
      const now = new Date("2026-12-03T10:00:00.000Z"); // 17:00 WIB

      const testFeeds: FeedConfig[] = [
        {
          id: "antara-zombie",
          sourceName: "ANTARA",
          topicSlug: "nasional",
          url: "https://www.antaranews.com/rss/politik.xml",
        },
        {
          id: "detik-berita",
          sourceName: "Detik",
          topicSlug: "nasional",
          url: "https://news.detik.com/berita/rss",
        },
      ];

      const app = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: testFeeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(url: string) {
            if (url === "https://www.antaranews.com/rss/politik.xml") {
              // Zombie feed: newest item is > 24h old
              return [
                {
                  title: "Berita Basi ANTARA",
                  link: "https://www.antaranews.com/berita/old-1",
                  pubDate: "Wed, 02 Dec 2026 09:00:00 +0000", // 25 hours old
                },
              ];
            }
            // Detik has 1 fresh WIB item and 1 stale tail item
            return [
              {
                title: "Berita Segar Detik WIB",
                link: "https://news.detik.com/berita/d-1001/segar",
                pubDate: "Thu, 03 Dec 2026 15:00:00 WIB", // 08:00 UTC -> 2h old
              },
              {
                title: "Berita Basi Detik",
                link: "https://news.detik.com/berita/d-1000/basi",
                pubDate: "Tue, 01 Dec 2026 10:00:00 +0700",
              },
            ];
          },
        },
        articleExtractor: {
          async extract() {
            return { text: "Isi berita lengkap dari Detik. ".repeat(15) };
          },
        },
      });

      const { pollRes: res } = await triggerAndWaitForIngest(app, "secret-123");

      expect(res.status).toBe(200);
      expect(res.body.data.succeededSources).toEqual(["Detik"]);
      expect(res.body.data.failedSources).toEqual([
        {
          sourceName: "ANTARA",
          reason: expect.stringContaining("Zombie RSS feed"),
        },
      ]);
      expect(res.body.data.articleCount).toBe(1);

      const stored = await prisma.sourceArticle.findMany();
      expect(stored).toHaveLength(1);
      expect(stored[0]?.title).toBe("Berita Segar Detik WIB");

      // Total outage on a fresh date must NOT create an empty Digest row
      await resetDatabase(prisma);
      await seedCanonicalTopics(prisma);

      const totalOutageApp = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: [testFeeds[0]],
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed() {
            return [
              {
                title: "Berita Basi",
                link: "https://www.antaranews.com/berita/old-1",
                pubDate: "Mon, 30 Nov 2026 09:00:00 +0000",
              },
            ];
          },
        },
        articleExtractor: {
          async extract() {
            return null;
          },
        },
      });

      const { pollRes: outageRes } = await triggerAndWaitForIngest(
        totalOutageApp,
        "secret-123",
      );

      expect(outageRes.status).toBe(200);
      expect(outageRes.body.data.articleCount).toBe(0);
      expect(await prisma.digest.count()).toBe(0);
    });
  });

  describe("Slice 5: Canonical URL deduplication & Digest reuse", () => {
    it("normalizes tracking params/hashes/trailing slashes, deduplicates within batch and across runs without re-extracting, and reuses existing WIB Digest", async () => {
      const now = new Date("2026-12-03T18:00:00.000Z"); // 2026-12-04 01:00 WIB
      const existingDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-04" },
      });

      let extractCalls = 0;
      const testFeeds: FeedConfig[] = [
        {
          id: "cnn-nasional",
          sourceName: "CNN Indonesia",
          topicSlug: "nasional",
          url: "https://www.cnnindonesia.com/nasional/rss",
        },
        {
          id: "cnn-ekonomi",
          sourceName: "CNN Indonesia",
          topicSlug: "ekonomi",
          url: "https://www.cnnindonesia.com/ekonomi/rss",
        },
      ];

      const app = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: testFeeds,
        ingestConfig: { maxRetries: 0 },
        rssFetcher: {
          async fetchFeed(url: string) {
            if (url.includes("nasional")) {
              return [
                {
                  title: "Artikel Duplikat",
                  link: "https://www.cnnindonesia.com/nasional/berita-1/?utm_source=rss&b=2&a=1#section",
                  pubDate: "2026-12-03T17:30:00.000Z",
                },
              ];
            }
            return [
              {
                title: "Artikel Duplikat",
                link: "https://www.cnnindonesia.com/nasional/berita-1?a=1&b=2&fbclid=xyz",
                pubDate: "2026-12-03T17:30:00.000Z",
              },
            ];
          },
        },
        articleExtractor: {
          async extract() {
            extractCalls += 1;
            return { text: "Konten lengkap artikel berita. ".repeat(15) };
          },
        },
      });

      const { pollRes: firstRes } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );

      expect(firstRes.status).toBe(200);
      expect(firstRes.body.data.articleCount).toBe(1);
      expect(extractCalls).toBe(1);

      const stored = await prisma.sourceArticle.findMany();
      expect(stored).toHaveLength(1);
      expect(stored[0]?.digestId).toBe(existingDigest.id);
      expect(stored[0]?.canonicalUrl).toBe(
        "https://www.cnnindonesia.com/nasional/berita-1?a=1&b=2",
      );

      // Re-run with same URL -> skipped before extraction
      const { pollRes: secondRes } = await triggerAndWaitForIngest(
        app,
        "secret-123",
      );

      expect(secondRes.status).toBe(200);
      expect(secondRes.body.data.articleCount).toBe(0);
      expect(extractCalls).toBe(1);
      expect(await prisma.digest.count()).toBe(1);
    });
  });

  describe("Slice 6: Readability extraction, 15,000-char cap & excerpt fallback", () => {
    it("caps extractedText at 15,000 chars, falls back to title + description with isExcerptOnly: true on failure/short text, and extracts real HTML with Readability + jsdom", async () => {
      const now = new Date("2026-12-03T10:00:00.000Z");
      const freshPubDate = "2026-12-03T09:00:00.000Z";

      const testFeeds: FeedConfig[] = [
        {
          id: "detik-berita",
          sourceName: "Detik",
          topicSlug: "nasional",
          url: "https://news.detik.com/berita/rss",
        },
      ];

      const longParagraph =
        "Berita ekonomi Indonesia tumbuh stabil tahun ini. ".repeat(400); // > 15,000 chars

      const readabilityExtractor = createReadabilityArticleExtractor({
        async fetchHtml(url: string) {
          if (url.includes("long-article")) {
            return `<!doctype html><html><head><title>Long</title></head><body><nav>Menu</nav><article><h1>Judul Panjang</h1><p>${longParagraph}</p></article><footer>Footer</footer></body></html>`;
          }
          if (url.includes("short-article")) {
            return `<!doctype html><html><body><article><p>Terlalu pendek.</p></article></body></html>`;
          }
          throw new Error("HTTP 503 Upstream Error");
        },
      });

      const app = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: testFeeds,
        ingestConfig: {
          maxRetries: 0,
          minExtractedTextLength: 200,
        },
        rssFetcher: {
          async fetchFeed() {
            return [
              {
                title: "Artikel Panjang Readability",
                link: "https://news.detik.com/berita/long-article",
                description: "Deskripsi panjang",
                pubDate: freshPubDate,
              },
              {
                title: "Artikel Pendek",
                link: "https://news.detik.com/berita/short-article",
                description: "<p>Cuplikan berita pendek dari feed.</p>",
                pubDate: freshPubDate,
              },
              {
                title: "Artikel Gagal Fetch",
                link: "https://news.detik.com/berita/failed-article",
                description: "Cuplikan saat halaman artikel 503.",
                pubDate: freshPubDate,
              },
            ];
          },
        },
        articleExtractor: readabilityExtractor,
      });

      const { pollRes: res } = await triggerAndWaitForIngest(app, "secret-123");

      expect(res.status).toBe(200);
      expect(res.body.data.articleCount).toBe(3);

      const stored = await prisma.sourceArticle.findMany({
        orderBy: { canonicalUrl: "asc" },
      });
      expect(stored).toHaveLength(3);

      const failedRow = stored.find((r) =>
        r.canonicalUrl.endsWith("failed-article"),
      )!;
      expect(failedRow.isExcerptOnly).toBe(true);
      expect(failedRow.extractedText).toBe(
        "Artikel Gagal Fetch\n\nCuplikan saat halaman artikel 503.",
      );

      const longRow = stored.find((r) =>
        r.canonicalUrl.endsWith("long-article"),
      )!;
      expect(longRow.isExcerptOnly).toBe(false);
      expect(longRow.extractedText).not.toBeNull();
      expect(longRow.extractedText!.length).toBe(15_000);

      const shortRow = stored.find((r) =>
        r.canonicalUrl.endsWith("short-article"),
      )!;
      expect(shortRow.isExcerptOnly).toBe(true);
      expect(shortRow.extractedText).toBe(
        "Artikel Pendek\n\nCuplikan berita pendek dari feed.",
      );
    });
  });

  describe("Slice 6: Article imageUrl policy & extraction", () => {
    it("normalizes allowed publisher image URLs and rejects disallowed domains or icons", () => {
      expect(
        normalizeAllowedImageUrl(
          "http://akcdn.detik.net.id/visual/2026/12/09/foto.jpg?w=1200#top",
        ),
      ).toBe("https://akcdn.detik.net.id/visual/2026/12/09/foto.jpg?w=1200");

      expect(
        normalizeAllowedImageUrl(
          "/cache/1200x800/foto.jpg",
          "https://img.antaranews.com/berita/1",
        ),
      ).toBe("https://img.antaranews.com/cache/1200x800/foto.jpg");

      expect(
        normalizeAllowedImageUrl("https://evil.example.com/photo.jpg"),
      ).toBeNull();
      expect(normalizeAllowedImageUrl("data:image/png;base64,AAAA")).toBeNull();
      expect(
        normalizeAllowedImageUrl("https://www.cnnindonesia.com/favicon.ico"),
      ).toBeNull();
    });

    it("prefers article og:image over RSS thumbnail and keeps RSS image on excerpt fallback", async () => {
      const now = new Date("2026-12-03T10:00:00.000Z");
      const freshPubDate = "Thu, 03 Dec 2026 16:00:00 +0700";

      const htmlWithOg = `<!doctype html><html><head>
        <meta property="og:image" content="https://akcdn.detik.net.id/visual/2026/12/03/hires.jpg?w=1200" />
      </head><body><article><h1>Berita</h1><p>${"Isi berita lengkap yang sangat informatif. ".repeat(15)}</p></article></body></html>`;

      expect(
        extractImageUrlFromHtml(
          htmlWithOg,
          "https://www.cnnindonesia.com/nasional/1",
        ),
      ).toBe("https://akcdn.detik.net.id/visual/2026/12/03/hires.jpg?w=1200");

      const readabilityExtractor = createReadabilityArticleExtractor({
        async fetchHtml(url) {
          if (url.endsWith("with-og")) {
            return htmlWithOg;
          }
          throw new Error("HTTP 503");
        },
      });

      const app = createApp({
        storySynthesizer: unavailableSynthesizer,
        prisma,
        logger: silentLogger,
        ingestSecret: "secret-123",
        now: () => now,
        feedRegistry: [
          {
            id: "cnn-nasional",
            sourceName: "CNN Indonesia",
            topicSlug: "nasional",
            url: "https://www.cnnindonesia.com/nasional/rss",
          },
        ],
        rssFetcher: {
          async fetchFeed() {
            return [
              {
                title: "Artikel Dengan OG Image",
                link: "https://www.cnnindonesia.com/nasional/with-og",
                description: "Ringkasan",
                pubDate: freshPubDate,
                imageUrl:
                  "https://akcdn.detik.net.id/visual/2026/12/03/thumb.jpg?w=360",
              },
              {
                title: "Artikel Fallback RSS Image",
                link: "https://www.cnnindonesia.com/nasional/fallback-only",
                description: "Ringkasan fallback",
                pubDate: freshPubDate,
                imageUrl:
                  "https://akcdn.detik.net.id/visual/2026/12/03/rss-only.jpg?w=360",
              },
            ];
          },
        },
        articleExtractor: readabilityExtractor,
      });

      const { pollRes: res } = await triggerAndWaitForIngest(app, "secret-123");
      expect(res.status).toBe(200);

      const stored = await prisma.sourceArticle.findMany({
        orderBy: { canonicalUrl: "asc" },
      });
      const fallbackRow = stored.find((r) =>
        r.canonicalUrl.endsWith("fallback-only"),
      )!;
      const ogRow = stored.find((r) => r.canonicalUrl.endsWith("with-og"))!;

      expect(ogRow.imageUrl).toBe(
        "https://akcdn.detik.net.id/visual/2026/12/03/hires.jpg?w=1200",
      );
      expect(fallbackRow.imageUrl).toBe(
        "https://akcdn.detik.net.id/visual/2026/12/03/rss-only.jpg?w=360",
      );
    });
  });
});
